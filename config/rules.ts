import { MAX_BOUNTY_H3_CELLS } from "@/lib/geo/h3";
import type {
  AdRewardConfig,
  AdoptionConfig,
  EpochEconomyConfig,
  EpochShareWeights,
  GroveConfig,
  LocalBountyLogicConfig,
  MilestoneStageName,
  MilestoneWeights,
  OperationalPointsConfig,
  R1BridgePoints,
  SubscriptionConfig,
  SurvivalEscrowConfig,
  SurvivalWindowConfig,
  TreeLogicConfig,
  TrustTierConfig,
  VerificationV2Config,
} from "@/types/config";

export const subscriptionConfig: Readonly<SubscriptionConfig> = Object.freeze({
  userPointsPerPi: 100,
  fee: 1,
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
    minCreatorTrustScore: 40,
    tax: 0.1,
    maxActiveQuickPlantingPer30d: 1,
    quickPlantingWindowDays: 30,
  });

export const MAX_LOCAL_BOUNTY_PI = 100_000;

export const STARTER_POINTS = 10;

export const MONTHS_BEFORE_TREES_ARCHIVE = 3;

export const MIN_POLICING_POINTS = 1;

export const POLICING_REWARDS = 2 * MIN_POLICING_POINTS;

export const REWARD_COOLDOWN_DAYS = 28;

export const TREE_RECOMMENDATION_COST = 2;

export const MAX_ADMIN_ECOSYSTEM_ADJUSTMENT = 500;

export const MAX_ADMIN_POLICING_ADJUSTMENT = 50;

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

export const verificationV2Config: Readonly<VerificationV2Config> =
  Object.freeze({
    maxPhysicalVerifyMeters: 50,
    adaptiveMaxPhysicalVerifyMeters: 100,
    adaptiveGpsAccuracyThresholdMeters: 25,
    minTreeSpacingMeters: 2.5,
    sparseAreaVerifierRadiusMeters: 2000,
    maxTravelSpeedKmh: 200,
    maxExifDistanceMeters: 250,
    maxExifAgeHours: 24,
    maxCaptureSkewMinutes: 15,
    phashDuplicateMaxDistance: 6,
    phashVerifierMinDistance: 10,
    localVerificationWindowDays: 7,
    juryQuorumMaxVerifications: 5,
    juryAssignmentTtlMinutes: 20,
    honeypotRate: 0.1,
    honeypotSuspensionThreshold: 2,
    honeypotSuspensionDays: 30,
    maxPairwiseVerifications30d: 3,
    aiRejectConfidenceThreshold: 0.85,
    aiRejectGraceHours: 48,
    aiScreenMaxAttempts: 3,
    aiScreenTimeoutMs: 25_000,
    unresolvedJuryExpiryDays: 90,
    disputePanelSize: 3,
    disputePanelTimeoutHours: 72,
    highValueBountyAdminThresholdPi: 5,
    collusionClusterMinSize: 3,
    collusionClusterMaxSize: 10,
    collusionClusterInternalRatio: 0.7,
    collusionClusterFlagDays: 30,
    collusionFlaggedHoneypotRate: 0.2,
    collusionFlaggedJuryRouteRate: 0.5,
  });

export const survivalWindowConfig: Readonly<SurvivalWindowConfig> =
  Object.freeze({
    day90OpenDays: 75,
    day90CloseDays: 120,
    day365OpenDays: 335,
    day365CloseDays: 410,
  });

export const milestoneWeights: Readonly<MilestoneWeights> = Object.freeze({
  PLANTING: 0.3,
  SURVIVAL_90D: 0.35,
  SURVIVAL_365D: 0.35,
});

export const r1BridgePoints: Readonly<R1BridgePoints> = Object.freeze({
  planting: 10,
  survival90d: 10,
  survival365d: 10,
  localVerify: 6,
  juryVerify: 4,
});

export const epochEconomyConfig: Readonly<EpochEconomyConfig> = Object.freeze({
  epochDurationDays: 28,
  potReleaseFraction: 0.25,
  minActivePotPi: 0.4,
  minClaimPi: 0.01,
  claimExpiryDays: 90,
  claimReconcileGraceMinutes: 15,
  workConcentrationCap: 0.1,
  workConcentrationMinEarners: 10,
  maxPiPerShare: Object.freeze({
    WORK: 0.005,
    POLICING: 0.02,
    REFERRAL: 0.01,
  }),
});

export const epochShareWeights: Readonly<EpochShareWeights> = Object.freeze({
  planting: 30,
  survival90d: 35,
  survival365d: 35,
  localVerifyPlanting: 10,
  localVerifySurvival: 12,
  localVerify: 10,
  juryVerify: 1,
  honeypotPass: 3,
  policingReport: 10,
  disputePanel: 3,
  referralActivate: 10,
  referral90d: 5,
});

