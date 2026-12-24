import { addDays, isAfter, subDays } from "date-fns";

import {
  MIN_EXCHANGE_POINTS,
  REWARD_COOLDOWN_DAYS,
  STARTER_POINTS,
} from "@/config/rules";
import { getUserRewards } from "@/lib/local-bounty/utils";

import type {
  BountyClaimDecision,
  BountyClaimSnapshot,
  ExchangeReserveDecision,
  ExchangeReserveSnapshot,
  ExchangeSettleDecision,
  ExchangeSettleSnapshot,
} from "../types";
import { AMOUNT_TOLERANCE, floorToStroops } from "./u2a";

function bountyClaimReject(
  code: Extract<BountyClaimDecision, { action: "reject" }>["code"],
  status: Extract<BountyClaimDecision, { action: "reject" }>["status"],
  message: string,
): BountyClaimDecision {
  return { action: "reject", code, status, message };
}

export function decideBountyClaim(
  snapshot: BountyClaimSnapshot,
  callerId: string,
  now: Date,
): BountyClaimDecision {
  const reward = snapshot.reward;

  if (!reward) {
    return bountyClaimReject("not_found", 404, "Reward not found");
  }

  if (reward.userId !== callerId) {
    return bountyClaimReject(
      "forbidden",
      403,
      "You can only claim your own reward",
    );
  }

  if (reward.isClaimed) {
    return bountyClaimReject(
      "not_claimable",
      409,
      "Reward has already been claimed",
    );
  }

  if (isAfter(reward.bounty.endDate, now)) {
    return bountyClaimReject(
      "not_claimable",
      409,
      "Local bounty is still active",
    );
  }

  if (reward.bounty.paymentId === null) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Local bounty has not been funded",
    );
  }

  const remaining = reward.bounty.totalBounty - reward.bounty.bountyClaimed;
  if (!Number.isFinite(remaining) || remaining <= 0) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Local bounty has no unclaimed reward remaining",
    );
  }

  const share = getUserRewards({
    bountyClaimed: reward.bounty.bountyClaimed,
    bountyRewards: reward.bounty.unclaimed.map((item) => ({
      treesPlanted: item.treesPlanted,
      treesVerified: item.treesVerified,
    })),
    endDate: reward.bounty.endDate,
    totalBounty: reward.bounty.totalBounty,
    userTreesPlanted: reward.treesPlanted,
    userTreesVerified: reward.treesVerified,
    now,
  });

  let amount = floorToStroops(share);
  if (amount <= 0) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Claimable reward amount is zero",
    );
  }

  if (
    reward.bounty.bountyClaimed + amount >
    reward.bounty.totalBounty + AMOUNT_TOLERANCE
  ) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Claimable reward exceeds the remaining bounty",
    );
  }

  const remainingStroops = floorToStroops(remaining);
  if (remainingStroops <= 0) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Local bounty has no unclaimed reward remaining",
    );
  }

  amount = Math.min(amount, remainingStroops);
  if (amount <= 0) {
    return bountyClaimReject(
      "no_reward",
      409,
      "Claimable reward amount is zero",
    );
  }

  return { action: "claim", amount, uid: reward.uid };
}

function exchangeReserveReject(
  code: Extract<ExchangeReserveDecision, { action: "reject" }>["code"],
  status: Extract<ExchangeReserveDecision, { action: "reject" }>["status"],
  message: string,
): ExchangeReserveDecision {
  return { action: "reject", code, status, message };
}

export function decideExchangeReserve(
  snapshot: ExchangeReserveSnapshot,
  now: Date,
): ExchangeReserveDecision {
  const user = snapshot.user;

  if (!user) {
    return exchangeReserveReject("not_found", 404, "User not found");
  }

  if (
    !Number.isFinite(user.points) ||
    user.points < MIN_EXCHANGE_POINTS
  ) {
    return exchangeReserveReject(
      "insufficient_points",
      400,
      "Insufficient points!",
    );
  }

  if (snapshot.pendingExchangeCount > 0) {
    return exchangeReserveReject(
      "pending_exchange",
      409,
      "Pending exchange!",
    );
  }

  const baseLastExchange = user.lastExchangeAt ?? user.createdAt;
  const nextClaimDate = addDays(baseLastExchange, REWARD_COOLDOWN_DAYS);
  if (isAfter(nextClaimDate, now)) {
    return exchangeReserveReject(
      "cooldown",
      409,
      "You are not yet eligible for your next exchange",
    );
  }

  if (
    !Number.isFinite(user.eligibleAuthTrees) ||
    user.eligibleAuthTrees <= 0
  ) {
    return exchangeReserveReject(
      "no_eligible_trees",
      400,
      "No authentic tree planted or verified!",
    );
  }

  if (
    !Number.isFinite(snapshot.potBalance) ||
    snapshot.potBalance < 1 ||
    !Number.isFinite(snapshot.totalUserPoints) ||
    snapshot.totalUserPoints <= 0
  ) {
    return exchangeReserveReject(
      "invalid_amount",
      400,
      "Exchange amount must be greater than zero",
    );
  }

  const pointsTraded = user.points - STARTER_POINTS;
  const amount = floorToStroops(
    pointsTraded * (snapshot.potBalance / snapshot.totalUserPoints),
  );

  if (!Number.isFinite(amount) || amount <= 0) {
    return exchangeReserveReject(
      "invalid_amount",
      400,
      "Exchange amount must be greater than zero",
    );
  }

  return {
    action: "reserve",
    amount,
    pointsTraded,
    lastExchange: subDays(nextClaimDate, REWARD_COOLDOWN_DAYS),
    type: "PLANTER_VERIFIER",
  };
}

export function decideExchangeSettle(
  snapshot: ExchangeSettleSnapshot,
): ExchangeSettleDecision {
  const exchange = snapshot.exchange;

  if (!exchange || exchange.status !== "INITIATED") {
    return { action: "ignore" };
  }

  if (
    !Number.isFinite(exchange.amount) ||
    exchange.amount <= 0 ||
    !Number.isFinite(exchange.pointsTraded) ||
    exchange.pointsTraded <= 0
  ) {
    return { action: "ignore" };
  }

  if (exchange.userPoints < exchange.pointsTraded + STARTER_POINTS) {
    return {
      action: "deny",
      id: exchange.id,
      reason: "insufficient_points",
    };
  }

  if (exchange.potBalance < exchange.amount) {
    return {
      action: "deny",
      id: exchange.id,
      reason: "insufficient_pot",
    };
  }

  return {
    action: "debit",
    id: exchange.id,
    amount: exchange.amount,
    pointsTraded: exchange.pointsTraded,
    userId: exchange.userId,
    uid: exchange.uid,
    username: exchange.username,
  };
}
