import { addDays } from "date-fns";

import {
  localBountyLogicConfig,
  operationalPointsConfig,
} from "@/config/rules";
import type { TrustTier } from "@/generated/prisma/enums";
import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
  getWeightedShares,
  type LocalBountyMode,
  type SurvivalTrancheStage,
} from "@/lib/local-bounty/utils";
import {
  decideSurvivalTrancheClaim,
  floorToStroops,
  PENDING_STAGE_TREES_MESSAGE,
  STROOP_SCALE,
} from "@/lib/payments/rules";

const DAY_MS = 24 * 60 * 60 * 1000;

export type TrancheRewardStatus =
  | "CLAIMABLE"
  | "LOCKED"
  | "SWEPT"
  | "CLAIMED"
  | "UNAVAILABLE";

export type TrancheStageRewardRecord = Readonly<{
  userId: string;
  stage: SurvivalTrancheStage;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount: number | null;
}>;

export type TrancheRewardInput = Readonly<{
  reward: Readonly<{
    id: string;
    localBountyId: string;
    userId: string;
    stage: SurvivalTrancheStage;
    treesPlanted: number;
    treesVerified: number;
    isClaimed: boolean;
    claimedAmount: number | null;
    pendingStageTrees?: number;
  }>;
  bounty: Readonly<{
    id: string;
    title: string;
    endDate: Date;
    totalBounty: number;
    bountyClaimed: number;
    mode: LocalBountyMode;
    paymentId: string | null;
    survival90SweptAt: Date | null;
    survival365SweptAt: Date | null;
    taxRateApplied?: number;
    trancheRewards: readonly TrancheStageRewardRecord[];
  }>;
  caller: Readonly<{ id: string; uid: string }>;
  now: Date;
}>;

export type TrancheRewardSummary = Readonly<{
  id: string;
  localBountyId: string;
  stage: SurvivalTrancheStage;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount: number | null;
  bountyTitle: string;
  endDate: Date;
  totalBounty: number;
  bountyClaimed: number;
  mode: LocalBountyMode;
  paymentId: string | null;
  survival90SweptAt: Date | null;
  survival365SweptAt: Date | null;
  unlockDate: Date;
  trancheBudgetPi: number;
  estimatedAmountPi: number;
  status: TrancheRewardStatus;
  claimable: boolean;
  reason: string | null;
}>;

function toStroopInteger(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  return Math.round(floorToStroops(amount) * STROOP_SCALE);
}

function isSweptTranche(
  stage: SurvivalTrancheStage,
  bounty: TrancheRewardInput["bounty"],
): boolean {
  if (stage === "SURVIVAL_90D") {
    return bounty.survival90SweptAt !== null;
  }
  if (stage === "SURVIVAL_365D") {
    return bounty.survival365SweptAt !== null;
  }
  return false;
}

