import type { Prisma } from "@/generated/prisma/client";
import { parseOnboardingState } from "@/lib/onboarding/state";
import { summarizeUserRewards } from "./rules";
import type {
  ReferralLeaderboardEntry,
  ReferrerSummary,
  UserExchangeHistoryItem,
  UserProfile,
  UserRewardsSummary,
} from "./types";

type ProfileQueryDb = {
  user: {
    findUnique(args: unknown): Promise<unknown>;
    findFirst(args: unknown): Promise<unknown>;
    findMany(args: unknown): Promise<unknown>;
    groupBy(args: unknown): Promise<unknown>;
    count?(args: unknown): Promise<unknown>;
  };
  tree: {
    findFirst(args: unknown): Promise<unknown>;
  };
  treeVerification: {
    findFirst(args: unknown): Promise<unknown>;
  };
  notification?: unknown;
  epochPayoutClaim?: unknown;
  bountyTrancheReward?: unknown;
  participantReward?: unknown;
  treeAdoption?: { count(args: unknown): Promise<number> };
  hexAdoption?: { count(args: unknown): Promise<number> };
  grove?: { count(args: unknown): Promise<number> };
};

export type UserProfileWithActivity = UserProfile & {
  activeTreeAdoptionsCount: number;
  activeHexAdoptionsCount: number;
  sponsoredGrovesCount: number;
};

type RewardsUserRecord = {
  points: number;
  createdAt: Date;
  pointsExchanges: UserExchangeHistoryItem[];
};

export const MAX_PROFILE_TREE_RECOMMENDATIONS = 50;

type ProfileUserRecord = Omit<
  UserProfile,
  | "verifiedReferrals"
  | "onboardingState"
  | "starterChecklistDismissedAt"
  | "unreadNotificationCount"
  | "milestoneVerificationsCount"
  | "createdBountiesCount"
  | "claimedPayoutsCount"
  | "_count"
> & {
  username?: string | null;
  onboardingState?: unknown;
  starterChecklistDismissedAt?: Date | string | null;
  _count?: {
    plantedTrees?: number | null;
    treeVerifications?: number | null;
    milestoneVerifications?: number | null;
    createdBounties?: number | null;
  } | null;
};

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

async function countOptional(
  delegate: unknown,
  args: unknown,
): Promise<number> {
  if (!delegate || typeof delegate !== "object") {
    return 0;
  }
  const candidate = delegate as {
    count?: (countArgs: unknown) => Promise<unknown>;
  };
  if (typeof candidate.count !== "function") {
    return 0;
  }
  return toCount(await candidate.count(args));
}

type ReferralGroupRow = {
  referrer: string | null;
  _count: { _all: number };
};

