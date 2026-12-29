import type { PrismaClient } from "@/generated/prisma/client";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import {
  EPOCH_POOL_POT_NAME,
  piToStroopInteger,
  stroopIntegerToPi,
} from "../core";
import {
  EPOCH_POOLS,
  type EpochClaimDecision,
  type EpochClaimSnapshot,
  type EpochExpiryResult,
  type EpochPool,
  type EpochStore,
} from "../types";

export function createPrismaEpochClaimStore(
  prisma: PrismaClient,
): Pick<
  EpochStore,
  "claimPayout" | "rollbackClaimPayout" | "expireUnclaimedPayouts"
> {
  return {
    async claimPayout(claimId, callerId, now, decide) {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const claim = await tx.epochPayoutClaim.findUnique({
              where: { id: claimId },
              select: {
                id: true,
                userId: true,
                status: true,
                expiresAt: true,
                amountPi: true,
              },
            });
            const snapshot: EpochClaimSnapshot = {
              claim: claim
                ? {
                    id: claim.id,
                    userId: claim.userId,
                    status: claim.status,
                    expiresAt: claim.expiresAt,
                    amountPi: claim.amountPi,
                  }
                : null,
            };
            const decision = decide(snapshot);
            if (decision.action === "reject") {
              return decision;
            }

            const updated = await tx.epochPayoutClaim.updateMany({
              where: {
                id: claimId,
                userId: callerId,
                status: "CLAIMABLE",
                expiresAt: { gt: now },
              },
              data: { status: "CLAIMED", claimedAt: now },
            });
            if (updated.count !== 1) {
              return {
                action: "reject",
                code: "not_claimable",
                status: 409,
                message: "Epoch payout claim conflict",
              } satisfies EpochClaimDecision;
            }

            return decision;
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async rollbackClaimPayout(input) {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const activePayment = await tx.payment.findFirst({
              where: {
                type: "EPOCH_PAYOUT",
                purposeId: input.claimId,
                status: { not: "CANCELLED" },
              },
              select: { paymentId: true },
            });
            if (activePayment) {
              return { rolledBack: false };
            }

            const reverted = await tx.epochPayoutClaim.updateMany({
              where: {
                id: input.claimId,
                userId: input.callerId,
                status: "CLAIMED",
                claimedAt: input.claimedAt,
              },
              data: { status: "CLAIMABLE", claimedAt: null },
            });

            return { rolledBack: reverted.count === 1 };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async expireUnclaimedPayouts(now, take): Promise<EpochExpiryResult> {
      const limit =
        Number.isFinite(take) && take > 0 ? Math.floor(take) : 0;
      const emptyResult: EpochExpiryResult = {
        expiredCount: 0,
        returnedPi: { WORK: 0, POLICING: 0, REFERRAL: 0 },
      };
      if (limit === 0) {
        return emptyResult;
      }

      const pageSize = Math.min(limit, 100);
      const maxScan = limit * 5;

      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx): Promise<EpochExpiryResult> => {
            const poolStroops: Record<EpochPool, number> = {
              WORK: 0,
              POLICING: 0,
              REFERRAL: 0,
            };
            let expiredCount = 0;
            let scanned = 0;
            let cursor: { expiresAt: Date; id: string } | null = null;

            // Exclude claims with an active INITIALIZED payout up front so a
            // large backlog of in-flight payouts cannot starve expirable rows
            // behind them. A purposeId that also has a COMPLETED payout is not
            // blocked: COMPLETED wins and reconciles the claim to CLAIMED.
            const initializedPayments = await tx.payment.findMany({
              where: { type: "EPOCH_PAYOUT", status: "INITIALIZED" },
              select: { purposeId: true },
            });
            const initializedCandidateIds = Array.from(
              new Set(
                initializedPayments.map((payment) => payment.purposeId),
              ),
            );
            let blockedIds: string[] = [];
            if (initializedCandidateIds.length > 0) {
              const completedPayments = await tx.payment.findMany({
                where: {
                  type: "EPOCH_PAYOUT",
                  status: "COMPLETED",
                  purposeId: { in: initializedCandidateIds },
                },
                select: { purposeId: true },
              });
              const completedIds = new Set(
                completedPayments.map((payment) => payment.purposeId),
              );
              blockedIds = initializedCandidateIds.filter(
                (purposeId) => !completedIds.has(purposeId),
              );
            }

            while (expiredCount < limit && scanned < maxScan) {
              const takeRows = Math.min(pageSize, maxScan - scanned);
              if (takeRows <= 0) {
                break;
              }
              const due: Array<{
                id: string;
                pool: EpochPool;
                amountPi: number;
                expiresAt: Date;
              }> = await tx.epochPayoutClaim.findMany({
                where: {
                  status: "CLAIMABLE",
                  expiresAt: { lte: now },
                  ...(blockedIds.length > 0
                    ? { id: { notIn: blockedIds } }
                    : {}),
                  ...(cursor
                    ? {
                        OR: [
                          { expiresAt: { gt: cursor.expiresAt } },
                          {
                            expiresAt: cursor.expiresAt,
                            id: { gt: cursor.id },
                          },
                        ],
                      }
                    : {}),
                },
                orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
                take: takeRows,
                select: {
                  id: true,
                  pool: true,
                  amountPi: true,
                  expiresAt: true,
                },
              });
              if (due.length === 0) {
                break;
              }
              scanned += due.length;

              const payments = await tx.payment.findMany({
                where: {
                  type: "EPOCH_PAYOUT",
                  purposeId: { in: due.map((claim) => claim.id) },
                  status: { not: "CANCELLED" },
                },
                select: {
                  purposeId: true,
                  status: true,
                  updatedAt: true,
                },
              });
              const paymentByPurpose = new Map<
                string,
                { status: string; updatedAt: Date }
              >();
              for (const payment of payments) {
                const existing = paymentByPurpose.get(payment.purposeId);
                // COMPLETED must always take precedence over INITIALIZED.
                if (!existing || payment.status === "COMPLETED") {
                  paymentByPurpose.set(payment.purposeId, {
                    status: payment.status,
                    updatedAt: payment.updatedAt,
                  });
                }
              }

              for (const claim of due) {
                if (expiredCount >= limit) {
                  break;
                }
                const payment = paymentByPurpose.get(claim.id);
                if (payment?.status === "COMPLETED") {
                  await tx.epochPayoutClaim.updateMany({
                    where: {
                      id: claim.id,
                      status: "CLAIMABLE",
                      expiresAt: { lte: now },
                    },
                    data: {
                      status: "CLAIMED",
                      claimedAt: payment.updatedAt,
                    },
                  });
                  continue;
                }
                if (payment?.status === "INITIALIZED") {
                  continue;
                }
                const updated = await tx.epochPayoutClaim.updateMany({
                  where: {
                    id: claim.id,
                    status: "CLAIMABLE",
                    expiresAt: { lte: now },
                  },
                  data: { status: "EXPIRED" },
                });
                if (updated.count !== 1) {
                  continue;
                }
                expiredCount += 1;
                poolStroops[claim.pool] += piToStroopInteger(claim.amountPi);
              }

              const last: { expiresAt: Date; id: string } | undefined =
                due[due.length - 1];
              cursor = last
                ? { expiresAt: last.expiresAt, id: last.id }
                : null;
              if (due.length < takeRows) {
                break;
              }
            }

            for (const pool of EPOCH_POOLS) {
              const returnedPi = stroopIntegerToPi(poolStroops[pool]);
              if (returnedPi <= 0) {
                continue;
              }
              const updated = await tx.pot.updateMany({
                where: { name: EPOCH_POOL_POT_NAME[pool] },
                data: { balance: { increment: returnedPi } },
              });
              if (updated.count !== 1) {
                throw new Error(
                  `Pot not found while returning expired claims for ${pool}`,
                );
              }
            }

            return {
              expiredCount,
              returnedPi: {
                WORK: stroopIntegerToPi(poolStroops.WORK),
                POLICING: stroopIntegerToPi(poolStroops.POLICING),
                REFERRAL: stroopIntegerToPi(poolStroops.REFERRAL),
              },
            };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },
  };
}
