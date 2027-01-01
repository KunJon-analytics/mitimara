import {
  createPrismaCodeError,
  isP2034Error,
  MAX_SERIALIZABLE_RETRIES,
} from "@/lib/shared/prisma-errors";

import {
  AMOUNT_TOLERANCE,
  clampBountyClaimedAfterReversal,
  withinStroopTolerance,
} from "../rules";
import {
  PaymentPortError,
  type BountyClaimDecision,
  type BountyClaimSnapshot,
  type BountyClaimStorePort,
  type ExchangeReserveDecision,
  type ExchangeReserveSnapshot,
  type ExchangeSettleDecision,
  type ExchangeSettleSnapshot,
  type PaymentStores,
  type PointsExchangeStorePort,
  type SurvivalTrancheClaimSnapshot,
} from "../types";
import {
  cloneClaim,
  cloneTrancheReward,
  type InMemoryStoreState,
} from "./stores-state";

function injectP2034IfPending(state: InMemoryStoreState): void {
  if (state.pendingP2034 <= 0) return;
  state.pendingP2034 -= 1;
  state.stats.p2034Injected += 1;
  throw createPrismaCodeError("P2034");
}

async function withStoreSerializableRetry<T>(
  state: InMemoryStoreState,
  fn: () => Promise<T> | T,
): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      if (isP2034Error(error) && attempt < MAX_SERIALIZABLE_RETRIES) {
        attempt += 1;
        state.stats.p2034Retries += 1;
        continue;
      }
      throw error;
    }
  }
}

function nextExchangeId(state: InMemoryStoreState): string {
  let candidate: string;
  do {
    state.exchangeSequence += 1;
    candidate = `exchange-${state.exchangeSequence}`;
  } while (state.exchanges.has(candidate));
  return candidate;
}

function buildClaimSnapshot(
  state: InMemoryStoreState,
  rewardId: string,
): BountyClaimSnapshot {
  const claim = state.claims.get(rewardId);
  if (!claim) {
    return { reward: null };
  }
  const bounty = state.bounties.get(claim.localBountyId);
  if (!bounty) {
    return { reward: null };
  }
  const user = state.users.get(claim.userId);
  const unclaimed = [...state.claims.values()]
    .filter(
      (candidate) =>
        candidate.localBountyId === bounty.id && !candidate.isClaimed,
    )
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((candidate) => ({
      treesPlanted: candidate.treesPlanted,
      treesVerified: candidate.treesVerified,
    }));

  return {
    reward: {
      id: claim.id,
      userId: claim.userId,
      uid: user?.uid ?? "",
      isClaimed: claim.isClaimed,
      treesPlanted: claim.treesPlanted,
      treesVerified: claim.treesVerified,
      bounty: {
        id: bounty.id,
        totalBounty: bounty.totalBounty,
        bountyClaimed: bounty.bountyClaimed,
        paymentId: bounty.paymentId,
        ...(bounty.mode ? { mode: bounty.mode } : {}),
        endDate: new Date(bounty.endDate.getTime()),
        pendingStageTrees: bounty.pendingStageTrees?.PLANTING ?? 0,
        unclaimed,
      },
    },
  };
}

function buildTrancheClaimSnapshot(
  state: InMemoryStoreState,
  trancheRewardId: string,
): SurvivalTrancheClaimSnapshot {
  const reward = state.trancheRewards.get(trancheRewardId);
  if (!reward) {
    return { reward: null };
  }
  const bounty = state.bounties.get(reward.localBountyId);
  if (!bounty) {
    return { reward: null };
  }
  const user = state.users.get(reward.userId);
  const stageRewards = [...state.trancheRewards.values()]
    .filter(
      (candidate) =>
        candidate.localBountyId === bounty.id &&
        candidate.stage === reward.stage,
    )
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((candidate) => ({
      userId: candidate.userId,
      treesPlanted: candidate.treesPlanted,
      treesVerified: candidate.treesVerified,
      isClaimed: candidate.isClaimed,
      claimedAmount: candidate.claimedAmount,
    }));

  return {
    reward: {
      id: reward.id,
      userId: reward.userId,
      uid: user?.uid ?? "",
      stage: reward.stage,
      isClaimed: reward.isClaimed,
      treesPlanted: reward.treesPlanted,
      treesVerified: reward.treesVerified,
      claimedAmount: reward.claimedAmount,
      bounty: {
        id: bounty.id,
        totalBounty: bounty.totalBounty,
        bountyClaimed: bounty.bountyClaimed,
        paymentId: bounty.paymentId,
        mode: bounty.mode ?? "QUICK_PLANTING",
        endDate: new Date(bounty.endDate.getTime()),
        pendingStageTrees: bounty.pendingStageTrees?.[reward.stage] ?? 0,
        survival90SweptAt: bounty.survival90SweptAt
          ? new Date(bounty.survival90SweptAt.getTime())
          : null,
        survival365SweptAt: bounty.survival365SweptAt
          ? new Date(bounty.survival365SweptAt.getTime())
          : null,
        ...(typeof bounty.taxRateApplied === "number"
          ? { taxRateApplied: bounty.taxRateApplied }
          : {}),
        stageRewards,
      },
    },
  };
}

