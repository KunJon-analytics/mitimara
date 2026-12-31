import { isMissingTableError } from "./epochs";
import { buildPublicListingOrFilter } from "./trees/shared";
import type { PublicPot, SiteStats } from "./types";

type StatsQueryDb = {
  user: {
    count(args?: unknown): Promise<unknown>;
  };
  tree: {
    count(args?: unknown): Promise<unknown>;
    groupBy?(args: unknown): Promise<unknown>;
  };
  treeVerification: {
    count(args?: unknown): Promise<unknown>;
  };
  milestoneVerification?: {
    count(args?: unknown): Promise<unknown>;
  };
  treeMilestone?: {
    count(args?: unknown): Promise<unknown>;
  };
  pot: {
    findMany(args: unknown): Promise<unknown>;
  };
  epochPayoutClaim?: {
    aggregate(args: unknown): Promise<unknown>;
  };
};

type ReservedEpochClaimsQueryDb = {
  epochPayoutClaim?: {
    aggregate(args: unknown): Promise<unknown>;
  };
};

export const PUBLIC_OPEN_POT_WHERE = {
  isPublic: true,
  isOpen: true,
} as const;

export const PUBLIC_POT_SELECT = {
  balance: true,
  name: true,
  revenueFraction: true,
} as const;

const ZERO_SITE_STATS: SiteStats = {
  treesSubmitted: 0,
  treesPublicListed: 0,
  treesConfirmedPlanting: 0,
  treesSurvived90d: 0,
  treesSurvived365d: 0,
  totalVerifications: 0,
  registeredUsers: 0,
  openPoolBalancePi: 0,
  reservedClaimsPi: 0,
  activeCountries: 0,
  pots: [],
};

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export async function queryPublicOpenPots(
  db: StatsQueryDb,
): Promise<PublicPot[]> {
  return (await db.pot.findMany({
    where: PUBLIC_OPEN_POT_WHERE,
    select: PUBLIC_POT_SELECT,
  })) as PublicPot[];
}

export async function queryReservedEpochClaimsPi(
  db: ReservedEpochClaimsQueryDb,
  now: Date = new Date(),
): Promise<number> {
  if (
    !db.epochPayoutClaim ||
    typeof db.epochPayoutClaim.aggregate !== "function"
  ) {
    return 0;
  }
  try {
    const result = (await db.epochPayoutClaim.aggregate({
      where: { status: "CLAIMABLE", expiresAt: { gt: now } },
      _sum: { amountPi: true },
    })) as { _sum?: { amountPi?: number | null } } | null;
    const total = result?._sum?.amountPi;
    return typeof total === "number" && Number.isFinite(total) ? total : 0;
  } catch (error) {
    if (isMissingTableError(error)) {
      return 0;
    }
    throw error;
  }
}

async function countMilestoneVerifications(
  db: StatsQueryDb,
): Promise<number> {
  if (
    !db.milestoneVerification ||
    typeof db.milestoneVerification.count !== "function"
  ) {
    return 0;
  }
  return toCount(await db.milestoneVerification.count());
}

async function countTreeSurvivors(
  db: StatsQueryDb,
  stage: "SURVIVAL_90D" | "SURVIVAL_365D",
): Promise<number> {
  if (!db.treeMilestone || typeof db.treeMilestone.count !== "function") {
    return 0;
  }
  return toCount(
    await db.treeMilestone.count({
      where: {
        stage,
        status: "VERIFIED_AUTHENTIC",
        tree: { archivedAt: null },
      },
    }),
  );
}

async function countActiveCountries(db: StatsQueryDb): Promise<number> {
  if (typeof db.tree.groupBy !== "function") {
    return 0;
  }
  const groups = await db.tree.groupBy({
    by: ["countryCode"],
    where: { archivedAt: null, countryCode: { not: null } },
  });
  return Array.isArray(groups) ? groups.length : 0;
}

export async function querySiteStats(
  db: StatsQueryDb,
): Promise<SiteStats> {
  try {
    const [
      registeredUsers,
      treesSubmitted,
      treesPublicListed,
      treesConfirmedPlanting,
      treesSurvived90d,
      treesSurvived365d,
      legacyVerifications,
      milestoneVerifications,
      publicPots,
      reservedClaimsPi,
      activeCountries,
    ] = await Promise.all([
      db.user.count(),
      db.tree.count({ where: { archivedAt: null } }),
      db.tree.count({
        where: { archivedAt: null, OR: buildPublicListingOrFilter() },
      }),
      db.tree.count({
        where: {
          archivedAt: null,
          isAuthentic: true,
          status: { in: ["ESTABLISHED", "MATURED"] },
        },
      }),
      countTreeSurvivors(db, "SURVIVAL_90D"),
      countTreeSurvivors(db, "SURVIVAL_365D"),
      db.treeVerification.count(),
      countMilestoneVerifications(db),
      queryPublicOpenPots(db),
      queryReservedEpochClaimsPi(db),
      countActiveCountries(db),
    ]);

    const pots = Array.isArray(publicPots) ? (publicPots as PublicPot[]) : [];
    const openPoolBalancePi = pots.reduce(
      (sum, pot) => sum + (Number.isFinite(pot.balance) ? pot.balance : 0),
      0,
    );

    return {
      treesSubmitted: toCount(treesSubmitted),
      treesPublicListed: toCount(treesPublicListed),
      treesConfirmedPlanting: toCount(treesConfirmedPlanting),
      treesSurvived90d: toCount(treesSurvived90d),
      treesSurvived365d: toCount(treesSurvived365d),
      totalVerifications:
        toCount(legacyVerifications) + toCount(milestoneVerifications),
      registeredUsers: toCount(registeredUsers),
      openPoolBalancePi,
      reservedClaimsPi: toCount(reservedClaimsPi),
      activeCountries: toCount(activeCountries),
      pots,
    };
  } catch (error) {
    console.error("GET_SITE_STATS", error);
    return { ...ZERO_SITE_STATS, pots: [] };
  }
}
