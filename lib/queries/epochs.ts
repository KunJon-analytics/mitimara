import type * as $Enums from "@/generated/prisma/enums";
import { getTrancheUnlockDate } from "@/lib/local-bounty/utils";
import { buildPendingBountyStageTreesWhere } from "@/lib/payments/rules";

import { formatPiExplorerTxLink } from "./rewards";
import type {
  EpochAccountQueryRow,
  EpochAdoptionRewardQueryRow,
  EpochPayoutClaimQueryRow,
  EpochRewardsSummaryQueryData,
  EpochTrancheRewardQueryRow,
  PublicActiveRewardEpoch,
} from "./types";

type EpochQueryDb = {
  rewardEpoch: {
    findFirst(args: unknown): Promise<unknown>;
  };
};

type EpochRewardsQueryDb = {
  bountyTrancheReward: {
    findMany(args: unknown): Promise<unknown>;
  };
  epochPayoutClaim: {
    findMany(args: unknown): Promise<unknown>;
  };
  payment?: {
    findMany(args: unknown): Promise<unknown>;
  };
  user: {
    findUnique(args: unknown): Promise<unknown>;
  };
  tree: {
    count(args?: unknown): Promise<number>;
    groupBy?(args: unknown): Promise<unknown>;
  };
  adoptionSurvivalReward?: {
    findMany(args: unknown): Promise<unknown>;
  };
};

type RawAdoptionRewardRow = {
  id: string;
  adoptionId: string;
  treeId: string;
  stage: string;
  amountPi: number;
  status: "LOCKED" | "CLAIMABLE" | "CLAIMED" | "SWEPT_TO_POTS";
  unlockedAt: Date | null;
  claimedAt: Date | null;
  sweptAt: Date | null;
  tree: { code: string; speciesName: string | null } | null;
};

type RawEpochClaimRow = Omit<EpochPayoutClaimQueryRow, "epochNumber"> & {
  epoch: { epochNumber: number } | null;
};

type RawClaimPaymentRow = {
  purposeId: string;
  status: $Enums.PiTransactionStatus;
  txId: string | null;
};

const PAYMENT_STATUS_RANK: Record<$Enums.PiTransactionStatus, number> = {
  COMPLETED: 3,
  INITIALIZED: 2,
  CANCELLED: 1,
};

export const ACTIVE_PUBLIC_EPOCH_SELECT = {
  id: true,
  epochNumber: true,
  startsAt: true,
  endsAt: true,
  workBudgetPi: true,
  policingBudgetPi: true,
  referralBudgetPi: true,
} as const;

export function isMissingTableError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === "P2021"
  );
}

async function safeFindMany<T>(
  query: () => Promise<unknown>,
): Promise<T[]> {
  try {
    return (await query()) as T[];
  } catch (error) {
    // R2 tables (EpochPayoutClaim, BountyTrancheReward, RewardEpoch) are added
    // by the pending migration. Treat a missing table as an empty pre-Genesis
    // result so routes and prerendering stay graceful before cutover.
    if (isMissingTableError(error)) {
      return [];
    }
    throw error;
  }
}

export async function queryActivePublicRewardEpoch(
  db: EpochQueryDb,
): Promise<PublicActiveRewardEpoch | null> {
  try {
    const epoch = (await db.rewardEpoch.findFirst({
      where: { status: "OPEN" },
      orderBy: { epochNumber: "desc" },
      select: ACTIVE_PUBLIC_EPOCH_SELECT,
    })) as PublicActiveRewardEpoch | null;
    return epoch ?? null;
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error("GET_ACTIVE_REWARD_EPOCH", error);
    }
    return null;
  }
}

function isTrancheSwept(row: EpochTrancheRewardQueryRow): boolean {
  if (row.stage === "SURVIVAL_90D") {
    return Boolean(row.localBounty.survival90SweptAt);
  }
  if (row.stage === "SURVIVAL_365D") {
    return Boolean(row.localBounty.survival365SweptAt);
  }
  return false;
}

function needsPendingStageTrees(
  row: EpochTrancheRewardQueryRow,
  now: Date,
): boolean {
  if (row.isClaimed || isTrancheSwept(row)) {
    return false;
  }
  const unlockAt = getTrancheUnlockDate(row.localBounty.endDate, row.stage);
  return now.getTime() >= unlockAt.getTime();
}

