export type SiteConfig = {
  name: string;
  description: string;
  admin: { email: string; name: string };
  links: {
    twitter: string;
    github: string;
    telegram: string;
  };
};

export type SubscriptionConfig = {
  userPointsPerPi: number;
  fee: number;
};

export type TreeLogicConfig = {
  maxNoOfTreeEvidences: number;
  maxNoOfTreeVerifications: number;
  minPlanterPoints: number;
  minVerifierPoints: number;
  maxVerifierDistance: number;
  planterRewardFactor: number;
  verifierRewardFactor: number;
};

export type LocalBountyLogicConfig = {
  minCreatorPoints: number;
  minCreatorTrustScore: number;
  tax: number;
  maxActiveQuickPlantingPer30d: number;
  quickPlantingWindowDays: number;
};

export type TrustTierName =
  | "RESTRICTED"
  | "SEEDLING"
  | "PLANTER"
  | "STEWARD"
  | "GUARDIAN";

export type MilestoneStageName =
  | "PLANTING"
  | "SURVIVAL_90D"
  | "SURVIVAL_365D";

export type VerificationV2Config = {
  maxPhysicalVerifyMeters: number;
  adaptiveMaxPhysicalVerifyMeters: number;
  adaptiveGpsAccuracyThresholdMeters: number;
  minTreeSpacingMeters: number;
  sparseAreaVerifierRadiusMeters: number;
  maxTravelSpeedKmh: number;
  maxExifDistanceMeters: number;
  maxExifAgeHours: number;
  maxCaptureSkewMinutes: number;
  phashDuplicateMaxDistance: number;
  phashVerifierMinDistance: number;
  localVerificationWindowDays: number;
  juryQuorumMaxVerifications: number;
  juryAssignmentTtlMinutes: number;
  honeypotRate: number;
  honeypotSuspensionThreshold: number;
  honeypotSuspensionDays: number;
  maxPairwiseVerifications30d: number;
  aiRejectConfidenceThreshold: number;
  aiRejectGraceHours: number;
  aiScreenMaxAttempts: number;
  aiScreenTimeoutMs: number;
  unresolvedJuryExpiryDays: number;
  disputePanelSize: number;
  disputePanelTimeoutHours: number;
  highValueBountyAdminThresholdPi: number;
  collusionClusterMinSize: number;
  collusionClusterMaxSize: number;
  collusionClusterInternalRatio: number;
  collusionClusterFlagDays: number;
  collusionFlaggedHoneypotRate: number;
  collusionFlaggedJuryRouteRate: number;
};

export type SurvivalWindowConfig = {
  day90OpenDays: number;
  day90CloseDays: number;
  day365OpenDays: number;
  day365CloseDays: number;
};

export type MilestoneWeights = Record<MilestoneStageName, number>;

export type R1BridgePoints = {
  planting: number;
  survival90d: number;
  survival365d: number;
  localVerify: number;
  juryVerify: number;
};

export type EpochPoolName = "WORK" | "POLICING" | "REFERRAL";

export type EpochEconomyConfig = {
  epochDurationDays: number;
  potReleaseFraction: number;
  minActivePotPi: number;
  minClaimPi: number;
  claimExpiryDays: number;
  claimReconcileGraceMinutes: number;
  workConcentrationCap: number;
  workConcentrationMinEarners: number;
  maxPiPerShare: Record<EpochPoolName, number>;
};

export type EpochShareWeights = {
  planting: number;
  survival90d: number;
  survival365d: number;
  localVerifyPlanting: number;
  localVerifySurvival: number;
  /** Legacy alias kept for compatibility with pre-Phase-2 snapshots/callers. */
  localVerify: number;
  juryVerify: number;
  honeypotPass: number;
  policingReport: number;
  disputePanel: number;
  referralActivate: number;
  referral90d: number;
};

export type OperationalPointsConfig = {
  plantingRefill: number;
  verifyRefill: number;
  activitySoftCap: number;
  rescueRefillAmount: number;
  rescueRefillCooldownDays: number;
  supporterDurationDays: number;
  supporterFreeAiRecs: number;
};

export type SurvivalEscrowConfig = {
  defaultMinPi: number;
  trancheFractions: Record<MilestoneStageName, number>;
  day90UnlockOffsetDays: number;
  day365UnlockOffsetDays: number;
  maxRolloverCycles: number;
  minRolloverPi: number;
  minRolloverWindowDays: number;
  maxRolloverWindowDays: number;
};

export type AdRewardConfig = {
  pointsPerRewardedAd: number;
  freeAiRecsPerRewardedAd: number;
  maxRewardedAdsPerUtcDay: number;
  epochSharesGranted: number;
  policingPointsGranted: number;
};

export type AdoptionConfig = {
  treeMinPi: number;
  treeMaxPi: number;
  treePresetPi: readonly number[];
  treePotFraction: number;
  treeEscrowFraction: number;
  hexMinPi: number;
  hexMaxPi: number;
  hexPresetPi: readonly number[];
  hexPotFraction: number;
  maxDedicationLength: number;
};

export type GroveConfig = {
  minCreatorTrustScore: number;
  creationFeePi: number;
  minPlantingTarget: number;
  maxPlantingTarget: number;
  maxH3Cells: number;
  slugMinLength: number;
  slugMaxLength: number;
  reservedSlugs: readonly string[];
};

export type TrustTierRule = {
  minScore: number;
  maxScore: number;
  stakeMultiplier: number;
  dailyPlantCap: number;
  minAccurateVerifications: number;
  minAccuracy: number;
  minAccountAgeDays: number;
};

export type TrustTierConfig = {
  defaultScore: number;
  minScore: number;
  maxScore: number;
  tiers: Record<TrustTierName, TrustTierRule>;
  baseStakes: {
    PLANTING: number;
    SURVIVAL_90D: number;
    SURVIVAL_365D: number;
    LOCAL_VERIFY: number;
    JURY_VERIFY: number;
  };
  deltas: {
    planterAuthentic: Record<MilestoneStageName, number>;
    verificationMatch: number;
    verificationMiss: number;
    honeypotPass: number;
    honeypotFail: number;
    milestoneFakePlanter: number;
    milestoneFakeColludingVerifier: number;
    reportUpheldReporter: number;
    reportDeclinedReporter: number;
  };
};