function estimateTrancheAmountPi(input: {
  reward: TrancheRewardInput["reward"];
  bounty: TrancheRewardInput["bounty"];
  stageRewards: readonly TrancheStageRewardRecord[];
  trancheBudgetPi: number;
}): number {
  const { reward, bounty, stageRewards, trancheBudgetPi } = input;
  if (reward.isClaimed && reward.claimedAmount !== null) {
    return floorToStroops(reward.claimedAmount);
  }

  const totalStageShares = stageRewards.reduce((total, row) => {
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
    return 0;
  }

  let claimedStageStroops = 0;
  for (const row of stageRewards) {
    if (row.isClaimed) {
      claimedStageStroops += toStroopInteger(row.claimedAmount ?? 0);
    }
  }
  const unclaimedTrancheBudget = floorToStroops(
    trancheBudgetPi - claimedStageStroops / STROOP_SCALE,
  );
  const remainingBounty = floorToStroops(
    bounty.totalBounty - bounty.bountyClaimed,
  );
  const rawAmount = floorToStroops(
    trancheBudgetPi * (userShares / totalStageShares),
  );
  return Math.min(
    rawAmount,
    Math.max(0, unclaimedTrancheBudget),
    Math.max(0, remainingBounty),
  );
}

export function buildTrancheRewardSummary(
  input: TrancheRewardInput,
): TrancheRewardSummary {
  const { reward, bounty, caller, now } = input;
  const stage = reward.stage;
  const stageRewards = bounty.trancheRewards.filter(
    (row) => row.stage === stage,
  );
  const unlockDate = getTrancheUnlockDate(bounty.endDate, stage);
  const taxRate = bounty.taxRateApplied ?? localBountyLogicConfig.tax;
  const trancheBudgetPi = getTrancheBudgetPi(
    bounty.totalBounty,
    taxRate,
    stage,
  );

  const decision = decideSurvivalTrancheClaim(
    {
      reward: {
        id: reward.id,
        userId: reward.userId,
        uid: caller.uid,
        stage,
        isClaimed: reward.isClaimed,
        treesPlanted: reward.treesPlanted,
        treesVerified: reward.treesVerified,
        claimedAmount: reward.claimedAmount,
        bounty: {
          id: bounty.id,
          totalBounty: bounty.totalBounty,
          bountyClaimed: bounty.bountyClaimed,
          paymentId: bounty.paymentId,
          mode: bounty.mode,
          endDate: bounty.endDate,
          pendingStageTrees: reward.pendingStageTrees ?? 0,
          survival90SweptAt: bounty.survival90SweptAt,
          survival365SweptAt: bounty.survival365SweptAt,
          taxRateApplied: taxRate,
          stageRewards,
        },
      },
    },
    caller.id,
    now,
  );

  const estimatedAmountPi =
    decision.action === "claim"
      ? floorToStroops(decision.amount)
      : estimateTrancheAmountPi({
          reward,
          bounty,
          stageRewards,
          trancheBudgetPi,
        });

  const pendingFinalityHold =
    !reward.isClaimed &&
    !isSweptTranche(stage, bounty) &&
    decision.action === "reject" &&
    decision.message === PENDING_STAGE_TREES_MESSAGE;

  let status: TrancheRewardStatus;
  if (reward.isClaimed) {
    status = "CLAIMED";
  } else if (isSweptTranche(stage, bounty)) {
    status = "SWEPT";
  } else if (decision.action === "claim") {
    status = "CLAIMABLE";
  } else if (pendingFinalityHold) {
    status = "LOCKED";
  } else if (now.getTime() < unlockDate.getTime()) {
    status = "LOCKED";
  } else {
    status = "UNAVAILABLE";
  }

  return {
    id: reward.id,
    localBountyId: reward.localBountyId,
    stage,
    treesPlanted: reward.treesPlanted,
    treesVerified: reward.treesVerified,
    isClaimed: reward.isClaimed,
    claimedAmount: reward.claimedAmount,
    bountyTitle: bounty.title,
    endDate: bounty.endDate,
    totalBounty: bounty.totalBounty,
    bountyClaimed: bounty.bountyClaimed,
    mode: bounty.mode,
    paymentId: bounty.paymentId,
    survival90SweptAt: bounty.survival90SweptAt,
    survival365SweptAt: bounty.survival365SweptAt,
    unlockDate,
    trancheBudgetPi,
    estimatedAmountPi,
    status,
    claimable: decision.action === "claim",
    reason: pendingFinalityHold
      ? PENDING_STAGE_TREES_MESSAGE
      : decision.action === "reject"
        ? decision.message
        : null,
  };
}

export type OperationalRefillStatus = Readonly<{
  eligible: boolean;
  reason: string | null;
  nextEligibleAt: Date | null;
}>;

export function buildOperationalRefillStatus(input: {
  points: number;
  trustTier: TrustTier;
  pendingTrees: number;
  lastOperationalRefillAt: Date | null;
  now: Date;
}): OperationalRefillStatus {
  const { points, trustTier, pendingTrees, lastOperationalRefillAt, now } =
    input;
  const amount = operationalPointsConfig.rescueRefillAmount;

  if (trustTier === "RESTRICTED") {
    return {
      eligible: false,
      reason: "Restricted accounts cannot claim operational refills",
      nextEligibleAt: null,
    };
  }
  if (points >= amount) {
    return {
      eligible: false,
      reason: `Operational refill is only available below ${amount} points`,
      nextEligibleAt: null,
    };
  }
  if (pendingTrees > 0) {
    return {
      eligible: false,
      reason:
        "Finish or archive pending trees before claiming an operational refill",
      nextEligibleAt: null,
    };
  }

  const cooldownMs =
    operationalPointsConfig.rescueRefillCooldownDays * DAY_MS;
  if (
    lastOperationalRefillAt !== null &&
    now.getTime() - lastOperationalRefillAt.getTime() < cooldownMs
  ) {
    return {
      eligible: false,
      reason: "Operational refill cooldown is still active",
      nextEligibleAt: addDays(
        lastOperationalRefillAt,
        operationalPointsConfig.rescueRefillCooldownDays,
      ),
    };
  }

  return { eligible: true, reason: null, nextEligibleAt: null };
}