function buildExchangeReserveSnapshot(
  state: InMemoryStoreState,
  callerId: string,
): ExchangeReserveSnapshot {
  const user = state.users.get(callerId);
  const totalUserPoints = [...state.users.values()].reduce(
    (sum, candidate) =>
      sum + (Number.isFinite(candidate.points) ? candidate.points : 0),
    0,
  );
  const potBalance = state.pots.get(state.treeRewardPotName)?.balance ?? 0;
  if (!user) {
    return {
      user: null,
      pendingExchangeCount: 0,
      potBalance,
      totalUserPoints,
    };
  }
  const pendingExchangeCount = [...state.exchanges.values()].filter(
    (exchange) =>
      exchange.userId === callerId && exchange.status === "INITIATED",
  ).length;

  return {
    user: {
      points: user.points,
      createdAt: new Date(user.createdAt.getTime()),
      lastExchangeAt: user.lastExchangeAt
        ? new Date(user.lastExchangeAt.getTime())
        : null,
      eligibleAuthTrees: user.eligibleAuthTrees,
    },
    pendingExchangeCount,
    potBalance,
    totalUserPoints,
  };
}

function buildExchangeSettleSnapshot(
  state: InMemoryStoreState,
  exchangeId: string,
): ExchangeSettleSnapshot {
  const exchange = state.exchanges.get(exchangeId);
  if (!exchange) {
    return { exchange: null };
  }
  const user = state.users.get(exchange.userId);
  return {
    exchange: {
      id: exchange.id,
      status: exchange.status,
      amount: exchange.amount,
      pointsTraded: exchange.pointsTraded,
      userId: exchange.userId,
      userPoints: user?.points ?? 0,
      potBalance: state.pots.get(state.treeRewardPotName)?.balance ?? 0,
      uid: user?.uid ?? "",
      username: user?.username ?? "",
    },
  };
}

