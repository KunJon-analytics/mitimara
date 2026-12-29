import type { PrismaClient } from "@/generated/prisma/client";
import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
  type SurvivalTrancheStage,
} from "@/lib/local-bounty/utils";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import { buildPendingBountyStageTreesWhere } from "../rules/bounty-finality";
import { floorToStroops, STROOP_SCALE } from "../rules/u2a";

const DEFAULT_BATCH_SIZE = 100;

const SURVIVAL_STAGES: readonly SurvivalTrancheStage[] = [
  "PLANTING",
  "SURVIVAL_90D",
  "SURVIVAL_365D",
];

export type SweepEmptyBountyTranchesOptions = Readonly<{
  treeRewardPotName: string;
  localBountyTax: number;
  now?: () => Date;
  batchSize?: number;
}>;

export type SweepEmptyBountyTranchesResult = Readonly<{
  sweptPlantingCount: number;
  swept90Count: number;
  swept365Count: number;
  sweptQuickCount: number;
  totalSweptPi: number;
}>;

type SurvivalCandidate = {
  id: string;
  totalBounty: number;
  bountyClaimed: number;
  endDate: Date;
  survival90SweptAt: Date | null;
  survival365SweptAt: Date | null;
};

type QuickCandidate = {
  id: string;
  totalBounty: number;
  bountyClaimed: number;
  endDate: Date;
};

type SurvivalSweepOutcome = {
  sweptPlantingCount: number;
  swept90Count: number;
  swept365Count: number;
  sweptPi: number;
};

function toStroopInteger(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  return Math.round(floorToStroops(amount) * STROOP_SCALE);
}

function remainingStroops(
  totalBounty: number,
  bountyClaimed: number,
): number {
  return toStroopInteger(totalBounty - bountyClaimed);
}

function isUnlocked(
  now: Date,
  endDate: Date,
  stage: SurvivalTrancheStage,
): boolean {
  return (
    now.getTime() >= getTrancheUnlockDate(endDate, stage).getTime()
  );
}

function shouldSkipSurvivalCandidate(
  bounty: SurvivalCandidate,
  now: Date,
): boolean {
  if (remainingStroops(bounty.totalBounty, bounty.bountyClaimed) > 0) {
    return false;
  }
  const unlock90 = getTrancheUnlockDate(bounty.endDate, "SURVIVAL_90D");
  const unlock365 = getTrancheUnlockDate(bounty.endDate, "SURVIVAL_365D");
  return (
    (bounty.survival90SweptAt !== null ||
      now.getTime() < unlock90.getTime()) &&
    (bounty.survival365SweptAt !== null ||
      now.getTime() < unlock365.getTime())
  );
}