export function getLocalVerifyShareWeight(
  stage: MilestoneStageName,
  weights?: Pick<
    EpochShareWeights,
    "localVerifyPlanting" | "localVerifySurvival" | "localVerify"
  >,
): number {
  if (stage === "PLANTING") {
    return (
      weights?.localVerifyPlanting ??
      weights?.localVerify ??
      epochShareWeights.localVerifyPlanting
    );
  }

  return (
    weights?.localVerifySurvival ??
    weights?.localVerify ??
    epochShareWeights.localVerifySurvival
  );
}

export const operationalPointsConfig: Readonly<OperationalPointsConfig> =
  Object.freeze({
    plantingRefill: 5,
    verifyRefill: 1,
    activitySoftCap: 500,
    rescueRefillAmount: 5,
    rescueRefillCooldownDays: 30,
    supporterDurationDays: 30,
    supporterFreeAiRecs: 3,
  });

export const survivalEscrowConfig: Readonly<SurvivalEscrowConfig> =
  Object.freeze({
    defaultMinPi: 10,
    trancheFractions: Object.freeze({
      PLANTING: 0.3,
      SURVIVAL_90D: 0.35,
      SURVIVAL_365D: 0.35,
    }),
    day90UnlockOffsetDays: 120,
    day365UnlockOffsetDays: 410,
    maxRolloverCycles: 2,
    minRolloverPi: 1,
    minRolloverWindowDays: 14,
    maxRolloverWindowDays: 90,
  });

export const adRewardConfig: Readonly<AdRewardConfig> = Object.freeze({
  pointsPerRewardedAd: 2,
  freeAiRecsPerRewardedAd: 1,
  maxRewardedAdsPerUtcDay: 3,
  epochSharesGranted: 0,
  policingPointsGranted: 0,
});

export const adoptionConfig: Readonly<AdoptionConfig> = Object.freeze({
  treeMinPi: 1,
  treeMaxPi: 5,
  treePresetPi: Object.freeze([1, 2, 5]),
  treePotFraction: 0.1,
  treeEscrowFraction: 0.9,
  hexMinPi: 5,
  hexMaxPi: 20,
  hexPresetPi: Object.freeze([5, 10, 20]),
  hexPotFraction: 1.0,
  maxDedicationLength: 160,
});

export const groveConfig: Readonly<GroveConfig> = Object.freeze({
  minCreatorTrustScore: 40,
  creationFeePi: 0,
  minPlantingTarget: 1,
  maxPlantingTarget: 100_000,
  maxH3Cells: MAX_BOUNTY_H3_CELLS,
  slugMinLength: 3,
  slugMaxLength: 64,
  reservedSlugs: Object.freeze([
    "create",
    "new",
    "edit",
    "admin",
    "api",
    "embed",
    "app",
  ]),
});

export const trustTierConfig: Readonly<TrustTierConfig> = Object.freeze({
  defaultScore: 40,
  minScore: 0,
  maxScore: 100,
  tiers: Object.freeze({
    RESTRICTED: Object.freeze({
      minScore: 0,
      maxScore: 24,
      stakeMultiplier: 2.0,
      dailyPlantCap: 1,
      minAccurateVerifications: 0,
      minAccuracy: 0,
      minAccountAgeDays: 0,
    }),
    SEEDLING: Object.freeze({
      minScore: 25,
      maxScore: 49,
      stakeMultiplier: 1.0,
      dailyPlantCap: 3,
      minAccurateVerifications: 0,
      minAccuracy: 0,
      minAccountAgeDays: 0,
    }),
    PLANTER: Object.freeze({
      minScore: 50,
      maxScore: 74,
      stakeMultiplier: 1.0,
      dailyPlantCap: 5,
      minAccurateVerifications: 0,
      minAccuracy: 0,
      minAccountAgeDays: 0,
    }),
    STEWARD: Object.freeze({
      minScore: 75,
      maxScore: 89,
      stakeMultiplier: 0.6,
      dailyPlantCap: 10,
      minAccurateVerifications: 5,
      minAccuracy: 0.85,
      minAccountAgeDays: 14,
    }),
    GUARDIAN: Object.freeze({
      minScore: 90,
      maxScore: 100,
      stakeMultiplier: 0.4,
      dailyPlantCap: 20,
      minAccurateVerifications: 15,
      minAccuracy: 0.92,
      minAccountAgeDays: 30,
    }),
  }),
  baseStakes: Object.freeze({
    PLANTING: 5,
    SURVIVAL_90D: 0,
    SURVIVAL_365D: 0,
    LOCAL_VERIFY: 3,
    JURY_VERIFY: 2,
  }),
  deltas: Object.freeze({
    planterAuthentic: Object.freeze({
      PLANTING: 4,
      SURVIVAL_90D: 6,
      SURVIVAL_365D: 8,
    }),
    verificationMatch: 2,
    verificationMiss: -5,
    honeypotPass: 3,
    honeypotFail: -15,
    milestoneFakePlanter: -25,
    milestoneFakeColludingVerifier: -12,
    reportUpheldReporter: 6,
    reportDeclinedReporter: -6,
  }),
});
