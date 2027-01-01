import type { PrismaClient } from "@/generated/prisma/client";
import { localBountyLogicConfig } from "@/config/rules";
import { clampBountyClaimedAfterReversal } from "@/lib/payments/rules";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import {
  EPOCH_POOL_POT_NAME,
  piToStroopInteger,
  stroopIntegerToPi,
} from "../core";
import type {
  EpochPool,
  EpochReconcileResult,
  EpochStore,
} from "../types";

export function createPrismaEpochReconcileStore(
  prisma: PrismaClient,
): Pick<EpochStore, "reconcileStrandedClaims"> {
  return {
    async reconcileStrandedClaims(
      now,
      graceMinutes,
      take,
    ): Promise<EpochReconcileResult> {
      const limit =
        Number.isFinite(take) && take > 0 ? Math.floor(take) : 0;
      const emptyResult: EpochReconcileResult = {
        epochClaimsReconciledCompleted: 0,
        epochClaimsRevertedClaimable: 0,
        epochClaimsExpired: 0,
        returnedPi: { WORK: 0, POLICING: 0, REFERRAL: 0 },
        bountyTranchesRestored: 0,
        bountyQuickClaimsRestored: 0,
      };
      if (limit === 0) {
        return emptyResult;
      }

      const graceMs =
        Number.isFinite(graceMinutes) && graceMinutes > 0
          ? graceMinutes * 60_000
          : 0;
      const cutoff = new Date(now.getTime() - graceMs);
      const poolStroops: Record<EpochPool, number> = {
        WORK: 0,
        POLICING: 0,
        REFERRAL: 0,
      };
      let epochClaimsReconciledCompleted = 0;
      let epochClaimsRevertedClaimable = 0;
      let epochClaimsExpired = 0;
      let bountyTranchesRestored = 0;
      let bountyQuickClaimsRestored = 0;

      const completedClaimCandidates = await prisma.$queryRaw<
        Array<{ id: string; paidAt: Date }>
      >`
        SELECT c."id" AS "id", MAX(p."updatedAt") AS "paidAt"
        FROM "EpochPayoutClaim" c
        JOIN "Payment" p
          ON p."purposeId" = c."id"
         AND p."type" = 'EPOCH_PAYOUT'
         AND p."status" = 'COMPLETED'
        WHERE c."status" = 'CLAIMABLE'
        GROUP BY c."id"
        ORDER BY c."id" ASC
        LIMIT ${limit}
      `;
      for (const candidate of completedClaimCandidates) {
        try {
          const flipped = await withSerializableRetry(() =>
            prisma.$transaction(
              async (tx) => {
                const completedPayment = await tx.payment.findFirst({
                  where: {
                    type: "EPOCH_PAYOUT",
                    purposeId: candidate.id,
                    status: "COMPLETED",
                  },
                  orderBy: { updatedAt: "desc" },
                  select: { updatedAt: true },
                });
                if (!completedPayment) {
                  return false;
                }
                const updated = await tx.epochPayoutClaim.updateMany({
                  where: { id: candidate.id, status: "CLAIMABLE" },
                  data: {
                    status: "CLAIMED",
                    claimedAt: completedPayment.updatedAt,
                  },
                });
                return updated.count === 1;
              },
              { isolationLevel: "Serializable" },
            ),
          );
          if (flipped) {
            epochClaimsReconciledCompleted += 1;
          }
        } catch (error) {
          console.error(
            "[epochs] reconcile row failed",
            { claimId: candidate.id, phase: "completed-claimable" },
            error,
          );
        }
      }

      const strandedClaimedCandidates = await prisma.$queryRaw<
        Array<{
          id: string;
          expiresAt: Date;
          pool: EpochPool;
          amountPi: number;
        }>
      >`
        SELECT c."id" AS "id",
               c."expiresAt" AS "expiresAt",
               c."pool" AS "pool",
               c."amountPi" AS "amountPi"
        FROM "EpochPayoutClaim" c
        WHERE c."status" = 'CLAIMED'
          AND c."claimedAt" IS NOT NULL
          AND c."claimedAt" <= ${cutoff}
          AND NOT EXISTS (
            SELECT 1 FROM "Payment" p
            WHERE p."type" = 'EPOCH_PAYOUT'
              AND p."purposeId" = c."id"
              AND p."status" <> 'CANCELLED'
          )
        ORDER BY c."claimedAt" ASC, c."id" ASC
        LIMIT ${limit}
      `;
      type StrandedClaimOutcome =
        | { kind: "skipped" }
        | { kind: "reverted" }
        | { kind: "expired"; pool: EpochPool; amountPi: number };
      for (const candidate of strandedClaimedCandidates) {
        try {
          const outcome = await withSerializableRetry(() =>
            prisma.$transaction(
              async (tx): Promise<StrandedClaimOutcome> => {
                const activePayment = await tx.payment.findFirst({
                  where: {
                    type: "EPOCH_PAYOUT",
                    purposeId: candidate.id,
                    status: { not: "CANCELLED" },
                  },
                  select: { paymentId: true },
                });
                if (activePayment) {
                  return { kind: "skipped" };
                }

                const claim = await tx.epochPayoutClaim.findUnique({
                  where: { id: candidate.id },
                  select: {
                    id: true,
                    status: true,
                    claimedAt: true,
                    expiresAt: true,
                    pool: true,
                    amountPi: true,
                  },
                });
                if (
                  !claim ||
                  claim.status !== "CLAIMED" ||
                  claim.claimedAt === null ||
                  claim.claimedAt.getTime() > cutoff.getTime()
                ) {
                  return { kind: "skipped" };
                }
                if (claim.expiresAt.getTime() > now.getTime()) {
                  const reverted = await tx.epochPayoutClaim.updateMany({
                    where: {
                      id: claim.id,
                      status: "CLAIMED",
                      claimedAt: { lte: cutoff },
                    },
                    data: { status: "CLAIMABLE", claimedAt: null },
                  });
                  return reverted.count === 1
                    ? { kind: "reverted" }
                    : { kind: "skipped" };
                }

                const expired = await tx.epochPayoutClaim.updateMany({
                  where: {
                    id: claim.id,
                    status: "CLAIMED",
                    claimedAt: { lte: cutoff },
                  },
                  data: { status: "EXPIRED" },
                });
                if (expired.count !== 1) {
                  return { kind: "skipped" };
                }
                const returnPi = stroopIntegerToPi(
                  piToStroopInteger(claim.amountPi),
                );
                const potUpdated = await tx.pot.updateMany({
                  where: { name: EPOCH_POOL_POT_NAME[claim.pool] },
                  data: { balance: { increment: returnPi } },
                });
                if (potUpdated.count !== 1) {
                  throw new Error(
                    `Pot not found while returning expired stranded claim for ${claim.pool}`,
                  );
                }
                return {
                  kind: "expired",
                  pool: claim.pool,
                  amountPi: claim.amountPi,
                };
              },
              { isolationLevel: "Serializable" },
            ),
          );
          if (outcome.kind === "reverted") {
            epochClaimsRevertedClaimable += 1;
          } else if (outcome.kind === "expired") {
            epochClaimsExpired += 1;
            poolStroops[outcome.pool] += piToStroopInteger(outcome.amountPi);
          }
        } catch (error) {
          console.error(
            "[epochs] reconcile row failed",
            { claimId: candidate.id, phase: "stranded-claimed" },
            error,
          );
        }
      }

      const trancheCandidates = await prisma.$queryRaw<
        Array<{ id: string }>
      >`
        SELECT r."id" AS "id"
        FROM "BountyTrancheReward" r
        WHERE r."isClaimed" = true
          AND r."claimedAmount" IS NOT NULL
          AND r."updatedAt" <= ${cutoff}
          AND NOT EXISTS (
            SELECT 1 FROM "Payment" p
            WHERE p."type" = 'CLAIM_REWARD'
              AND p."purposeId" = r."id"
              AND p."status" <> 'CANCELLED'
          )
        ORDER BY r."updatedAt" ASC, r."id" ASC
        LIMIT ${limit}
      `;
      for (const candidate of trancheCandidates) {
        try {
          const restored = await withSerializableRetry(() =>
            prisma.$transaction(
              async (tx) => {
                const activePayment = await tx.payment.findFirst({
                  where: {
                    type: "CLAIM_REWARD",
                    purposeId: candidate.id,
                    status: { not: "CANCELLED" },
                  },
                  select: { paymentId: true },
                });
                if (activePayment) {
                  return false;
                }

                const reward = await tx.bountyTrancheReward.findUnique({
                  where: { id: candidate.id },
                  select: {
                    id: true,
                    localBountyId: true,
                    isClaimed: true,
                    claimedAmount: true,
                    updatedAt: true,
                  },
                });
                if (
                  !reward ||
                  !reward.isClaimed ||
                  reward.claimedAmount === null ||
                  reward.updatedAt.getTime() > cutoff.getTime()
                ) {
                  return false;
                }

                const reset = await tx.bountyTrancheReward.updateMany({
                  where: {
                    id: candidate.id,
                    isClaimed: true,
                    claimedAmount: { not: null },
                    updatedAt: { lte: cutoff },
                  },
                  data: {
                    isClaimed: false,
                    claimedAmount: null,
                    updatedAt: now,
                  },
                });
                if (reset.count !== 1) {
                  return false;
                }

                const bounty = await tx.localBounty.findUnique({
                  where: { id: reward.localBountyId },
                  select: {
                    totalBounty: true,
                    bountyClaimed: true,
                    paymentId: true,
                    taxRateApplied: true,
                  },
                });
                if (!bounty) {
                  throw new Error(
                    "Local bounty not found during tranche reward reconciliation",
                  );
                }
                const bountyClaimed = clampBountyClaimedAfterReversal({
                  totalBounty: bounty.totalBounty,
                  bountyClaimed: bounty.bountyClaimed,
                  paymentId: bounty.paymentId,
                  reversedAmount: reward.claimedAmount,
                  taxRateApplied: bounty.taxRateApplied,
                  tax: localBountyLogicConfig.tax,
                });
                const bountyUpdated = await tx.localBounty.updateMany({
                  where: { id: reward.localBountyId },
                  data: { bountyClaimed },
                });
                if (bountyUpdated.count !== 1) {
                  throw new Error(
                    "Local bounty not found during tranche reward reconciliation",
                  );
                }
                return true;
              },
              { isolationLevel: "Serializable" },
            ),
          );
          if (restored) {
            bountyTranchesRestored += 1;
          }
        } catch (error) {
          console.error(
            "[epochs] reconcile row failed",
            { trancheRewardId: candidate.id, phase: "tranche-reward" },
            error,
          );
        }
      }

      // Legacy pre-migration ParticipantReward rows with `claimedAmount: null`
      // are intentionally skipped: we must not guess unrecorded payout amounts
      // when reconciling stranded quick claims.
      const quickClaimCandidates = await prisma.$queryRaw<
        Array<{ id: string }>
      >`
        SELECT r."id" AS "id"
        FROM "ParticipantReward" r
        WHERE r."isClaimed" = true
          AND r."claimedAmount" IS NOT NULL
          AND r."updatedAt" <= ${cutoff}
          AND NOT EXISTS (
            SELECT 1 FROM "Payment" p
            WHERE p."type" = 'CLAIM_REWARD'
              AND p."purposeId" = r."id"
              AND p."status" <> 'CANCELLED'
          )
        ORDER BY r."updatedAt" ASC, r."id" ASC
        LIMIT ${limit}
      `;
      for (const candidate of quickClaimCandidates) {
        try {
          const restored = await withSerializableRetry(() =>
            prisma.$transaction(
              async (tx) => {
                const activePayment = await tx.payment.findFirst({
                  where: {
                    type: "CLAIM_REWARD",
                    purposeId: candidate.id,
                    status: { not: "CANCELLED" },
                  },
                  select: { paymentId: true },
                });
                if (activePayment) {
                  return false;
                }

                const reward = await tx.participantReward.findUnique({
                  where: { id: candidate.id },
                  select: {
                    id: true,
                    localBountyId: true,
                    isClaimed: true,
                    claimedAmount: true,
                    updatedAt: true,
                  },
                });
                if (
                  !reward ||
                  !reward.isClaimed ||
                  reward.claimedAmount === null ||
                  reward.updatedAt.getTime() > cutoff.getTime()
                ) {
                  return false;
                }

                const reset = await tx.participantReward.updateMany({
                  where: {
                    id: candidate.id,
                    isClaimed: true,
                    claimedAmount: { not: null },
                    updatedAt: { lte: cutoff },
                  },
                  data: {
                    isClaimed: false,
                    claimedAmount: null,
                    updatedAt: now,
                  },
                });
                if (reset.count !== 1) {
                  return false;
                }

                const bounty = await tx.localBounty.findUnique({
                  where: { id: reward.localBountyId },
                  select: {
                    totalBounty: true,
                    bountyClaimed: true,
                    paymentId: true,
                    taxRateApplied: true,
                  },
                });
                if (!bounty) {
                  throw new Error(
                    "Local bounty not found during quick claim reconciliation",
                  );
                }
                const bountyClaimed = clampBountyClaimedAfterReversal({
                  totalBounty: bounty.totalBounty,
                  bountyClaimed: bounty.bountyClaimed,
                  paymentId: bounty.paymentId,
                  reversedAmount: reward.claimedAmount,
                  taxRateApplied: bounty.taxRateApplied,
                  tax: localBountyLogicConfig.tax,
                });
                const bountyUpdated = await tx.localBounty.updateMany({
                  where: { id: reward.localBountyId },
                  data: { bountyClaimed },
                });
                if (bountyUpdated.count !== 1) {
                  throw new Error(
                    "Local bounty not found during quick claim reconciliation",
                  );
                }
                return true;
              },
              { isolationLevel: "Serializable" },
            ),
          );
          if (restored) {
            bountyQuickClaimsRestored += 1;
          }
        } catch (error) {
          console.error(
            "[epochs] reconcile row failed",
            { participantRewardId: candidate.id, phase: "quick-claim" },
            error,
          );
        }
      }

      return {
        epochClaimsReconciledCompleted,
        epochClaimsRevertedClaimable,
        epochClaimsExpired,
        returnedPi: {
          WORK: stroopIntegerToPi(poolStroops.WORK),
          POLICING: stroopIntegerToPi(poolStroops.POLICING),
          REFERRAL: stroopIntegerToPi(poolStroops.REFERRAL),
        },
        bountyTranchesRestored,
        bountyQuickClaimsRestored,
      };
    },
  };
}
