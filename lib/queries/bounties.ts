import type { Prisma } from "@/generated/prisma/client";
import {
  getTrancheUnlockDate,
  type SurvivalTrancheStage,
} from "@/lib/local-bounty/utils";
import { buildPendingBountyStageTreesWhere } from "@/lib/payments/rules/bounty-finality";
import type {
  BountyCardItem,
  BountyHuntDetail,
  BountyHuntTrancheReward,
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
  startDate: true,
  endDate: true,
  totalBounty: true,
  paymentId: true,
  mode: true,
} as const satisfies Prisma.LocalBountySelect;

export const LOCAL_BOUNTY_SUMMARY_SELECT = {
  creatorId: true,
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
  mode: true,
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
        startDate: true,
        endDate: true,
        title: true,
        totalBounty: true,
        mode: true,
        bountyClaimed: true,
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
  delete sanitized.participantRewards;
  delete sanitized.trancheRewards;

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
