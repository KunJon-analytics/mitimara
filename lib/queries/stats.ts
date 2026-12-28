import { isMissingTableError } from "./epochs";
import type { PublicPot, SiteStats } from "./types";

type StatsQueryDb = {
  user: {
    count(args?: unknown): Promise<unknown>;
  };
  tree: {
    count(args?: unknown): Promise<unknown>;
  };
  treeVerification: {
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

export async function querySiteStats(
  db: StatsQueryDb,
): Promise<SiteStats> {
  try {
    const [users, trees, treeVerifications, pots] = await Promise.all([
      db.user.count(),
      db.tree.count({ where: { archivedAt: null } }),
      db.treeVerification.count(),
      queryPublicOpenPots(db),
    ]);

    const publicPots = pots as PublicPot[];
    const totalBalance = publicPots.reduce(
      (sum, pot) => sum + pot.balance,
      0,
    );

    return {
      users: users as number,
      trees: trees as number,
      treeVerifications: treeVerifications as number,
      totalBalance,
      pots: publicPots,
    };
  } catch (error) {
    console.error("GET_SITE_STATS", error);
    return {
      users: 0,
      trees: 0,
      treeVerifications: 0,
      totalBalance: 0,
      pots: [],
    };
  }
}