async function sweepSurvivalBounty(
  prisma: PrismaClient,
  bountyId: string,
  options: SweepEmptyBountyTranchesOptions,
  now: Date,
): Promise<SurvivalSweepOutcome | null> {
  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx): Promise<SurvivalSweepOutcome | null> => {
        const bounty = await tx.localBounty.findUnique({
          where: { id: bountyId },
          select: {
            id: true,
            totalBounty: true,
            bountyClaimed: true,
            paymentId: true,
            mode: true,
            endDate: true,
            survival90SweptAt: true,
            survival365SweptAt: true,
          },
        });

        if (
          !bounty ||
          bounty.mode !== "SURVIVAL_ESCROW" ||
          bounty.paymentId === null ||
          shouldSkipSurvivalCandidate(bounty, now)
        ) {
          return null;
        }

        const rows = await tx.bountyTrancheReward.findMany({
          where: { localBountyId: bountyId },
          select: {
            stage: true,
            treesPlanted: true,
            treesVerified: true,
            isClaimed: true,
            claimedAmount: true,
          },
        });

        if (
          rows.some((row) => row.isClaimed && row.claimedAmount === null)
        ) {
          return null;
        }

        const taxStroops = toStroopInteger(
          bounty.totalBounty * options.localBountyTax,
        );
        const totalClaimedRewardsStroops = rows.reduce(
          (total, row) =>
            row.isClaimed
              ? total + toStroopInteger(row.claimedAmount ?? 0)
              : total,
          0,
        );
        const alreadySweptStroops = Math.max(
          0,
          toStroopInteger(bounty.bountyClaimed) -
            taxStroops -
            totalClaimedRewardsStroops,
        );

        type StageInfo = {
          stage: SurvivalTrancheStage;
          stageUnusedStroops: number;
          activeRowCount: number;
          unclaimedActive: boolean;
          alreadyStamped: boolean;
          unlocked: boolean;
        };

        const infos = SURVIVAL_STAGES.map((stage): StageInfo => {
          const stageRows = rows.filter((row) => row.stage === stage);
          const activeRows = stageRows.filter(
            (row) => row.treesPlanted > 0 || row.treesVerified > 0,
          );
          const stageClaimedStroops = stageRows.reduce(
            (total, row) =>
              row.isClaimed
                ? total + toStroopInteger(row.claimedAmount ?? 0)
                : total,
            0,
          );
          const budgetStroops = toStroopInteger(
            getTrancheBudgetPi(
              bounty.totalBounty,
              options.localBountyTax,
              stage,
            ),
          );
          const alreadyStamped =
            stage === "SURVIVAL_90D"
              ? bounty.survival90SweptAt !== null
              : stage === "SURVIVAL_365D"
                ? bounty.survival365SweptAt !== null
                : false;
          return {
            stage,
            stageUnusedStroops: Math.max(
              0,
              budgetStroops - stageClaimedStroops,
            ),
            activeRowCount: activeRows.length,
            unclaimedActive: activeRows.some((row) => !row.isClaimed),
            alreadyStamped,
            unlocked: isUnlocked(now, bounty.endDate, stage),
          };
        });

        const maxRemainingStroops = remainingStroops(
          bounty.totalBounty,
          bounty.bountyClaimed,
        );
        const hasStampableEmptyStage = infos.some(
          (info) =>
            info.stage !== "PLANTING" &&
            !info.alreadyStamped &&
            info.unlocked &&
            info.activeRowCount === 0,
        );
        if (maxRemainingStroops <= 0 && !hasStampableEmptyStage) {
          return null;
        }

        const blockedByPending = new Map<SurvivalTrancheStage, boolean>();
        for (const info of infos) {
          if (
            info.alreadyStamped ||
            !info.unlocked ||
            info.unclaimedActive
          ) {
            blockedByPending.set(info.stage, true);
            continue;
          }
          const pending = await tx.tree.count({
            where: buildPendingBountyStageTreesWhere(
              bountyId,
              info.stage,
              now,
            ),
          });
          blockedByPending.set(info.stage, pending > 0);
        }

        const isNewlySweepable = (info: StageInfo): boolean =>
          !info.alreadyStamped &&
          info.unlocked &&
          !info.unclaimedActive &&
          !blockedByPending.get(info.stage);

        const allocated = new Map<SurvivalTrancheStage, number>(
          SURVIVAL_STAGES.map((stage) => [stage, 0]),
        );
        let unallocatedSweptStroops = alreadySweptStroops;

        for (const info of infos) {
          if (!info.alreadyStamped) continue;
          const current = allocated.get(info.stage) ?? 0;
          const take = Math.min(
            unallocatedSweptStroops,
            Math.max(0, info.stageUnusedStroops - current),
          );
          allocated.set(info.stage, current + take);
          unallocatedSweptStroops -= take;
        }
        for (const info of infos) {
          if (!isNewlySweepable(info)) continue;
          const current = allocated.get(info.stage) ?? 0;
          const take = Math.min(
            unallocatedSweptStroops,
            Math.max(0, info.stageUnusedStroops - current),
          );
          allocated.set(info.stage, current + take);
          unallocatedSweptStroops -= take;
        }

        let deltaStroops = 0;
        let remainingBudget = maxRemainingStroops;
        let sweptPlantingCount = 0;
        let swept90Count = 0;
        let swept365Count = 0;
        let stamp90 = false;
        let stamp365 = false;

        for (const info of infos) {
          if (!isNewlySweepable(info)) continue;
          const rawDelta = Math.max(
            0,
            info.stageUnusedStroops - (allocated.get(info.stage) ?? 0),
          );
          const delta = Math.min(rawDelta, remainingBudget);
          if (delta > 0) {
            deltaStroops += delta;
            remainingBudget -= delta;
          }
          if (info.stage === "PLANTING") {
            if (delta > 0) {
              sweptPlantingCount += 1;
            }
          } else if (info.stage === "SURVIVAL_90D") {
            if (info.activeRowCount === 0) {
              stamp90 = true;
            }
            if (delta > 0 || stamp90) {
              swept90Count += 1;
            }
          } else {
            if (info.activeRowCount === 0) {
              stamp365 = true;
            }
            if (delta > 0 || stamp365) {
              swept365Count += 1;
            }
          }
        }

        if (deltaStroops === 0 && !stamp90 && !stamp365) {
          return null;
        }

        const sweptPi = floorToStroops(deltaStroops / STROOP_SCALE);
        const updated = await tx.localBounty.updateMany({
          where: {
            id: bountyId,
            mode: "SURVIVAL_ESCROW",
            paymentId: { not: null },
            bountyClaimed: bounty.bountyClaimed,
            ...(stamp90 ? { survival90SweptAt: null } : {}),
            ...(stamp365 ? { survival365SweptAt: null } : {}),
          },
          data: {
            ...(deltaStroops > 0
              ? { bountyClaimed: { increment: sweptPi } }
              : {}),
            ...(stamp90 ? { survival90SweptAt: now } : {}),
            ...(stamp365 ? { survival365SweptAt: now } : {}),
          },
        });
        if (updated.count !== 1) {
          return null;
        }

        if (deltaStroops > 0) {
          const potUpdated = await tx.pot.updateMany({
            where: { name: options.treeRewardPotName },
            data: { balance: { increment: sweptPi } },
          });
          if (potUpdated.count !== 1) {
            throw new Error(
              `Tree reward pot "${options.treeRewardPotName}" not found while sweeping expired bounty tranches`,
            );
          }
        }

        return { sweptPlantingCount, swept90Count, swept365Count, sweptPi };
      },
      { isolationLevel: "Serializable" },
    ),
  );
}

