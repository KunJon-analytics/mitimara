import type {
  EpochAccountQueryRow,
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
  user: {
    findUnique(args: unknown): Promise<unknown>;
  };
  tree: {
    count(args?: unknown): Promise<number>;
  };
};

type RawEpochClaimRow = Omit<EpochPayoutClaimQueryRow, "epochNumber"> & {
  epoch: { epochNumber: number } | null;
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

export async function queryEpochRewardsSummaryData(
  db: EpochRewardsQueryDb,
  userId: string,
): Promise<EpochRewardsSummaryQueryData> {
  const [trancheRewards, rawEpochClaims, account, pendingTrees] =
    await Promise.all([
      safeFindMany<EpochTrancheRewardQueryRow>(() =>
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
      ),
      safeFindMany<RawEpochClaimRow>(() =>
        db.epochPayoutClaim.findMany({
          where: { userId },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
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

  const epochClaims: EpochPayoutClaimQueryRow[] = rawEpochClaims.map(
    (row) => ({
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
    }),
  );

  return {
    trancheRewards,
    epochClaims,
    account: account as EpochAccountQueryRow | null,
    pendingTrees,
  };
}
