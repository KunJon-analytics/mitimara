import type { Prisma } from "@/generated/prisma/client";
import {
  isPointWithinBountyBoundary,
  type BountyBoundaryGeoJson,
} from "@/lib/geo/boundary";
import { indexTreeLocation } from "@/lib/geo/h3";
import {
  getTrancheUnlockDate,
  type SurvivalTrancheStage,
} from "@/lib/local-bounty/utils";
import { buildPendingBountyStageTreesWhere } from "@/lib/payments/rules/bounty-finality";
import { isValidCoordinate } from "./rules";
import type {
  BountyCardItem,
  BountyHuntDetail,
  BountyHuntTrancheReward,
  EligibleBountyOption,
  LocalBountySummary,
} from "./types";

type RawBountyHuntTrancheReward = {
  userId: string;
  stage: BountyHuntTrancheReward["stage"];
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
};

type RawBountyHuntRow = Omit<BountyHuntDetail, "trancheRewards"> & {
  participantRewards?: { userId: string }[];
  trancheRewards?: RawBountyHuntTrancheReward[];
  h3Coverage?: string[];
};

type BountyQueryDb = {
  localBounty: {
    findUnique(args: unknown): Promise<unknown>;
    findFirst(args: unknown): Promise<unknown>;
    findMany(args: unknown): Promise<unknown>;
  };
  payment?: {
    findFirst(args: unknown): Promise<unknown>;
  };
  tree?: {
    count(args: unknown): Promise<number>;
  };
};

export const BOUNTY_CARD_SELECT = {
  id: true,
  title: true,
  centerLatitude: true,
  centerLongitude: true,
  radius: true,
  location: true,
  startDate: true,
  endDate: true,
  totalBounty: true,
  paymentId: true,
  mode: true,
  boundaryGeoJson: true,
} as const satisfies Prisma.LocalBountySelect;

export const LOCAL_BOUNTY_SUMMARY_SELECT = {
  creatorId: true,
  centerLatitude: true,
  centerLongitude: true,
  totalBounty: true,
  bountyClaimed: true,
  taxRateApplied: true,
  radius: true,
  title: true,
  id: true,
  startDate: true,
  endDate: true,
  description: true,
  location: true,
  mode: true,
  boundaryGeoJson: true,
  h3Resolution: true,
  grove: {
    select: { id: true, name: true, slug: true, isPublic: true },
  },
} as const satisfies Prisma.LocalBountySelect;

const TRANCHE_STAGES: readonly SurvivalTrancheStage[] = [
  "PLANTING",
  "SURVIVAL_90D",
  "SURVIVAL_365D",
];

export async function queryBountyHuntById(
  db: BountyQueryDb,
  id: string,
  now: Date = new Date(),
): Promise<BountyHuntDetail | null> {
  const pendingDepositPromise = db.payment
    ? db.payment.findFirst({
        where: {
          type: "LOCAL_BOUNTY",
          purposeId: id,
          status: { not: "CANCELLED" },
        },
        select: { paymentId: true },
      })
    : Promise.resolve(null);
  const [row, pendingDeposit] = await Promise.all([
    db.localBounty.findUnique({
      where: { id },
      select: {
        centerLatitude: true,
        id: true,
        centerLongitude: true,
        paymentId: true,
        description: true,
        location: true,
        radius: true,
        boundaryGeoJson: true,
        h3Coverage: true,
        h3Resolution: true,
        startDate: true,
        endDate: true,
        title: true,
        totalBounty: true,
        mode: true,
        bountyClaimed: true,
        grove: {
          select: { id: true, name: true, slug: true, isPublic: true },
        },
        survival90SweptAt: true,
        survival365SweptAt: true,
        taxRateApplied: true,
        sweepEmptyTranchesToGlobal: true,
        rolloverCycle: true,
        rolledFromBountyId: true,
        rolledFromStage: true,
        creator: {
          select: { username: true, id: true },
        },
        trees: {
          where: { archivedAt: null },
          select: { isAuthentic: true, status: true },
        },
        participantRewards: { select: { userId: true } },
        trancheRewards: {
          select: {
            userId: true,
            stage: true,
            treesPlanted: true,
            treesVerified: true,
            isClaimed: true,
          },
        },
        _count: { select: { participantRewards: true } },
      } satisfies Prisma.LocalBountySelect,
    }) as Promise<RawBountyHuntRow | null>,
    pendingDepositPromise,
  ]);

  if (!row) {
    return null;
  }

  const rawTrancheRewards = Array.isArray(row.trancheRewards)
    ? row.trancheRewards
    : [];
  const participantRewards = Array.isArray(row.participantRewards)
    ? row.participantRewards
    : [];
  const participantSource =
    row.mode === "SURVIVAL_ESCROW"
      ? rawTrancheRewards
      : participantRewards;
  const distinctParticipants = new Set(
    participantSource.map((participant) => participant.userId),
  ).size;
  const participantCount =
    participantSource.length > 0
      ? distinctParticipants
      : (row._count?.participantRewards ?? 0);

  const sanitized = { ...row };
  const h3CoverageCount = Array.isArray(row.h3Coverage)
    ? row.h3Coverage.length
    : 0;
  delete sanitized.participantRewards;
  delete sanitized.trancheRewards;
  delete sanitized.h3Coverage;

  let pendingStageTrees:
    | Partial<Record<SurvivalTrancheStage, number>>
    | undefined;
  if (
    row.paymentId != null &&
    row.mode === "SURVIVAL_ESCROW" &&
    row.endDate != null &&
    db.tree?.count
  ) {
    const endDate = new Date(row.endDate);
    if (Number.isFinite(endDate.getTime())) {
      const unlockedStages = TRANCHE_STAGES.filter((stage) => {
        if (stage === "SURVIVAL_90D" && row.survival90SweptAt != null) {
          return false;
        }
        if (stage === "SURVIVAL_365D" && row.survival365SweptAt != null) {
          return false;
        }
        return now.getTime() >= getTrancheUnlockDate(endDate, stage).getTime();
      });
      const entries = await Promise.all(
        unlockedStages.map(
          async (stage) =>
            [
              stage,
              await db.tree!.count({
                where: buildPendingBountyStageTreesWhere(id, stage, now),
              }),
            ] as const,
        ),
      );
      pendingStageTrees = Object.fromEntries(entries) as Partial<
        Record<SurvivalTrancheStage, number>
      >;
    }
  }

  return {
    ...sanitized,
    h3CoverageCount,
    ...(pendingStageTrees ? { pendingStageTrees } : {}),
    hasPendingDeposit: Boolean(pendingDeposit),
    participantCount,
    trancheRewards: rawTrancheRewards.map((reward) => ({
      stage: reward.stage,
      treesPlanted: reward.treesPlanted,
      treesVerified: reward.treesVerified,
      isClaimed: reward.isClaimed,
    })),
  };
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
    take: 100,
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
    take: 100,
  })) as BountyCardItem[];
}