async function sweepQuickBounty(
  prisma: PrismaClient,
  bountyId: string,
  options: SweepEmptyBountyTranchesOptions,
  now: Date,
): Promise<number | null> {
  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx): Promise<number | null> => {
        const bounty = await tx.localBounty.findUnique({
          where: { id: bountyId },
          select: {
            id: true,
            totalBounty: true,
            bountyClaimed: true,
            paymentId: true,
            mode: true,
            endDate: true,
          },
        });

        if (
          !bounty ||
          bounty.mode !== "QUICK_PLANTING" ||
          bounty.paymentId === null ||
          bounty.endDate.getTime() > now.getTime()
        ) {
          return null;
        }

        const remaining = remainingStroops(
          bounty.totalBounty,
          bounty.bountyClaimed,
        );
        if (remaining <= 0) {
          return null;
        }

        const pendingTrees = await tx.tree.count({
          where: buildPendingBountyStageTreesWhere(
            bountyId,
            "PLANTING",
            now,
          ),
        });
        if (pendingTrees > 0) {
          return null;
        }

        const unclaimedActiveRewards = await tx.participantReward.count({
          where: {
            localBountyId: bountyId,
            isClaimed: false,
            OR: [{ treesPlanted: { gt: 0 } }, { treesVerified: { gt: 0 } }],
          },
        });
        if (unclaimedActiveRewards > 0) {
          return null;
        }

        const sweptPi = floorToStroops(remaining / STROOP_SCALE);
        const updated = await tx.localBounty.updateMany({
          where: {
            id: bountyId,
            mode: "QUICK_PLANTING",
            paymentId: { not: null },
            bountyClaimed: bounty.bountyClaimed,
          },
          data: {
            bountyClaimed: floorToStroops(bounty.totalBounty),
          },
        });
        if (updated.count !== 1) {
          return null;
        }

        const potUpdated = await tx.pot.updateMany({
          where: { name: options.treeRewardPotName },
          data: { balance: { increment: sweptPi } },
        });
        if (potUpdated.count !== 1) {
          throw new Error(
            `Tree reward pot "${options.treeRewardPotName}" not found while sweeping QUICK_PLANTING bounty remainder`,
          );
        }

        return sweptPi;
      },
      { isolationLevel: "Serializable" },
    ),
  );
}

