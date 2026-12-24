import { treeLogicConfig } from "@/config/rules";
import { calculateDistance } from "../utils";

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

const getWeightedShares = ({
  treesPlanted,
  treesVerified,
}: {
  treesPlanted: number;
  treesVerified: number;
}): number =>
  treesPlanted * treeLogicConfig.planterRewardFactor +
  treesVerified * treeLogicConfig.verifierRewardFactor;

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
