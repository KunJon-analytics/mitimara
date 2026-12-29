import type { Prisma } from "@/generated/prisma/client";
import { buildPendingBountyStageTreesWhere } from "@/lib/payments/rules";

import { formatPiExplorerTxLink } from "./rules";

export { formatPiExplorerTxLink };
import type {
  CompletedTreeRecommendation,
  ExchangeDetails,
  ParticipantRewardDetail,
} from "./types";

type RewardsQueryDb = {
  pointsForPiExchange: {
    findUnique(args: unknown): Promise<unknown>;
  };
  payment: {
    findFirst(args: unknown): Promise<unknown>;
  };
  participantReward: {
    findUnique(args: unknown): Promise<unknown>;
  };
  treeRecommendation: {
    findUnique(args: unknown): Promise<unknown>;
  };
  tree?: {
    count(args: unknown): Promise<number>;
  };
};

type ExchangeRecord = Omit<ExchangeDetails, "piTransactionLink">;
type PaymentRecord = { txId: string | null } | null;

export const COMPLETED_TREE_RECOMMENDATION_SELECT = {
  id: true,
  userId: true,
  status: true,
  commonName: true,
  scientificName: true,
  description: true,
  imageUrl: true,
  plantingSeason: true,
  plantingDepth: true,
  spacing: true,
  wateringNeeds: true,
  sunlightNeeds: true,
  soilRequirements: true,
  growthRate: true,
  matureHeight: true,
  matureWidth: true,
  recommendedClimate: true,
  nativeToRegion: true,
  indigenousUses: true,
  carbonSequestration: true,
  wildlifeValue: true,
  otherBenefits: true,
  recommendationReason: true,
  latitude: true,
  longitude: true,
} as const;

export async function queryExchangeDetails(
  db: RewardsQueryDb,
  id: string,
  explorerBaseUrl: string,
): Promise<ExchangeDetails | null> {
  const [exchange, payment] = await Promise.all([
    db.pointsForPiExchange.findUnique({
      where: { id },
      select: {
        id: true,
        amount: true,
        pointsTraded: true,
        status: true,
        type: true,
        lastExchange: true,
        createdAt: true,
      },
    }),
    db.payment.findFirst({
      where: {
        purposeId: id,
        type: "POINTS_EXCHANGE",
        txId: { not: null },
      },
      orderBy: { createdAt: "desc" },
      select: { txId: true },
    }),
  ]);

  if (!exchange) {
    return null;
  }

  const exchangeRecord = exchange as ExchangeRecord;
  const tx = payment as PaymentRecord;

  return {
    id: exchangeRecord.id,
    amount: exchangeRecord.amount,
    pointsTraded: exchangeRecord.pointsTraded,
    status: exchangeRecord.status,
    type: exchangeRecord.type,
    lastExchange: exchangeRecord.lastExchange,
    createdAt: exchangeRecord.createdAt,
    piTransactionLink: formatPiExplorerTxLink(explorerBaseUrl, tx?.txId),
  };
}

export async function queryParticipantRewardDetail(
  db: RewardsQueryDb,
  rewardId: string,
  now: Date = new Date(),
): Promise<ParticipantRewardDetail | null> {
  const row = (await db.participantReward.findUnique({
    where: { id: rewardId },
    select: {
      localBounty: {
        select: {
          title: true,
          id: true,
          endDate: true,
          startDate: true,
          bountyClaimed: true,
          totalBounty: true,
          mode: true,
          paymentId: true,
          participantRewards: {
            select: { treesVerified: true, treesPlanted: true },
            where: { isClaimed: false },
          },
        },
      },
      treesPlanted: true,
      treesVerified: true,
      isClaimed: true,
      claimedAmount: true,
      userId: true,
    } satisfies Prisma.ParticipantRewardSelect,
  })) as ParticipantRewardDetail | null;

  if (!row) {
    return null;
  }

  if (typeof db.tree?.count !== "function") {
    return row;
  }

  const pendingStageTrees = await db.tree.count({
    where: buildPendingBountyStageTreesWhere(
      row.localBounty.id,
      "PLANTING",
      now,
    ),
  });

  return { ...row, pendingStageTrees };
}

export async function queryCompletedTreeRecommendation(
  db: RewardsQueryDb,
  id: string,
): Promise<CompletedTreeRecommendation | null> {
  const tree = (await db.treeRecommendation.findUnique({
    where: { id },
    select: COMPLETED_TREE_RECOMMENDATION_SELECT,
  })) as CompletedTreeRecommendation | null;

  if (!tree || tree.status !== "COMPLETED") {
    return null;
  }

  return tree;
}