export async function queryEpochRewardsSummaryData(
  db: EpochRewardsQueryDb,
  userId: string,
  explorerBaseUrl = "",
  now: Date = new Date(),
): Promise<EpochRewardsSummaryQueryData> {
  const [
    trancheRewards,
    rawAdoptionRewards,
    rawEpochClaims,
    account,
    pendingTrees,
  ] = await Promise.all([
      safeFindMany<EpochTrancheRewardQueryRow>(() =>
        db.bountyTrancheReward.findMany({
          where: { userId },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 200,
          select: {
            id: true,
            localBountyId: true,
            userId: true,
            stage: true,
            treesPlanted: true,
            treesVerified: true,
            isClaimed: true,
            claimedAmount: true,
            createdAt: true,
            localBounty: {
              select: {
                id: true,
                title: true,
                endDate: true,
                totalBounty: true,
                bountyClaimed: true,
                mode: true,
                paymentId: true,
                survival90SweptAt: true,
                survival365SweptAt: true,
                taxRateApplied: true,
                trancheRewards: {
                  select: {
                    userId: true,
                    stage: true,
                    treesPlanted: true,
                    treesVerified: true,
                    isClaimed: true,
                    claimedAmount: true,
                  },
                },
              },
            },
          },
        }),
      ),
      safeFindMany<RawAdoptionRewardRow>(() =>
        db.adoptionSurvivalReward
          ? db.adoptionSurvivalReward.findMany({
              where: { planterUserId: userId },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take: 200,
              select: {
                id: true,
                adoptionId: true,
                treeId: true,
                stage: true,
                amountPi: true,
                status: true,
                unlockedAt: true,
                claimedAt: true,
                sweptAt: true,
                tree: { select: { code: true, speciesName: true } },
              },
            })
          : Promise.resolve([]),
      ),
      safeFindMany<RawEpochClaimRow>(() =>
        db.epochPayoutClaim.findMany({
          where: { userId },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 200,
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
            epoch: { select: { epochNumber: true } },
          },
        }),
      ),
      db.user.findUnique({
        where: { id: userId },
        select: {
          trustScore: true,
          trustTier: true,
          points: true,
          supporterUntil: true,
          freeAiRecsRemaining: true,
          lastOperationalRefillAt: true,
        },
      }),
      db.tree.count({
        where: {
          planterId: userId,
          archivedAt: null,
          status: { in: ["PLANTED", "LISTED", "VERIFYING"] },
        },
      }),
    ]);

  const bestPaymentByClaimId = new Map<string, RawClaimPaymentRow>();
  if (rawEpochClaims.length > 0 && db.payment) {
    const claimIds = rawEpochClaims.map((row) => row.id);
    const payments = await safeFindMany<RawClaimPaymentRow>(() =>
      db.payment!.findMany({
        where: {
          purposeId: { in: claimIds },
          type: "EPOCH_PAYOUT",
        },
        orderBy: [{ createdAt: "desc" }],
        select: { purposeId: true, status: true, txId: true },
      }),
    );
    for (const payment of payments) {
      const current = bestPaymentByClaimId.get(payment.purposeId);
      if (
        !current ||
        PAYMENT_STATUS_RANK[payment.status] >
          PAYMENT_STATUS_RANK[current.status]
      ) {
        bestPaymentByClaimId.set(payment.purposeId, payment);
      }
    }
  }

  const epochClaims: EpochPayoutClaimQueryRow[] = rawEpochClaims.map(
    (row) => {
      const base: EpochPayoutClaimQueryRow = {
        id: row.id,
        epochId: row.epochId,
        epochNumber: row.epoch?.epochNumber ?? 0,
        pool: row.pool,
        shares: row.shares,
        amountPi: row.amountPi,
        status: row.status,
        expiresAt: row.expiresAt,
        claimedAt: row.claimedAt,
        createdAt: row.createdAt,
      };
      if (!db.payment) {
        return base;
      }
      const payment = bestPaymentByClaimId.get(row.id);
      return {
        ...base,
        paymentStatus: payment?.status ?? null,
        piTransactionLink:
          payment?.status === "COMPLETED"
            ? formatPiExplorerTxLink(explorerBaseUrl, payment.txId)
            : null,
      };
    },
  );

  const pendingPairs = new Map<
    string,
    { localBountyId: string; stage: EpochTrancheRewardQueryRow["stage"] }
  >();
  for (const row of trancheRewards) {
    if (!needsPendingStageTrees(row, now)) {
      continue;
    }
    const key = `${row.localBountyId}:${row.stage}`;
    if (!pendingPairs.has(key)) {
      pendingPairs.set(key, {
        localBountyId: row.localBountyId,
        stage: row.stage,
      });
    }
  }

  const pendingStageTreesByKey = new Map<string, number>();
  if (pendingPairs.size > 0) {
    if (typeof db.tree?.groupBy === "function") {
      const idsByStage = new Map<
        EpochTrancheRewardQueryRow["stage"],
        Set<string>
      >();
      for (const pair of pendingPairs.values()) {
        let ids = idsByStage.get(pair.stage);
        if (!ids) {
          ids = new Set<string>();
          idsByStage.set(pair.stage, ids);
        }
        ids.add(pair.localBountyId);
      }

      const groupedByStage = await Promise.all(
        [...idsByStage.entries()].map(async ([stage, ids]) => {
          const localBountyIds = [...ids];
          const stageWhere = {
            ...buildPendingBountyStageTreesWhere(
              localBountyIds[0],
              stage,
              now,
            ),
          } as Record<string, unknown>;
          delete stageWhere.localBountyId;
          const rows = (await db.tree.groupBy!({
            by: ["localBountyId"],
            where: { ...stageWhere, localBountyId: { in: localBountyIds } },
            _count: { _all: true },
          })) as {
            localBountyId?: string | null;
            _count?: { _all?: number } | number;
          }[];
          return { stage, localBountyIds, rows };
        }),
      );

      for (const { stage, localBountyIds, rows } of groupedByStage) {
        const countsByBounty = new Map<string, number>();
        for (const row of rows) {
          if (typeof row.localBountyId !== "string") {
            continue;
          }
          const count =
            typeof row._count === "number"
              ? row._count
              : (row._count?._all ?? 0);
          countsByBounty.set(row.localBountyId, count);
        }
        for (const localBountyId of localBountyIds) {
          pendingStageTreesByKey.set(
            `${localBountyId}:${stage}`,
            countsByBounty.get(localBountyId) ?? 0,
          );
        }
      }
    } else if (typeof db.tree?.count === "function") {
      const entries = [...pendingPairs.entries()];
      const counts = await Promise.all(
        entries.map(async ([key, pair]) => {
          const count = await db.tree.count({
            where: buildPendingBountyStageTreesWhere(
              pair.localBountyId,
              pair.stage,
              now,
            ),
          });
          return [key, count] as const;
        }),
      );
      for (const [key, count] of counts) {
        pendingStageTreesByKey.set(key, count);
      }
    }
  }

  const adoptionRewards: EpochAdoptionRewardQueryRow[] = [];
  for (const row of rawAdoptionRewards) {
    if (row.stage !== "SURVIVAL_90D" && row.stage !== "SURVIVAL_365D") {
      continue;
    }
    adoptionRewards.push({
      id: row.id,
      adoptionId: row.adoptionId,
      treeId: row.treeId,
      treeName:
        row.tree?.speciesName?.trim() || row.tree?.code || row.treeId,
      stage: row.stage,
      amountPi: row.amountPi,
      status: row.status,
      unlockedAt: row.unlockedAt,
      claimedAt: row.claimedAt,
      sweptAt: row.sweptAt,
    });
  }

  const enrichedTrancheRewards = trancheRewards.map((row) => {
    const key = `${row.localBountyId}:${row.stage}`;
    return {
      ...row,
      pendingStageTrees: needsPendingStageTrees(row, now)
        ? (pendingStageTreesByKey.get(key) ?? 0)
        : 0,
    };
  });

  return {
    trancheRewards: enrichedTrancheRewards,
    epochClaims,
    adoptionRewards,
    account: account as EpochAccountQueryRow | null,
    pendingTrees,
  };
}
