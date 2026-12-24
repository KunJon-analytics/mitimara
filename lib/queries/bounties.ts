import type {
  BountyCardItem,
  BountyHuntDetail,
  LocalBountySummary,
} from "./types";

type BountyQueryDb = {
  localBounty: {
    findUnique(args: unknown): Promise<unknown>;
    findFirst(args: unknown): Promise<unknown>;
    findMany(args: unknown): Promise<unknown>;
  };
};

export const BOUNTY_CARD_SELECT = {
  id: true,
  title: true,
  centerLatitude: true,
  centerLongitude: true,
  radius: true,
  startDate: true,
  endDate: true,
  totalBounty: true,
} as const;

const LOCAL_BOUNTY_SUMMARY_SELECT = {
  centerLatitude: true,
  centerLongitude: true,
  totalBounty: true,
  radius: true,
  title: true,
  id: true,
  startDate: true,
  endDate: true,
  description: true,
  location: true,
} as const;

export async function queryBountyHuntById(
  db: BountyQueryDb,
  id: string,
): Promise<BountyHuntDetail | null> {
  return (await db.localBounty.findUnique({
    where: { id },
    select: {
      centerLatitude: true,
      id: true,
      centerLongitude: true,
      paymentId: true,
      description: true,
      location: true,
      radius: true,
      startDate: true,
      endDate: true,
      title: true,
      totalBounty: true,
      creator: {
        select: { username: true, id: true },
      },
      trees: { select: { isAuthentic: true } },
      _count: { select: { participantRewards: true } },
    },
  })) as BountyHuntDetail | null;
}

export async function queryActiveContest(
  db: BountyQueryDb,
  bountyId: string,
  now: Date = new Date(),
): Promise<LocalBountySummary | null> {
  return (await db.localBounty.findFirst({
    where: {
      id: bountyId,
      startDate: { lte: now },
      endDate: { gte: now },
      paymentId: { not: null },
    },
    select: LOCAL_BOUNTY_SUMMARY_SELECT,
  })) as LocalBountySummary | null;
}

export async function queryActiveBountyContests(
  db: BountyQueryDb,
  now: Date = new Date(),
): Promise<BountyCardItem[]> {
  return (await db.localBounty.findMany({
    where: {
      startDate: { lte: now },
      endDate: { gte: now },
      paymentId: { not: null },
    },
    orderBy: { endDate: "asc" },
    select: BOUNTY_CARD_SELECT,
  })) as BountyCardItem[];
}

export async function queryOpenBountyContests(
  db: BountyQueryDb,
  now: Date = new Date(),
): Promise<BountyCardItem[]> {
  return (await db.localBounty.findMany({
    where: {
      paymentId: { not: null },
      endDate: { gte: now },
    },
    orderBy: { endDate: "asc" },
    select: BOUNTY_CARD_SELECT,
  })) as BountyCardItem[];
}

export async function queryBountiesByCreator(
  db: BountyQueryDb,
  creatorId: string,
): Promise<BountyCardItem[]> {
  return (await db.localBounty.findMany({
    where: { creatorId },
    orderBy: { createdAt: "desc" },
    select: BOUNTY_CARD_SELECT,
  })) as BountyCardItem[];
}
