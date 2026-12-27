import type { PrismaClient } from "@/generated/prisma/client";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import {
  PaymentPortError,
  type BountyClaimSnapshot,
  type BountyClaimStorePort,
  type ExchangeReserveSnapshot,
  type ExchangeSettleSnapshot,
  type PaymentStores,
  type PointsExchangeStorePort,
} from "../types";
import type { PrismaPaymentStoreOptions } from "./prisma-payments";

export function createPrismaPayoutPorts(
  prisma: PrismaClient,
  options: Pick<
    PrismaPaymentStoreOptions,
    "treeRewardPotName" | "starterPoints"
  >,
): Pick<PaymentStores, "claims" | "exchanges"> {
  const { treeRewardPotName, starterPoints } = options;

  const claims: BountyClaimStorePort = {
    async claim(rewardId, callerId, now, decide) {
      void now;
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const reward = await tx.participantReward.findUnique({
              where: { id: rewardId },
              select: {
                id: true,
                userId: true,
                isClaimed: true,
                treesPlanted: true,
                treesVerified: true,
                user: { select: { uid: true } },
                localBounty: {
                  select: {
                    id: true,
                    totalBounty: true,
                    bountyClaimed: true,
                    paymentId: true,
                    endDate: true,
                    participantRewards: {
                      where: { isClaimed: false },
                      select: { treesPlanted: true, treesVerified: true },
                      orderBy: { id: "asc" },
                    },
                  },
                },
              },
            });

            const snapshot: BountyClaimSnapshot = reward
              ? {
                  reward: {
                    id: reward.id,
                    userId: reward.userId,
                    uid: reward.user?.uid ?? "",
                    isClaimed: reward.isClaimed,
                    treesPlanted: reward.treesPlanted,
                    treesVerified: reward.treesVerified,
                    bounty: {
                      id: reward.localBounty.id,
                      totalBounty: reward.localBounty.totalBounty,
                      bountyClaimed: reward.localBounty.bountyClaimed,
                      paymentId: reward.localBounty.paymentId,
                      endDate: reward.localBounty.endDate,
                      unclaimed: reward.localBounty.participantRewards.map(
                        (item) => ({
                          treesPlanted: item.treesPlanted,
                          treesVerified: item.treesVerified,
                        }),
                      ),
                    },
                  },
                }
              : { reward: null };

            const decision = decide(snapshot);
            if (decision.action === "claim") {
              if (!snapshot.reward) {
                throw new PaymentPortError(
                  "store",
                  "not_found",
                  "Reward not found",
                );
              }
              const updated = await tx.participantReward.updateMany({
                where: { id: rewardId, userId: callerId, isClaimed: false },
                data: { isClaimed: true },
              });
              if (updated.count !== 1) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Reward claim conflict",
                );
              }
              await tx.localBounty.update({
                where: { id: snapshot.reward.bounty.id },
                data: { bountyClaimed: { increment: decision.amount } },
              });
            }
            return decision;
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },
  };

  const exchanges: PointsExchangeStorePort = {
    async reserve(callerId, now, decide) {
      void now;
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const user = await tx.user.findUnique({
              where: { id: callerId },
              select: { points: true, createdAt: true },
            });
            const pot = await tx.pot.findUnique({
              where: { name: treeRewardPotName },
              select: { balance: true },
            });
            const totals = await tx.user.aggregate({
              _sum: { points: true },
            });
            const potBalance = pot?.balance ?? 0;
            const totalUserPoints = totals._sum?.points ?? 0;

            if (!user) {
              return decide({
                user: null,
                pendingExchangeCount: 0,
                potBalance,
                totalUserPoints,
              });
            }

            const latestExchange = await tx.pointsForPiExchange.findFirst({
              where: { userId: callerId },
              orderBy: { createdAt: "desc" },
              select: { updatedAt: true },
            });
            const pendingExchangeCount = await tx.pointsForPiExchange.count({
              where: { userId: callerId, status: "INITIATED" },
            });
            const baseLastExchange =
              latestExchange?.updatedAt ?? user.createdAt;
            const eligiblePlanted = await tx.tree.count({
              where: {
                planterId: callerId,
                status: { in: ["ESTABLISHED", "MATURED"] },
                isAuthentic: true,
                updatedAt: { gt: baseLastExchange },
              },
            });
            const eligibleLegacyVerifications = await tx.treeVerification.count({
              where: {
                verifierId: callerId,
                tree: { isAuthentic: true },
                updatedAt: { gt: baseLastExchange },
              },
            });
            const eligibleMilestoneVerifications =
              await tx.milestoneVerification.count({
                where: {
                  verifierId: callerId,
                  treeIsAuthentic: true,
                  rewardSettled: true,
                  milestone: { status: "VERIFIED_AUTHENTIC" },
                  updatedAt: { gt: baseLastExchange },
                },
              });

            const snapshot: ExchangeReserveSnapshot = {
              user: {
                points: user.points,
                createdAt: user.createdAt,
                lastExchangeAt: latestExchange?.updatedAt ?? null,
                eligibleAuthTrees:
                  eligiblePlanted +
                  eligibleLegacyVerifications +
                  eligibleMilestoneVerifications,
              },
              pendingExchangeCount,
              potBalance,
              totalUserPoints,
            };

            const decision = decide(snapshot);
            if (decision.action === "reject") {
              return decision;
            }

            const created = await tx.pointsForPiExchange.create({
              data: {
                amount: decision.amount,
                pointsTraded: decision.pointsTraded,
                lastExchange: decision.lastExchange,
                type: decision.type,
                status: "INITIATED",
                userId: callerId,
              },
              select: { id: true },
            });
            return { ...decision, exchangeId: created.id };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async settle(exchangeId, decide) {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const exchange = await tx.pointsForPiExchange.findUnique({
              where: { id: exchangeId },
              select: {
                id: true,
                status: true,
                amount: true,
                pointsTraded: true,
                userId: true,
                user: {
                  select: { points: true, uid: true, username: true },
                },
              },
            });
            const pot = await tx.pot.findUnique({
              where: { name: treeRewardPotName },
              select: { balance: true },
            });
            const potBalance = pot?.balance ?? 0;

            const snapshot: ExchangeSettleSnapshot = exchange
              ? {
                  exchange: {
                    id: exchange.id,
                    status: exchange.status,
                    amount: exchange.amount,
                    pointsTraded: exchange.pointsTraded,
                    userId: exchange.userId,
                    userPoints: exchange.user.points,
                    potBalance,
                    uid: exchange.user.uid,
                    username: exchange.user.username,
                  },
                }
              : { exchange: null };

            const decision = decide(snapshot);
            if (decision.action === "ignore") {
              return decision;
            }

            if (decision.action === "deny") {
              const updated = await tx.pointsForPiExchange.updateMany({
                where: { id: decision.id, status: "INITIATED" },
                data: { status: "DENIED" },
              });
              if (updated.count !== 1) {
                throw new PaymentPortError(
                  "store",
                  "conflict",
                  "Exchange changed during settlement",
                );
              }
              return decision;
            }

            const userUpdated = await tx.user.updateMany({
              where: {
                id: decision.userId,
                points: { gte: decision.pointsTraded + starterPoints },
              },
              data: { points: { decrement: decision.pointsTraded } },
            });
            if (userUpdated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Insufficient points or user missing",
              );
            }

            const potUpdated = await tx.pot.updateMany({
              where: {
                name: treeRewardPotName,
                balance: { gte: decision.amount },
              },
              data: { balance: { decrement: decision.amount } },
            });
            if (potUpdated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Insufficient pot balance",
              );
            }

            const exchangeUpdated = await tx.pointsForPiExchange.updateMany({
              where: { id: decision.id, status: "INITIATED" },
              data: { status: "PAYMENT_CREATED" },
            });
            if (exchangeUpdated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Exchange changed during settlement",
              );
            }

            return decision;
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },
  };

  return { claims, exchanges };
}
