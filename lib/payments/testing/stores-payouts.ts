import {
  createPrismaCodeError,
  isP2034Error,
  MAX_SERIALIZABLE_RETRIES,
} from "@/lib/shared/prisma-errors";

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
} from "../types";
import type { InMemoryStoreState } from "./stores-state";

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
        endDate: new Date(bounty.endDate.getTime()),
        unclaimed,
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
          claims.set(rewardId, { ...claim, isClaimed: true });
          bounties.set(bounty.id, {
            ...bounty,
            bountyClaimed: bounty.bountyClaimed + decision.amount,
          });
        }
        void callerId;
        void now;
        return decision;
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
