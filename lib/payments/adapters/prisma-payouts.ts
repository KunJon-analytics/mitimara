import type { PrismaClient } from "@/generated/prisma/client";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

import {
  AMOUNT_TOLERANCE,
  buildPendingBountyStageTreesWhere,
  clampBountyClaimedAfterReversal,
  withinStroopTolerance,
} from "../rules";
import {
  PaymentPortError,
  type BountyClaimSnapshot,
  type BountyClaimStorePort,
  type ExchangeReserveSnapshot,
  type ExchangeSettleSnapshot,
  type PaymentStores,
  type PointsExchangeStorePort,
  type SurvivalTrancheClaimSnapshot,
} from "../types";
import type { PrismaPaymentStoreOptions } from "./prisma-payments";

export function createPrismaPayoutPorts(
  prisma: PrismaClient,
  options: Pick<
    PrismaPaymentStoreOptions,
    "treeRewardPotName" | "starterPoints" | "localBountyTax"
  >,
): Pick<PaymentStores, "claims" | "exchanges"> {
  const { treeRewardPotName, starterPoints, localBountyTax } = options;

  const claims: BountyClaimStorePort = {
    async claim(rewardId, callerId, now, decide) {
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
                    mode: true,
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

            const pendingStageTrees = reward
              ? await tx.tree.count({
                  where: buildPendingBountyStageTreesWhere(
                    reward.localBounty.id,
                    "PLANTING",
                    now,
                  ),
                })
              : 0;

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
                      ...(reward.localBounty.mode
                        ? { mode: reward.localBounty.mode }
                        : {}),
                      endDate: reward.localBounty.endDate,
                      pendingStageTrees,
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
                data: {
                  isClaimed: true,
                  claimedAmount: decision.amount,
                  updatedAt: now,
                },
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

    async claimTranche(trancheRewardId, callerId, now, decide) {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const reward = await tx.bountyTrancheReward.findUnique({
              where: { id: trancheRewardId },
              select: {
                id: true,
                userId: true,
                stage: true,
                isClaimed: true,
                claimedAmount: true,
                treesPlanted: true,
                treesVerified: true,
                user: { select: { uid: true } },
                localBounty: {
                  select: {
                    id: true,
                    totalBounty: true,
                    bountyClaimed: true,
                    paymentId: true,
                    mode: true,
                    endDate: true,
                    survival90SweptAt: true,
                    survival365SweptAt: true,
                    taxRateApplied: true,
                  },
                },
              },
            });

            let snapshot: SurvivalTrancheClaimSnapshot = { reward: null };
            if (reward) {
              const stageRewards = await tx.bountyTrancheReward.findMany({
                where: {
                  localBountyId: reward.localBounty.id,
                  stage: reward.stage,
                },
                orderBy: { id: "asc" },
                select: {
                  userId: true,
                  treesPlanted: true,
                  treesVerified: true,
                  isClaimed: true,
                  claimedAmount: true,
                },
              });
              const pendingStageTrees = await tx.tree.count({
                where: buildPendingBountyStageTreesWhere(
                  reward.localBounty.id,
                  reward.stage,
                  now,
                ),
              });
              snapshot = {
                reward: {
                  id: reward.id,
                  userId: reward.userId,
                  uid: reward.user?.uid ?? "",
                  stage: reward.stage,
                  isClaimed: reward.isClaimed,
                  treesPlanted: reward.treesPlanted,
                  treesVerified: reward.treesVerified,
                  claimedAmount: reward.claimedAmount,
                  bounty: {
                    id: reward.localBounty.id,
                    totalBounty: reward.localBounty.totalBounty,
                    bountyClaimed: reward.localBounty.bountyClaimed,
                    paymentId: reward.localBounty.paymentId,
                    mode: reward.localBounty.mode,
                    endDate: reward.localBounty.endDate,
                    pendingStageTrees,
                    survival90SweptAt: reward.localBounty.survival90SweptAt,
                    survival365SweptAt: reward.localBounty.survival365SweptAt,
                    ...(typeof reward.localBounty.taxRateApplied === "number"
                      ? { taxRateApplied: reward.localBounty.taxRateApplied }
                      : {}),
                    stageRewards,
                  },
                },
              };
            }

            const decision = decide(snapshot);
            if (decision.action === "reject") {
              return decision;
            }

            const updated = await tx.bountyTrancheReward.updateMany({
              where: {
                id: trancheRewardId,
                userId: callerId,
                isClaimed: false,
              },
              data: {
                isClaimed: true,
                claimedAmount: decision.amount,
                updatedAt: now,
              },
            });
            if (updated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Reward claim conflict",
              );
            }

            if (!snapshot.reward) {
              throw new PaymentPortError(
                "store",
                "not_found",
                "Reward not found",
              );
            }
            const bountyUpdated = await tx.localBounty.updateMany({
              where: { id: snapshot.reward.bounty.id },
              data: { bountyClaimed: { increment: decision.amount } },
            });
            if (bountyUpdated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Local bounty not found during tranche claim",
              );
            }

            return decision;
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async rollbackTrancheClaim(input) {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const activePayment = await tx.payment.findFirst({
              where: {
                type: "CLAIM_REWARD",
                purposeId: input.trancheRewardId,
                status: { not: "CANCELLED" },
              },
              select: { paymentId: true },
            });
            if (activePayment) {
              return { rolledBack: false };
            }

            const reward = await tx.bountyTrancheReward.findUnique({
              where: { id: input.trancheRewardId },
              select: {
                id: true,
                userId: true,
                localBountyId: true,
                isClaimed: true,
                claimedAmount: true,
              },
            });
            if (
              !reward ||
              !reward.isClaimed ||
              reward.userId !== input.callerId ||
              reward.claimedAmount === null ||
              !withinStroopTolerance(
                reward.claimedAmount,
                input.amount,
                AMOUNT_TOLERANCE,
              )
            ) {
              return { rolledBack: false };
            }

            const reverted = await tx.bountyTrancheReward.updateMany({
              where: {
                id: input.trancheRewardId,
                userId: input.callerId,
                isClaimed: true,
              },
              data: {
                isClaimed: false,
                claimedAmount: null,
                updatedAt: new Date(),
              },
            });
            if (reverted.count !== 1) {
              return { rolledBack: false };
            }

            const bounty = await tx.localBounty.findUnique({
              where: { id: reward.localBountyId },
              select: {
                totalBounty: true,
                bountyClaimed: true,
                paymentId: true,
                taxRateApplied: true,
              },
            });
            if (!bounty) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Local bounty not found during tranche rollback",
              );
            }
            const bountyClaimed = clampBountyClaimedAfterReversal({
              totalBounty: bounty.totalBounty,
              bountyClaimed: bounty.bountyClaimed,
              paymentId: bounty.paymentId,
              reversedAmount: input.amount,
              taxRateApplied: bounty.taxRateApplied,
              tax: localBountyTax,
            });
            const bountyUpdated = await tx.localBounty.updateMany({
              where: { id: reward.localBountyId },
              data: { bountyClaimed },
            });
            if (bountyUpdated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Local bounty not found during tranche rollback",
              );
            }

            return { rolledBack: true };
          },
          { isolationLevel: "Serializable" },
        ),
      );
    },

    async rollbackQuickClaim(input) {
      return withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const activePayment = await tx.payment.findFirst({
              where: {
                type: "CLAIM_REWARD",
                purposeId: input.rewardId,
                status: { not: "CANCELLED" },
              },
              select: { paymentId: true },
            });
            if (activePayment) {
              return { rolledBack: false };
            }

            const reward = await tx.participantReward.findUnique({
              where: { id: input.rewardId },
              select: {
                id: true,
                userId: true,
                localBountyId: true,
                isClaimed: true,
                claimedAmount: true,
              },
            });
            if (
              !reward ||
              !reward.isClaimed ||
              reward.userId !== input.callerId ||
              reward.claimedAmount === null ||
              !withinStroopTolerance(
                reward.claimedAmount,
                input.amount,
                AMOUNT_TOLERANCE,
              )
            ) {
              return { rolledBack: false };
            }

            const reverted = await tx.participantReward.updateMany({
              where: {
                id: input.rewardId,
                userId: input.callerId,
                isClaimed: true,
              },
              data: {
                isClaimed: false,
                claimedAmount: null,
                updatedAt: new Date(),
              },
            });
            if (reverted.count !== 1) {
              return { rolledBack: false };
            }

            const bounty = await tx.localBounty.findUnique({
              where: { id: reward.localBountyId },
              select: {
                totalBounty: true,
                bountyClaimed: true,
                paymentId: true,
                taxRateApplied: true,
              },
            });
            if (!bounty) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Local bounty not found during quick claim rollback",
              );
            }
            const bountyClaimed = clampBountyClaimedAfterReversal({
              totalBounty: bounty.totalBounty,
              bountyClaimed: bounty.bountyClaimed,
              paymentId: bounty.paymentId,
              reversedAmount: input.amount,
              taxRateApplied: bounty.taxRateApplied,
              tax: localBountyTax,
            });
            const bountyUpdated = await tx.localBounty.updateMany({
              where: { id: reward.localBountyId },
              data: { bountyClaimed },
            });
            if (bountyUpdated.count !== 1) {
              throw new PaymentPortError(
                "store",
                "conflict",
                "Local bounty not found during quick claim rollback",
              );
            }

            return { rolledBack: true };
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