export async function queryBountiesByCreator(
  db: BountyQueryDb,
  creatorId: string,
): Promise<BountyCardItem[]> {
  return (await db.localBounty.findMany({
    where: { creatorId, paymentId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: BOUNTY_CARD_SELECT,
    take: 100,
  })) as BountyCardItem[];
}

export async function queryDraftBountiesByCreator(
  db: BountyQueryDb,
  creatorId: string,
): Promise<BountyCardItem[]> {
  return (await db.localBounty.findMany({
    where: { creatorId, paymentId: null },
    orderBy: { createdAt: "desc" },
    select: BOUNTY_CARD_SELECT,
    take: 100,
  })) as BountyCardItem[];
}

type EligibleBountyQueryRow = {
  id: string;
  title: string;
  mode: "QUICK_PLANTING" | "SURVIVAL_ESCROW";
  totalBounty: number;
  bountyClaimed: number;
  startDate?: Date;
  endDate: Date;
  paymentId?: string | null;
  creatorId?: string;
  location: string | null;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
};

export async function queryEligibleBountiesAtLocation(
  db: BountyQueryDb,
  userId: string,
  lat: number,
  lng: number,
  now: Date = new Date(),
): Promise<EligibleBountyOption[]> {
  if (!isValidCoordinate(lat, lng)) {
    return [];
  }

  const { h3Res6, h3Res7, h3Res8 } = indexTreeLocation(lat, lng);

  const candidates = (await db.localBounty.findMany({
    where: {
      paymentId: { not: null },
      startDate: { lte: now },
      endDate: { gte: now },
      creatorId: { not: userId },
      OR: [
        { h3Resolution: 8, h3Coverage: { has: h3Res8 } },
        { h3Resolution: 7, h3Coverage: { has: h3Res7 } },
        { h3Resolution: 6, h3Coverage: { has: h3Res6 } },
        { h3Resolution: null },
      ],
    },
    select: {
      id: true,
      title: true,
      mode: true,
      totalBounty: true,
      bountyClaimed: true,
      startDate: true,
      endDate: true,
      paymentId: true,
      creatorId: true,
      location: true,
      centerLatitude: true,
      centerLongitude: true,
      radius: true,
      boundaryGeoJson: true,
    },
  })) as EligibleBountyQueryRow[];

  return candidates
    .filter((bounty) => {
      if (bounty.paymentId === null) return false;
      if (bounty.creatorId === userId) return false;
      if (
        bounty.startDate instanceof Date &&
        bounty.startDate.getTime() > now.getTime()
      ) {
        return false;
      }
      if (bounty.endDate.getTime() < now.getTime()) return false;
      const remainingPoolPi = Math.max(
        0,
        bounty.totalBounty - bounty.bountyClaimed,
      );
      if (remainingPoolPi <= 0) return false;
      const boundary = isPointWithinBountyBoundary({
        lat,
        lng,
        centerLatitude: bounty.centerLatitude,
        centerLongitude: bounty.centerLongitude,
        radius: bounty.radius,
        boundaryGeoJson: bounty.boundaryGeoJson,
      });
      return boundary.withinBoundary;
    })
    .map((bounty) => ({
      id: bounty.id,
      title: bounty.title,
      mode: bounty.mode,
      totalBounty: bounty.totalBounty,
      bountyClaimed: bounty.bountyClaimed,
      remainingPoolPi: Math.max(0, bounty.totalBounty - bounty.bountyClaimed),
      endDate: bounty.endDate,
      location: bounty.location ?? null,
      hasPolygonBoundary:
        bounty.boundaryGeoJson !== null &&
        bounty.boundaryGeoJson !== undefined,
    }))
    .sort(
      (a, b) =>
        b.remainingPoolPi - a.remainingPoolPi ||
        a.endDate.getTime() - b.endDate.getTime(),
    );
}
