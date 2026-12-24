import type {
  LocalBountyLogicConfig,
  SubscriptionConfig,
  TreeLogicConfig,
} from "@/types/config";

export const subscriptionConfig: Readonly<SubscriptionConfig> = Object.freeze({
  userPointsPerPi: 100,
  fee: 1,
  treesPlantedPerPi: 9,
});

export const treeLogicConfig: Readonly<TreeLogicConfig> = Object.freeze({
  maxNoOfTreeEvidences: 2,
  maxNoOfTreeVerifications: 3,
  maxVerifierDistance: 2,
  minPlanterPoints: 5,
  minVerifierPoints: 3,
  planterRewardFactor: 6,
  verifierRewardFactor: 2,
});

export const localBountyLogicConfig: Readonly<LocalBountyLogicConfig> =
  Object.freeze({
    minCreatorPoints: 5,
    tax: 10 / 100,
  });

export const STARTER_POINTS = 10;

export const MONTHS_BEFORE_TREES_ARCHIVE = 3;

export const MIN_POLICING_POINTS = 1;

export const POLICING_REWARDS = 2 * MIN_POLICING_POINTS;

export const REWARD_COOLDOWN_DAYS = 28;

export const TREE_RECOMMENDATION_COST = 2;

export function getVerificationQuorum(maxVerifications: number): number {
  if (!Number.isInteger(maxVerifications) || maxVerifications < 1) {
    throw new RangeError(
      `maxVerifications must be a positive integer, received ${maxVerifications}`,
    );
  }

  return Math.floor(maxVerifications / 2) + 1;
}

export const CUTOFF_VERIFICATIONS = getVerificationQuorum(
  treeLogicConfig.maxNoOfTreeVerifications,
);

export const MIN_EXCHANGE_POINTS =
  subscriptionConfig.userPointsPerPi + STARTER_POINTS;

export const PLANTER_ECOSYSTEM_REWARD =
  treeLogicConfig.minPlanterPoints * treeLogicConfig.planterRewardFactor;

export const VERIFIER_ECOSYSTEM_REWARD =
  treeLogicConfig.minVerifierPoints * treeLogicConfig.verifierRewardFactor;