export function createInMemoryPayoutPorts(
  state: InMemoryStoreState,
): Pick<PaymentStores, "claims" | "exchanges"> {
  const { claims, bounties, exchanges, users, pots, treeRewardPotName, clock } =
    state;
  const trancheRewards = state.trancheRewards;

  const claimsPort: BountyClaimStorePort = {
    async claim(rewardId, callerId, now, decide) {
      return withStoreSerializableRetry(state, () => {
        const snapshot = buildClaimSnapshot(state, rewardId);
        const decision: BountyClaimDecision = decide(snapshot);
        injectP2034IfPending(state);
        if (decision.action === "claim") {
          const claim = claims.get(rewardId);
          const bounty = claim
            ? bounties.get(claim.localBountyId)
            : undefined;
          if (!claim || !bounty) {
            throw new PaymentPortError(
              "store",
              "not_found",
              "Reward not found",
            );
          }
          claims.set(rewardId, {
            ...cloneClaim(claim),
            isClaimed: true,
            claimedAmount: decision.amount,
            updatedAt: new Date(now.getTime()),
          });
          bounties.set(bounty.id, {
            ...bounty,
            bountyClaimed: bounty.bountyClaimed + decision.amount,
          });
        }
        void callerId;
        return decision;
      });
    },

    async claimTranche(trancheRewardId, callerId, now, decide) {
      return withStoreSerializableRetry(state, () => {
        const snapshot = buildTrancheClaimSnapshot(state, trancheRewardId);
        const decision = decide(snapshot);
        injectP2034IfPending(state);
        if (decision.action === "claim") {
          const reward = trancheRewards.get(trancheRewardId);
          const bounty = reward
            ? bounties.get(reward.localBountyId)
            : undefined;
          if (!reward || !bounty) {
            throw new PaymentPortError(
              "store",
              "not_found",
              "Reward not found",
            );
          }
          trancheRewards.set(trancheRewardId, {
            ...cloneTrancheReward(reward),
            isClaimed: true,
            claimedAmount: decision.amount,
            updatedAt: new Date(now.getTime()),
          });
          bounties.set(bounty.id, {
            ...bounty,
            bountyClaimed: bounty.bountyClaimed + decision.amount,
          });
        }
        void callerId;
        return decision;
      });
    },

    async rollbackTrancheClaim(input) {
      return withStoreSerializableRetry(state, () => {
        const activePayment = [...state.payments.values()].find(
          (payment) =>
            payment.type === "CLAIM_REWARD" &&
            payment.purposeId === input.trancheRewardId &&
            payment.status !== "CANCELLED",
        );
        if (activePayment) {
          return { rolledBack: false };
        }
        const reward = trancheRewards.get(input.trancheRewardId);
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
        const bounty = bounties.get(reward.localBountyId);
        if (!bounty) {
          return { rolledBack: false };
        }
        trancheRewards.set(input.trancheRewardId, {
          ...cloneTrancheReward(reward),
          isClaimed: false,
          claimedAmount: null,
          updatedAt: new Date(clock().getTime()),
        });
        bounties.set(bounty.id, {
          ...bounty,
          bountyClaimed: clampBountyClaimedAfterReversal({
            totalBounty: bounty.totalBounty,
            bountyClaimed: bounty.bountyClaimed,
            paymentId: bounty.paymentId,
            reversedAmount: input.amount,
            taxRateApplied: bounty.taxRateApplied,
            tax: state.localBountyTax,
          }),
        });
        return { rolledBack: true };
      });
    },

    async rollbackQuickClaim(input) {
      return withStoreSerializableRetry(state, () => {
        const activePayment = [...state.payments.values()].find(
          (payment) =>
            payment.type === "CLAIM_REWARD" &&
            payment.purposeId === input.rewardId &&
            payment.status !== "CANCELLED",
        );
        if (activePayment) {
          return { rolledBack: false };
        }
        const claim = claims.get(input.rewardId);
        if (
          !claim ||
          !claim.isClaimed ||
          claim.userId !== input.callerId ||
          typeof claim.claimedAmount !== "number" ||
          !withinStroopTolerance(
            claim.claimedAmount,
            input.amount,
            AMOUNT_TOLERANCE,
          )
        ) {
          return { rolledBack: false };
        }
        const bounty = bounties.get(claim.localBountyId);
        if (!bounty) {
          return { rolledBack: false };
        }
        claims.set(input.rewardId, {
          ...cloneClaim(claim),
          isClaimed: false,
          claimedAmount: null,
          updatedAt: new Date(clock().getTime()),
        });
        bounties.set(bounty.id, {
          ...bounty,
          bountyClaimed: clampBountyClaimedAfterReversal({
            totalBounty: bounty.totalBounty,
            bountyClaimed: bounty.bountyClaimed,
            paymentId: bounty.paymentId,
            reversedAmount: input.amount,
            taxRateApplied: bounty.taxRateApplied,
            tax: state.localBountyTax,
          }),
        });
        return { rolledBack: true };
      });
    },
  };

  const exchangesPort: PointsExchangeStorePort = {
    async reserve(callerId, now, decide) {
      return withStoreSerializableRetry<
        ExchangeReserveDecision & { readonly exchangeId?: string }
      >(state, () => {
        const snapshot = buildExchangeReserveSnapshot(state, callerId);
        const decision: ExchangeReserveDecision = decide(snapshot);
        injectP2034IfPending(state);
        if (decision.action === "reject") {
          return decision;
        }
        const exchangeId = nextExchangeId(state);
        exchanges.set(exchangeId, {
          id: exchangeId,
          userId: callerId,
          amount: decision.amount,
          pointsTraded: decision.pointsTraded,
          status: "INITIATED",
          lastExchange: new Date(decision.lastExchange.getTime()),
          type: decision.type,
          createdAt: new Date(now.getTime()),
          updatedAt: new Date(now.getTime()),
        });
        const user = users.get(callerId);
        if (user) {
          users.set(user.id, {
            ...user,
            lastExchangeAt: new Date(now.getTime()),
          });
        }
        return { ...decision, exchangeId };
      });
    },
    async settle(exchangeId, decide) {
      return withStoreSerializableRetry<ExchangeSettleDecision>(
        state,
        () => {
          const snapshot = buildExchangeSettleSnapshot(state, exchangeId);
          const decision: ExchangeSettleDecision = decide(snapshot);
          injectP2034IfPending(state);
          if (decision.action === "ignore") {
            return decision;
          }
          const exchange = exchanges.get(exchangeId);
          if (!exchange) {
            return decision;
          }
          const currentNow = clock();
          if (decision.action === "deny") {
            exchanges.set(exchangeId, {
              ...exchange,
              status: "DENIED",
              updatedAt: new Date(currentNow.getTime()),
            });
            return decision;
          }
          const user = users.get(exchange.userId);
          if (user) {
            users.set(user.id, {
              ...user,
              points: user.points - decision.pointsTraded,
            });
          }
          const pot = pots.get(treeRewardPotName);
          if (pot) {
            pots.set(pot.name, {
              ...pot,
              balance: pot.balance - decision.amount,
            });
          }
          exchanges.set(exchangeId, {
            ...exchange,
            status: "PAYMENT_CREATED",
            updatedAt: new Date(currentNow.getTime()),
          });
          return decision;
        },
      );
    },
  };

  return { claims: claimsPort, exchanges: exchangesPort };
}
