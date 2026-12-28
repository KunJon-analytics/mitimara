import type {
  EpochAccountQueryRow,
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
  user: {
    findUnique(args: unknown): Promise<unknown>;
  };
  tree: {
    count(args?: unknown): Promise<number>;
  };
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

function isMissingTableError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { readonly code?: unknown }).code === "P2021"
  );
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
    // RewardEpoch is added by the pending R2 migration. Before that migration
    // runs (for example during a pre-cutover static build), treat the missing
    // table as "no active Epoch yet" instead of failing prerendering.
    if (!isMissingTableError(error)) {
      console.error("GET_ACTIVE_REWARD_EPOCH", error);
    }
    return null;
  }
}

export async function queryEpochRewardsSummaryData(
  db: EpochRewardsQueryDb,
  userId: string,
): Promise<EpochRewardsSummaryQueryData> {
  const [trancheRewards, account, pendingTrees] = await Promise.all([
    db.bountyTrancheReward.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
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

  return {
    trancheRewards: trancheRewards as EpochTrancheRewardQueryRow[],
    account: account as EpochAccountQueryRow | null,
    pendingTrees,
  };
}
