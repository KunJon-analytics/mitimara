import { addDays } from "date-fns";

import { survivalEscrowConfig, treeLogicConfig } from "@/config/rules";
import { floorToStroops, STROOP_SCALE } from "@/lib/payments/rules/u2a";

import { calculateDistance } from "../utils";

export type SurvivalTrancheStage =
  | "PLANTING"
  | "SURVIVAL_90D"
  | "SURVIVAL_365D";

export type LocalBountyMode = "QUICK_PLANTING" | "SURVIVAL_ESCROW";

export type WithinEventParams = {
  userLng: number;
  userLat: number;
  eventLng: number;
  eventLat: number;
  eventRadius: number;
};

export type GetUserRewardsParams = {
  bountyRewards: {
    treesPlanted: number;
    treesVerified: number;
  }[];
  totalBounty: number;
  bountyClaimed: number;
  endDate: Date;
  userTreesPlanted: number;
  userTreesVerified: number;
  now?: Date;
};

export const isWithinEvent = (params: WithinEventParams) => {
  const distanceFromEventCenter = calculateDistance(
    params.eventLat,
    params.eventLng,
    params.userLat,
    params.userLng,
  );

  const distanceFromEvent =
    distanceFromEventCenter > params.eventRadius
      ? distanceFromEventCenter - params.eventRadius
      : 0;

  const withinEvent = distanceFromEvent === 0;

  const data = { distanceFromEventCenter, distanceFromEvent, withinEvent };
  return data;
};

export const getWeightedShares = ({
  treesPlanted,
  treesVerified,
}: {
  treesPlanted: number;
  treesVerified: number;
}): number =>
  treesPlanted * treeLogicConfig.planterRewardFactor +
  treesVerified * treeLogicConfig.verifierRewardFactor;

/**
 * Computes a SURVIVAL_ESCROW tranche budget from the gross bounty total.
 *
 * `LocalBounty.bountyClaimed` is already seeded with the floored deposit tax
 * on funding, so the remaining escrow is `totalBounty - tax` (never
 * `totalBounty - 2 * tax`).
 *
 * - PLANTING: 30% of net escrow
 * - SURVIVAL_90D: 35% of net escrow
 * - SURVIVAL_365D: residual remainder so all three tranches sum stroop-exactly
 *   to net escrow
 */
export function getTrancheBudgetPi(
  totalBounty: number,
  taxRate: number,
  stage: SurvivalTrancheStage,
): number {
  const tax = floorToStroops(totalBounty * taxRate);
  const netEscrowPi = floorToStroops(totalBounty - tax);
  if (!Number.isFinite(netEscrowPi) || netEscrowPi <= 0) {
    return 0;
  }

  const planting = floorToStroops(
    netEscrowPi * survivalEscrowConfig.trancheFractions.PLANTING,
  );
  const survival90 = floorToStroops(
    netEscrowPi * survivalEscrowConfig.trancheFractions.SURVIVAL_90D,
  );

  switch (stage) {
    case "PLANTING":
      return planting;
    case "SURVIVAL_90D":
      return survival90;
    case "SURVIVAL_365D": {
      const netStroops = Math.round(netEscrowPi * STROOP_SCALE);
      const plantingStroops = Math.round(planting * STROOP_SCALE);
      const survival90Stroops = Math.round(survival90 * STROOP_SCALE);
      const remainingStroops = Math.max(
        0,
        netStroops - plantingStroops - survival90Stroops,
      );
      return remainingStroops / STROOP_SCALE;
    }
  }
}

export function getTrancheUnlockDate(
  endDate: Date,
  stage: SurvivalTrancheStage,
): Date {
  switch (stage) {
    case "PLANTING":
      return new Date(endDate.getTime());
    case "SURVIVAL_90D":
      return addDays(endDate, survivalEscrowConfig.day90UnlockOffsetDays);
    case "SURVIVAL_365D":
      return addDays(endDate, survivalEscrowConfig.day365UnlockOffsetDays);
  }
}

export const getUserRewards = ({
  bountyClaimed,
  bountyRewards,
  endDate,
  totalBounty,
  userTreesPlanted,
  userTreesVerified,
  now = new Date(),
}: GetUserRewardsParams): number => {
  if (endDate.getTime() > now.getTime()) {
    return 0;
  }

  const unclaimedPi = totalBounty - bountyClaimed;
  if (unclaimedPi <= 0) {
    return 0;
  }

  const totalShares = bountyRewards.reduce(
    (total, current) => total + getWeightedShares(current),
    0,
  );
  if (totalShares === 0) {
    return 0;
  }

  const userShares = getWeightedShares({
    treesPlanted: userTreesPlanted,
    treesVerified: userTreesVerified,
  });
  if (userShares === 0) {
    return 0;
  }

  const huntRate = unclaimedPi / totalShares;
  return huntRate * userShares;
};