export async function queryUserProfile(
  db: ProfileQueryDb,
  userId: string,
): Promise<UserProfileWithActivity | null> {
  const user = (await db.user.findUnique({
    where: { id: userId },
    select: {
      _count: {
        select: {
          plantedTrees: true,
          treeVerifications: true,
          milestoneVerifications: true,
          createdBounties: true,
        },
      },
      username: true,
      noOfReferrals: true,
      points: true,
      policingPoints: true,
      trustScore: true,
      trustTier: true,
      accurateVerifications: true,
      totalVerifications: true,
      stewardSuspendedUntil: true,
      supporterUntil: true,
      freeAiRecsRemaining: true,
      piNotificationsEnabled: true,
      onboardingState: true,
      starterChecklistDismissedAt: true,
      bountyRewards: {
        where: { isClaimed: false },
        select: {
          id: true,
          treesPlanted: true,
          treesVerified: true,
          localBounty: { select: { title: true, endDate: true, mode: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      },
      treeRecommendations: {
        select: {
          commonName: true,
          status: true,
          id: true,
          scientificName: true,
          recommendedAt: true,
          latitude: true,
          longitude: true,
          description: true,
          error: true,
          debitKind: true,
          pointsDebited: true,
        },
        orderBy: { updatedAt: "desc" },
        take: MAX_PROFILE_TREE_RECOMMENDATIONS,
      },
    } satisfies Prisma.UserSelect,
  })) as ProfileUserRecord | null;

  if (!user) {
    return null;
  }

  const {
    username,
    onboardingState: rawOnboardingState,
    starterChecklistDismissedAt: rawStarterChecklistDismissedAt,
    _count: rawCount,
    ...profile
  } = user;

  const verifiedReferralsPromise =
    username && typeof db.user.count === "function"
      ? db.user.count({
          where: { referrer: username, referralActivatedAt: { not: null } },
        })
      : Promise.resolve(0);

  const [
    verifiedReferralCount,
    unreadNotificationCount,
    claimedEpochPayouts,
    claimedBountyTrancheRewards,
    claimedLegacyRewards,
    activeTreeAdoptionsCount,
    activeHexAdoptionsCount,
    sponsoredGrovesCount,
  ] = await Promise.all([
    verifiedReferralsPromise,
    countOptional(db.notification, {
      where: { userId, readAt: null },
    }),
    countOptional(db.epochPayoutClaim, {
      where: { userId, status: "CLAIMED" },
    }),
    countOptional(db.bountyTrancheReward, {
      where: { userId, isClaimed: true },
    }),
    countOptional(db.participantReward, {
      where: { userId, isClaimed: true },
    }),
    countOptional(db.treeAdoption, {
      where: { adopterUserId: userId, status: "ACTIVE" },
    }),
    countOptional(db.hexAdoption, {
      where: { adopterUserId: userId, status: "ACTIVE" },
    }),
    countOptional(db.grove, {
      where: { sponsorUserId: userId },
    }),
  ]);

  const verifiedReferrals = toCount(verifiedReferralCount);
  const dismissedAt =
    rawStarterChecklistDismissedAt instanceof Date
      ? rawStarterChecklistDismissedAt.toISOString()
      : typeof rawStarterChecklistDismissedAt === "string"
        ? rawStarterChecklistDismissedAt
        : null;

  const normalizedCount = rawCount ?? {};

  return {
    ...profile,
    _count: {
      plantedTrees: toCount(normalizedCount.plantedTrees),
      treeVerifications: toCount(normalizedCount.treeVerifications),
    },
    onboardingState: parseOnboardingState(rawOnboardingState),
    starterChecklistDismissedAt: dismissedAt,
    unreadNotificationCount,
    milestoneVerificationsCount: toCount(
      normalizedCount.milestoneVerifications,
    ),
    createdBountiesCount: toCount(normalizedCount.createdBounties),
    claimedPayoutsCount:
      claimedEpochPayouts +
      claimedBountyTrancheRewards +
      claimedLegacyRewards,
    verifiedReferrals,
    activeTreeAdoptionsCount,
    activeHexAdoptionsCount,
    sponsoredGrovesCount,
  };
}

export async function queryUserRewardsSummary(
  db: ProfileQueryDb,
  userId: string,
): Promise<UserRewardsSummary | null> {
  const user = (await db.user.findFirst({
    where: { id: userId },
    select: {
      points: true,
      pointsExchanges: {
        select: { status: true, updatedAt: true, id: true, amount: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      },
      createdAt: true,
    },
  })) as RewardsUserRecord | null;

  if (!user) {
    return null;
  }

  const lastExchange =
    user.pointsExchanges.length > 0
      ? user.pointsExchanges[0].updatedAt
      : user.createdAt;

  const [eligibleTree, eligibleVerification] = await Promise.all([
    db.tree.findFirst({
      where: {
        planterId: userId,
        isAuthentic: true,
        updatedAt: { gt: lastExchange },
      },
      select: { id: true },
    }),
    db.treeVerification.findFirst({
      where: {
        verifierId: userId,
        tree: { isAuthentic: true },
        updatedAt: { gt: lastExchange },
      },
      select: { id: true },
    }),
  ]);

  return summarizeUserRewards({
    points: user.points,
    createdAt: user.createdAt,
    exchangeHistory: user.pointsExchanges,
    hasEligibleActivity:
      eligibleTree !== null || eligibleVerification !== null,
  });
}

export async function queryReferrer(
  db: ProfileQueryDb,
  username: string,
): Promise<ReferrerSummary | null> {
  return (await db.user.findFirst({
    where: { username },
    select: { username: true },
  })) as ReferrerSummary | null;
}

export async function queryReferralLeaderboard(
  db: ProfileQueryDb,
  limit = 10,
): Promise<ReferralLeaderboardEntry[]> {
  const rows = (await db.user.groupBy({
    by: ["referrer"],
    where: {
      referrer: { not: null, notIn: [""] },
      referralActivatedAt: { not: null },
    },
    _count: { _all: true },
    orderBy: { _count: { referrer: "desc" } },
    take: limit,
  })) as ReferralGroupRow[];

  return rows
    .filter(
      (row): row is ReferralGroupRow & { referrer: string } =>
        typeof row.referrer === "string" && row.referrer.length > 0,
    )
    .map((row) => ({
      username: row.referrer,
      noOfReferrals: row._count._all,
    }));
}
