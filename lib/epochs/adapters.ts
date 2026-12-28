import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { localBountyLogicConfig } from "@/config/rules";
import { clampBountyClaimedAfterReversal } from "@/lib/payments/rules";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import {
  EPOCH_POOL_POT_NAME,
  piToStroopInteger,
  planDueEpochClose,
  stroopIntegerToPi,
} from "./core";
import {
  EPOCH_POOLS,
  type EpochClaimDecision,
  type EpochClaimSnapshot,
  type EpochCloseDueResult,
  type EpochEvent,
  type EpochEventPort,
  type EpochExpiryResult,
  type EpochPool,
  type EpochReconcileResult,
  type EpochStore,
  type EpochStepPort,
} from "./types";

const EPOCH_SELECT = {
  id: true,
  epochNumber: true,
  status: true,
  startsAt: true,
  endsAt: true,
  workBudgetPi: true,
  policingBudgetPi: true,
  referralBudgetPi: true,
} as const;

const EPOCH_POT_NAMES = EPOCH_POOLS.map((pool) => EPOCH_POOL_POT_NAME[pool]);

export type InngestEpochStepLike = {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  sendEvent(id: string, payload: EpochEvent): Promise<unknown>;
};

type InngestEpochRuntimeStepLike = {
  run(id: string, fn: () => Promise<unknown>): Promise<unknown>;
  sendEvent(id: string, payload: EpochEvent): Promise<unknown>;
};

export function createInngestEpochEvents(
  send: (event: EpochEvent) => Promise<unknown>,
): EpochEventPort {
  return {
    async send(event: EpochEvent): Promise<void> {
      await send(event);
    },
  };
}

export function createInngestEpochStepPort(
  step: InngestEpochStepLike,
): EpochStepPort {
  const runtime = step as InngestEpochRuntimeStepLike;
  return {
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return (await runtime.run(id, fn)) as T;
    },
    async emit(stepId: string, event: EpochEvent): Promise<void> {
      const payload = {
        id: event.id,
        name: event.name,
        data: event.data,
      } as EpochEvent;
      await runtime.sendEvent(stepId, payload);
    },
  };
}