/**
 * Daily sweep for expired bounty tranches and remainders:
 * - Pass 1 (`SURVIVAL_ESCROW`): sweeps newly final empty tranches and
 *   all-claimed tranche stroop dust into the Planter / Verifier Rewards Pot,
 *   holding while stage verification is pending and never stamping survival
 *   sweep timestamps on dust-only sweeps.
 * - Pass 2 (`QUICK_PLANTING`): sweeps empty or all-claimed remainder dust.
 * Strictly idempotent: repeat runs find no eligible rows.
 */
export async function sweepExpiredBountyTranches(
  prisma: PrismaClient,
  options: SweepEmptyBountyTranchesOptions,
): Promise<SweepEmptyBountyTranchesResult> {
  const clock = options.now ?? (() => new Date());
  const now = clock();
  const requestedBatch = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const batchSize =
    Number.isFinite(requestedBatch) && requestedBatch >= 1
      ? Math.floor(requestedBatch)
      : DEFAULT_BATCH_SIZE;

  let sweptPlantingCount = 0;
  let swept90Count = 0;
  let swept365Count = 0;
  let sweptQuickCount = 0;
  let totalSweptStroops = 0;

  let cursor: string | undefined;
  for (;;) {
    const candidates = await prisma.localBounty.findMany({
      where: {
        mode: "SURVIVAL_ESCROW",
        paymentId: { not: null },
        endDate: { lte: now },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: "asc" },
      take: batchSize,
      select: {
        id: true,
        totalBounty: true,
        bountyClaimed: true,
        endDate: true,
        survival90SweptAt: true,
        survival365SweptAt: true,
      },
    });

    if (candidates.length === 0) {
      break;
    }

    for (const candidate of candidates) {
      if (shouldSkipSurvivalCandidate(candidate, now)) {
        continue;
      }
      const outcome = await sweepSurvivalBounty(
        prisma,
        candidate.id,
        options,
        now,
      );
      if (!outcome) {
        continue;
      }
      sweptPlantingCount += outcome.sweptPlantingCount;
      swept90Count += outcome.swept90Count;
      swept365Count += outcome.swept365Count;
      totalSweptStroops += toStroopInteger(outcome.sweptPi);
    }

    cursor = candidates[candidates.length - 1]?.id;
    if (candidates.length < batchSize || !cursor) {
      break;
    }
  }

  cursor = undefined;
  for (;;) {
    const candidates: QuickCandidate[] = await prisma.localBounty.findMany({
      where: {
        mode: "QUICK_PLANTING",
        paymentId: { not: null },
        endDate: { lte: now },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: "asc" },
      take: batchSize,
      select: {
        id: true,
        totalBounty: true,
        bountyClaimed: true,
        endDate: true,
      },
    });

    if (candidates.length === 0) {
      break;
    }

    for (const candidate of candidates) {
      if (
        remainingStroops(candidate.totalBounty, candidate.bountyClaimed) <= 0
      ) {
        continue;
      }
      const sweptPi = await sweepQuickBounty(
        prisma,
        candidate.id,
        options,
        now,
      );
      if (sweptPi === null) {
        continue;
      }
      sweptQuickCount += 1;
      totalSweptStroops += toStroopInteger(sweptPi);
    }

    cursor = candidates[candidates.length - 1]?.id;
    if (candidates.length < batchSize || !cursor) {
      break;
    }
  }

  return {
    sweptPlantingCount,
    swept90Count,
    swept365Count,
    sweptQuickCount,
    totalSweptPi: floorToStroops(totalSweptStroops / STROOP_SCALE),
  };
}
