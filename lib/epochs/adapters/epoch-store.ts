import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import {
  EPOCH_POOL_POT_NAME,
  planDueEpochClose,
  piToStroopInteger,
  stroopIntegerToPi,
} from "../core";
import { buildCurrentEpochRuleSnapshot } from "../rules";
import {
  EPOCH_POOLS,
  type EpochCloseDueResult,
  type EpochPool,
  type EpochStore,
} from "../types";
import { EPOCH_POT_NAMES } from "./store-shared";

const EPOCH_SNAPSHOT_SELECT = {
  workCapPerSharePi: true,
  policingCapPerSharePi: true,
  referralCapPerSharePi: true,
  minPotPi: true,
  potReleaseFraction: true,
  concentrationCap: true,
  concentrationMinEarners: true,
  minClaimPi: true,
  claimExpiryDays: true,
  epochDurationDays: true,
  workWeightsJson: true,
} as const;

const EPOCH_SELECT = {
  id: true,
  epochNumber: true,
  status: true,
  startsAt: true,
  endsAt: true,
  workBudgetPi: true,
  policingBudgetPi: true,
  referralBudgetPi: true,
  ...EPOCH_SNAPSHOT_SELECT,
} as const;

export function createPrismaEpochLifecycleStore(
  prisma: PrismaClient,
): Pick<
  EpochStore,
  "getActiveEpochSnapshot" | "findDueEpoch" | "settleDueEpoch"
> {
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
        select: {
          id: true,
          userId: true,
          pool: true,
          amountPi: true,
          expiresAt: true,
          status: true,
        },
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
      claims: claims
        .filter((claim) => claim.status === "CLAIMABLE")
        .map((claim) => ({
          id: claim.id,
          userId: claim.userId,
          pool: claim.pool,
          amountPi: claim.amountPi,
          expiresAt: claim.expiresAt,
        })),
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
          ...EPOCH_SNAPSHOT_SELECT,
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

            const nextEpochRules = buildCurrentEpochRuleSnapshot();
            const plan = planDueEpochClose({
              epoch,
              shares,
              potBalances,
              now,
              nextEpochRules,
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

            const claimNotices =
              plan.claims.length > 0
                ? await tx.epochPayoutClaim.findMany({
                    where: { epochId: plan.epochId, status: "CLAIMABLE" },
                    select: {
                      id: true,
                      userId: true,
                      pool: true,
                      amountPi: true,
                      expiresAt: true,
                    },
                  })
                : [];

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
                  workCapPerSharePi: nextEpochRules.workCapPerSharePi,
                  policingCapPerSharePi:
                    nextEpochRules.policingCapPerSharePi,
                  referralCapPerSharePi:
                    nextEpochRules.referralCapPerSharePi,
                  minPotPi: nextEpochRules.minPotPi,
                  potReleaseFraction: nextEpochRules.potReleaseFraction,
                  concentrationCap: nextEpochRules.concentrationCap,
                  concentrationMinEarners:
                    nextEpochRules.concentrationMinEarners,
                  minClaimPi: nextEpochRules.minClaimPi,
                  claimExpiryDays: nextEpochRules.claimExpiryDays,
                  epochDurationDays: nextEpochRules.epochDurationDays,
                  workWeightsJson:
                    nextEpochRules.workWeightsJson as Prisma.InputJsonValue,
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
              claims: claimNotices.map((claim) => ({
                id: claim.id,
                userId: claim.userId,
                pool: claim.pool,
                amountPi: claim.amountPi,
                expiresAt: claim.expiresAt,
              })),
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
  };
}