export function createPrismaEpochStore(prisma: PrismaClient): EpochStore {
  async function loadSettledSummary(
    tx: Prisma.TransactionClient,
    epoch: { id: string; epochNumber: number },
  ): Promise<EpochCloseDueResult> {
    const nextEpoch = await tx.rewardEpoch.findUnique({
      where: { epochNumber: epoch.epochNumber + 1 },
      select: {
        id: true,
        workBudgetPi: true,
        policingBudgetPi: true,
        referralBudgetPi: true,
      },
    });
    const [claims, rolloversCreated] = await Promise.all([
      tx.epochPayoutClaim.findMany({
        where: { epochId: epoch.id },
        select: { pool: true, amountPi: true },
      }),
      tx.epochShare.count({
        where: { sourceType: "ROLLOVER", sourceId: epoch.id },
      }),
    ]);

    const poolStroops: Record<EpochPool, number> = {
      WORK: 0,
      POLICING: 0,
      REFERRAL: 0,
    };
    for (const claim of claims) {
      poolStroops[claim.pool] += piToStroopInteger(claim.amountPi);
    }

    return {
      outcome: "settled",
      epochId: epoch.id,
      epochNumber: epoch.epochNumber,
      nextEpochId: nextEpoch?.id ?? "",
      nextEpochNumber: epoch.epochNumber + 1,
      claimsCreated: claims.length,
      rolloversCreated,
      totalAllocatedPi: {
        WORK: stroopIntegerToPi(poolStroops.WORK),
        POLICING: stroopIntegerToPi(poolStroops.POLICING),
        REFERRAL: stroopIntegerToPi(poolStroops.REFERRAL),
      },
      nextBudgets: {
        workBudgetPi: nextEpoch?.workBudgetPi ?? 0,
        policingBudgetPi: nextEpoch?.policingBudgetPi ?? 0,
        referralBudgetPi: nextEpoch?.referralBudgetPi ?? 0,
      },
    };
  }

  return {
    async getActiveEpochSnapshot(userId) {
      const epoch = await prisma.rewardEpoch.findFirst({
        where: { status: "OPEN" },
        orderBy: { epochNumber: "desc" },
        select: {
          id: true,
          epochNumber: true,
          startsAt: true,
          endsAt: true,
          workBudgetPi: true,
          policingBudgetPi: true,
          referralBudgetPi: true,
        },
      });

      if (!epoch) {
        return { epoch: null, shares: [], userClaims: [] };
      }

      type RolloverShareGroup = {
        pool: EpochPool;
        _sum: { shares: number | null };
      };

      const [shareGroups, userClaims, rolloverGroups] = await Promise.all([
        prisma.epochShare.groupBy({
          by: ["userId", "pool"],
          where: { epochId: epoch.id, status: "ACTIVE" },
          _sum: { shares: true },
        }),
        userId
          ? prisma.epochPayoutClaim.findMany({
              where: { userId },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take: 50,
              select: {
                id: true,
                epochId: true,
                pool: true,
                shares: true,
                amountPi: true,
                status: true,
                expiresAt: true,
                claimedAt: true,
                createdAt: true,
              },
            })
          : Promise.resolve([]),
        userId
          ? prisma.epochShare.groupBy({
              by: ["pool"],
              where: {
                epochId: epoch.id,
                userId,
                status: "ACTIVE",
                sourceType: "ROLLOVER",
              },
              _sum: { shares: true },
            })
          : Promise.resolve([] as RolloverShareGroup[]),
      ]);

      const shares = shareGroups.map((row) => ({
        userId: row.userId,
        pool: row.pool,
        shares: row._sum.shares ?? 0,
      }));

      if (!userId) {
        return { epoch, shares, userClaims };
      }

      const rolloverShares: Record<EpochPool, number> = {
        WORK: 0,
        POLICING: 0,
        REFERRAL: 0,
      };
      for (const row of rolloverGroups) {
        rolloverShares[row.pool] = row._sum.shares ?? 0;
      }

      return { epoch, shares, userClaims, rolloverShares };
    },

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

    async findDueEpoch(now) {
      const due = await prisma.rewardEpoch.findFirst({
        where: { status: "OPEN", endsAt: { lte: now } },
        orderBy: { epochNumber: "asc" },
        select: { id: true, epochNumber: true },
      });
      return due
        ? { epochId: due.id, epochNumber: due.epochNumber }
        : null;
    },

    async settleDueEpoch(epochNumber, now): Promise<EpochCloseDueResult> {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx): Promise<EpochCloseDueResult> => {
            const epoch = await tx.rewardEpoch.findUnique({
              where: { epochNumber },
              select: EPOCH_SELECT,
            });
            if (!epoch) {
              return { outcome: "noop" };
            }
            if (epoch.status === "SETTLED") {
              return loadSettledSummary(tx, epoch);
            }
            if (
              epoch.status !== "OPEN" ||
              epoch.endsAt.getTime() > now.getTime()
            ) {
              return { outcome: "noop" };
            }

            const transitioned = await tx.rewardEpoch.updateMany({
              where: { id: epoch.id, status: "OPEN" },
              data: { status: "SETTLING" },
            });
            if (transitioned.count !== 1) {
              return { outcome: "noop" };
            }

            const [shareGroups, potRows] = await Promise.all([
              tx.epochShare.groupBy({
                by: ["userId", "pool"],
                where: { epochId: epoch.id, status: "ACTIVE" },
                _sum: { shares: true },
              }),
              tx.pot.findMany({
                where: { name: { in: EPOCH_POT_NAMES } },
                select: { name: true, balance: true },
              }),
            ]);
            const shares = shareGroups.map((row) => ({
              userId: row.userId,
              pool: row.pool,
              shares: row._sum.shares ?? 0,
            }));

            const balanceByName = new Map(
              potRows.map((row) => [row.name, row.balance]),
            );
            const potBalances: Record<EpochPool, number> = {
              WORK: balanceByName.get(EPOCH_POOL_POT_NAME.WORK) ?? 0,
              POLICING:
                balanceByName.get(EPOCH_POOL_POT_NAME.POLICING) ?? 0,
              REFERRAL:
                balanceByName.get(EPOCH_POOL_POT_NAME.REFERRAL) ?? 0,
            };

            const plan = planDueEpochClose({
              epoch,
              shares,
              potBalances,
              now,
            });

            if (plan.claims.length > 0) {
              await tx.epochPayoutClaim.createMany({
                data: plan.claims.map((claim) => ({
                  epochId: plan.epochId,
                  userId: claim.userId,
                  pool: claim.pool,
                  shares: claim.shares,
                  amountPi: claim.amountPi,
                  status: "CLAIMABLE",
                  expiresAt: claim.expiresAt,
                })),
                skipDuplicates: true,
              });
            }

            for (const pool of EPOCH_POOLS) {
              const poolPlan = plan.pools[pool];
              if (poolPlan.totalAllocatedPi <= 0) {
                continue;
              }
              const updated = await tx.pot.updateMany({
                where: {
                  name: poolPlan.potName,
                  balance: { gte: poolPlan.totalAllocatedPi },
                },
                data: {
                  balance: { decrement: poolPlan.totalAllocatedPi },
                },
              });
              if (updated.count !== 1) {
                throw new Error(
                  `Pot balance guard failed while settling ${pool}`,
                );
              }
            }

            const existingNext = await tx.rewardEpoch.findUnique({
              where: { epochNumber: plan.nextEpoch.epochNumber },
              select: { id: true },
            });
            let nextEpochId: string;
            if (existingNext) {
              nextEpochId = existingNext.id;
            } else {
              const nextEpoch = await tx.rewardEpoch.create({
                data: {
                  epochNumber: plan.nextEpoch.epochNumber,
                  status: "OPEN",
                  startsAt: plan.nextEpoch.startsAt,
                  endsAt: plan.nextEpoch.endsAt,
                  workBudgetPi: plan.nextEpoch.workBudgetPi,
                  policingBudgetPi: plan.nextEpoch.policingBudgetPi,
                  referralBudgetPi: plan.nextEpoch.referralBudgetPi,
                },
                select: { id: true },
              });
              nextEpochId = nextEpoch.id;
            }

            if (plan.rollovers.length > 0) {
              await tx.epochShare.createMany({
                data: plan.rollovers.map((rollover) => ({
                  epochId: nextEpochId,
                  userId: rollover.userId,
                  pool: rollover.pool,
                  sourceType: "ROLLOVER",
                  sourceId: plan.epochId,
                  shares: rollover.shares,
                  status: "ACTIVE",
                })),
                skipDuplicates: true,
              });
            }

            const settled = await tx.rewardEpoch.updateMany({
              where: { id: plan.epochId, status: "SETTLING" },
              data: { status: "SETTLED", settledAt: now },
            });
            if (settled.count !== 1) {
              throw new Error("Failed to mark epoch SETTLED");
            }

            return {
              outcome: "settled",
              epochId: plan.epochId,
              epochNumber: plan.epochNumber,
              nextEpochId,
              nextEpochNumber: plan.nextEpoch.epochNumber,
              claimsCreated: plan.claims.length,
              rolloversCreated: plan.rollovers.length,
              totalAllocatedPi: {
                WORK: plan.pools.WORK.totalAllocatedPi,
                POLICING: plan.pools.POLICING.totalAllocatedPi,
                REFERRAL: plan.pools.REFERRAL.totalAllocatedPi,
              },
              nextBudgets: {
                workBudgetPi: plan.nextEpoch.workBudgetPi,
                policingBudgetPi: plan.nextEpoch.policingBudgetPi,
                referralBudgetPi: plan.nextEpoch.referralBudgetPi,
              },
            };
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
