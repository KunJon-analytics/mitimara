import { isAfter } from "date-fns";

import { localBountyLogicConfig, STARTER_POINTS } from "@/config/rules";
import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
  getUserRewards,
  getWeightedShares,
} from "@/lib/local-bounty/utils";

import type {
  BountyClaimDecision,
  BountyClaimSnapshot,
  ExchangeReserveDecision,
  ExchangeReserveSnapshot,
  ExchangeSettleDecision,
  ExchangeSettleSnapshot,
  SurvivalTrancheClaimDecision,
  SurvivalTrancheClaimSnapshot,
} from "../types";
import { PENDING_STAGE_TREES_MESSAGE } from "./bounty-finality";
import { AMOUNT_TOLERANCE, floorToStroops, STROOP_SCALE } from "./u2a";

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

  if ((reward.bounty.mode ?? "QUICK_PLANTING") === "SURVIVAL_ESCROW") {
    return bountyClaimReject(
      "not_claimable",
      409,
      "Use survival tranche claim for this bounty",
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

  if ((reward.bounty.pendingStageTrees ?? 0) > 0) {
    return bountyClaimReject(
      "not_claimable",
      409,
      PENDING_STAGE_TREES_MESSAGE,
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

function survivalTrancheReject(
  code: Extract<SurvivalTrancheClaimDecision, { action: "reject" }>["code"],
  status: Extract<SurvivalTrancheClaimDecision, { action: "reject" }>["status"],
  message: string,
): SurvivalTrancheClaimDecision {
  return { action: "reject", code, status, message };
}

function toStroopInteger(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  return Math.round(floorToStroops(amount) * STROOP_SCALE);
}

/**
 * Computes the next `LocalBounty.bountyClaimed` after reversing a claimed
 * payout. The result is stroop-exact, never negative, and never drops below
 * the booked deposit tax on a funded bounty. Unfunded bounties clamp at zero.
 */
export function clampBountyClaimedAfterReversal(input: {
  totalBounty: number;
  bountyClaimed: number;
  paymentId: string | null;
  reversedAmount: number;
  taxRateApplied?: number;
  tax?: number;
}): number {
  const taxRate =
    input.taxRateApplied ?? input.tax ?? localBountyLogicConfig.tax;
  const taxFloor =
    input.paymentId !== null
      ? floorToStroops(input.totalBounty * taxRate)
      : 0;
  const remainingStroops = Math.max(
    0,
    toStroopInteger(input.bountyClaimed) - toStroopInteger(input.reversedAmount),
  );
  return Math.max(taxFloor, floorToStroops(remainingStroops / STROOP_SCALE));
}

export function decideSurvivalTrancheClaim(
  snapshot: SurvivalTrancheClaimSnapshot,
  callerId: string,
  now: Date,
): SurvivalTrancheClaimDecision {
  const reward = snapshot.reward;

  if (!reward) {
    return survivalTrancheReject("not_found", 404, "Reward not found");
  }

  if (reward.userId !== callerId) {
    return survivalTrancheReject(
      "forbidden",
      403,
      "You can only claim your own reward",
    );
  }

  if (reward.isClaimed) {
    return survivalTrancheReject(
      "not_claimable",
      409,
      "Reward has already been claimed",
    );
  }

  const bounty = reward.bounty;

  if (bounty.mode !== "SURVIVAL_ESCROW") {
    return survivalTrancheReject(
      "not_claimable",
      409,
      "Reward is not part of a Survival Escrow bounty",
    );
  }

  if (bounty.paymentId === null) {
    return survivalTrancheReject(
      "no_reward",
      409,
      "Local bounty has not been funded",
    );
  }

  if ((bounty.pendingStageTrees ?? 0) > 0) {
    return survivalTrancheReject(
      "not_claimable",
      409,
      PENDING_STAGE_TREES_MESSAGE,
    );
  }

  if (reward.stage === "SURVIVAL_90D" && bounty.survival90SweptAt !== null) {
    return survivalTrancheReject(
      "not_claimable",
      409,
      "Survival 90-day tranche has been swept",
    );
  }

  if (reward.stage === "SURVIVAL_365D" && bounty.survival365SweptAt !== null) {
    return survivalTrancheReject(
      "not_claimable",
      409,
      "Survival 365-day tranche has been swept",
    );
  }

  const unlockAt = getTrancheUnlockDate(bounty.endDate, reward.stage);
  if (now.getTime() < unlockAt.getTime()) {
    return survivalTrancheReject(
      "not_claimable",
      409,
      "Survival tranche is not yet unlocked",
    );
  }

  const trancheBudgetPi = getTrancheBudgetPi(
    bounty.totalBounty,
    bounty.taxRateApplied ?? localBountyLogicConfig.tax,
    reward.stage,
  );

  const totalStageShares = bounty.stageRewards.reduce((total, row) => {
    const shares = getWeightedShares({
      treesPlanted: row.treesPlanted,
      treesVerified: row.treesVerified,
    });
    return total + (Number.isFinite(shares) && shares > 0 ? shares : 0);
  }, 0);
  const userShares = getWeightedShares({
    treesPlanted: reward.treesPlanted,
    treesVerified: reward.treesVerified,
  });

  if (
    !Number.isFinite(totalStageShares) ||
    totalStageShares <= 0 ||
    !Number.isFinite(userShares) ||
    userShares <= 0
  ) {
    return survivalTrancheReject(
      "no_reward",
      409,
      "Claimable reward amount is zero",
    );
  }

  let claimedStageStroops = 0;
  for (const row of bounty.stageRewards) {
    if (!row.isClaimed) {
      continue;
    }
    claimedStageStroops += toStroopInteger(row.claimedAmount ?? 0);
  }

  const claimedStageAmount = claimedStageStroops / STROOP_SCALE;
  const unclaimedTrancheBudget = floorToStroops(
    trancheBudgetPi - claimedStageAmount,
  );
  const remainingBounty = floorToStroops(
    bounty.totalBounty - bounty.bountyClaimed,
  );
  const rawAmount = floorToStroops(
    trancheBudgetPi * (userShares / totalStageShares),
  );
  const amount = Math.min(rawAmount, unclaimedTrancheBudget, remainingBounty);

  if (!Number.isFinite(amount) || amount <= 0) {
    return survivalTrancheReject(
      "no_reward",
      409,
      "Claimable reward amount is zero",
    );
  }

  if (
    bounty.bountyClaimed + amount >
    bounty.totalBounty + AMOUNT_TOLERANCE
  ) {
    return survivalTrancheReject(
      "not_claimable",
      409,
      "Claimable reward exceeds the remaining bounty",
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

export const LEGACY_EXCHANGE_SUNSET_MESSAGE =
  "Legacy Points Exchange has ended. Visit /app/rewards to claim 28-day Reward Epoch payouts.";

/**
 * Legacy `PointsForPiExchange` has been sunset in favor of 28-day Reward
 * Epoch payouts. Historical in-flight rows still settle via
 * `decideExchangeSettle`; new reserves are always rejected with 410 Gone.
 */
export function decideExchangeReserve(
  _snapshot: ExchangeReserveSnapshot,
  _now: Date,
): ExchangeReserveDecision {
  void _snapshot;
  void _now;
  return exchangeReserveReject(
    "exchange_sunset",
    410,
    LEGACY_EXCHANGE_SUNSET_MESSAGE,
  );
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
