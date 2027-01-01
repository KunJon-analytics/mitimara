import { describe, expect, it } from "vitest";

import {
  CUTOFF_VERIFICATIONS,
  MAX_ADMIN_ECOSYSTEM_ADJUSTMENT,
  MAX_ADMIN_POLICING_ADJUSTMENT,
  MIN_EXCHANGE_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  VERIFIER_ECOSYSTEM_REWARD,
  epochEconomyConfig,
  epochShareWeights,
  getLocalVerifyShareWeight,
  getVerificationQuorum,
  localBountyLogicConfig,
  milestoneWeights,
  operationalPointsConfig,
  r1BridgePoints,
  subscriptionConfig,
  survivalEscrowConfig,
  survivalWindowConfig,
  treeLogicConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";

describe("getVerificationQuorum", () => {
  it("returns a strict majority for odd and even verification caps", () => {
    expect(getVerificationQuorum(1)).toBe(1);
    expect(getVerificationQuorum(2)).toBe(2);
    expect(getVerificationQuorum(3)).toBe(2);
    expect(getVerificationQuorum(4)).toBe(3);
    expect(getVerificationQuorum(5)).toBe(3);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "throws RangeError for invalid maxVerifications %s",
    (invalid) => {
      expect(() => getVerificationQuorum(invalid)).toThrow(RangeError);
    },
  );
});

describe("derived domain constants", () => {
  it("computes derived values from the frozen configs", () => {
    expect(CUTOFF_VERIFICATIONS).toBe(2);
    expect(POLICING_REWARDS).toBe(2);
    expect(MIN_EXCHANGE_POINTS).toBe(110);
    expect(PLANTER_ECOSYSTEM_REWARD).toBe(30);
    expect(VERIFIER_ECOSYSTEM_REWARD).toBe(6);
  });
});

describe("frozen config objects", () => {
  it("freezes every config object", () => {
    expect(Object.isFrozen(subscriptionConfig)).toBe(true);
    expect(Object.isFrozen(treeLogicConfig)).toBe(true);
    expect(Object.isFrozen(localBountyLogicConfig)).toBe(true);
  });
});

describe("Release 1 v2 rules config", () => {
  it("sums milestone weights to 1.00 and preserves strict-majority quorums", () => {
    expect(
      milestoneWeights.PLANTING +
        milestoneWeights.SURVIVAL_90D +
        milestoneWeights.SURVIVAL_365D,
    ).toBeCloseTo(1, 10);
    expect(
      getVerificationQuorum(verificationV2Config.juryQuorumMaxVerifications),
    ).toBe(3);
  });

  it("pins spec constants for GPS, pHash, survival windows, bridge points, and trust tiers", () => {
    expect(verificationV2Config.maxPhysicalVerifyMeters).toBe(50);
    expect(verificationV2Config.phashDuplicateMaxDistance).toBe(6);
    expect(verificationV2Config.phashVerifierMinDistance).toBe(10);
    expect(verificationV2Config.maxPairwiseVerifications30d).toBe(3);
    expect(verificationV2Config.highValueBountyAdminThresholdPi).toBe(5);
    expect(survivalWindowConfig).toEqual({
      day90OpenDays: 75,
      day90CloseDays: 120,
      day365OpenDays: 335,
      day365CloseDays: 410,
    });
    expect(
      r1BridgePoints.planting +
        r1BridgePoints.survival90d +
        r1BridgePoints.survival365d,
    ).toBe(30);
    expect(trustTierConfig.defaultScore).toBe(40);
    expect(trustTierConfig.tiers.STEWARD.stakeMultiplier).toBe(0.6);
    expect(trustTierConfig.tiers.GUARDIAN.dailyPlantCap).toBe(20);
  });
});

describe("Release 2 epoch economy and survival escrow rules config", () => {
  it("pins epoch budget, pool, and payout constants", () => {
    expect(epochEconomyConfig.epochDurationDays).toBe(28);
    expect(epochEconomyConfig.potReleaseFraction).toBe(0.25);
    expect(epochEconomyConfig.minActivePotPi).toBe(0.4);
    expect(epochEconomyConfig.minClaimPi).toBe(0.01);
    expect(epochEconomyConfig.claimExpiryDays).toBe(90);
    expect(epochEconomyConfig.claimReconcileGraceMinutes).toBe(15);
    expect(epochEconomyConfig.workConcentrationCap).toBe(0.1);
    expect(epochEconomyConfig.workConcentrationMinEarners).toBe(10);
    expect(epochEconomyConfig.maxPiPerShare).toEqual({
      WORK: 0.005,
      POLICING: 0.02,
      REFERRAL: 0.01,
    });
    expect(Object.isFrozen(epochEconomyConfig)).toBe(true);
    expect(Object.isFrozen(epochEconomyConfig.maxPiPerShare)).toBe(true);
  });

  it("pins published epoch share weights and 100-share tree total", () => {
    expect(epochShareWeights.planting).toBe(30);
    expect(epochShareWeights.survival90d).toBe(35);
    expect(epochShareWeights.survival365d).toBe(35);
    expect(epochShareWeights.localVerifyPlanting).toBe(10);
    expect(epochShareWeights.localVerifySurvival).toBe(12);
    expect(epochShareWeights.localVerify).toBe(10);
    expect(epochShareWeights.juryVerify).toBe(1);
    expect(epochShareWeights.honeypotPass).toBe(3);
    expect(epochShareWeights.policingReport).toBe(10);
    expect(epochShareWeights.disputePanel).toBe(3);
    expect(epochShareWeights.referralActivate).toBe(10);
    expect(epochShareWeights.referral90d).toBe(5);
    expect(
      epochShareWeights.planting +
        epochShareWeights.survival90d +
        epochShareWeights.survival365d,
    ).toBe(100);
    expect(Object.isFrozen(epochShareWeights)).toBe(true);
  });

  it("resolves stage-specific local verify share weights with snapshot override support", () => {
    expect(getLocalVerifyShareWeight("PLANTING")).toBe(10);
    expect(getLocalVerifyShareWeight("SURVIVAL_90D")).toBe(12);
    expect(getLocalVerifyShareWeight("SURVIVAL_365D")).toBe(12);

    const legacySnapshotWeights = {
      localVerifyPlanting: 8,
      localVerifySurvival: 9,
      localVerify: 8,
    };
    expect(
      getLocalVerifyShareWeight("PLANTING", legacySnapshotWeights),
    ).toBe(8);
    expect(
      getLocalVerifyShareWeight("SURVIVAL_90D", legacySnapshotWeights),
    ).toBe(9);
    expect(
      getLocalVerifyShareWeight("SURVIVAL_365D", legacySnapshotWeights),
    ).toBe(9);
    expect(
      getLocalVerifyShareWeight("SURVIVAL_365D", {
        localVerifyPlanting: 8,
        localVerifySurvival: 12,
        localVerify: 8,
      }),
    ).toBe(12);
  });

  it("pins operational refill and supporter constants", () => {
    expect(operationalPointsConfig).toEqual({
      plantingRefill: 5,
      verifyRefill: 1,
      activitySoftCap: 500,
      rescueRefillAmount: 5,
      rescueRefillCooldownDays: 30,
      supporterDurationDays: 30,
      supporterFreeAiRecs: 3,
    });
    expect(Object.isFrozen(operationalPointsConfig)).toBe(true);
  });

  it("pins admin point adjustment caps", () => {
    expect(MAX_ADMIN_ECOSYSTEM_ADJUSTMENT).toBe(500);
    expect(MAX_ADMIN_POLICING_ADJUSTMENT).toBe(50);
  });

  it("pins survival escrow tranche fractions and unlock offsets", () => {
    expect(survivalEscrowConfig.defaultMinPi).toBe(10);
    expect(survivalEscrowConfig.trancheFractions).toEqual({
      PLANTING: 0.3,
      SURVIVAL_90D: 0.35,
      SURVIVAL_365D: 0.35,
    });
    expect(
      survivalEscrowConfig.trancheFractions.PLANTING +
        survivalEscrowConfig.trancheFractions.SURVIVAL_90D +
        survivalEscrowConfig.trancheFractions.SURVIVAL_365D,
    ).toBeCloseTo(1, 10);
    expect(survivalEscrowConfig.day90UnlockOffsetDays).toBe(120);
    expect(survivalEscrowConfig.day365UnlockOffsetDays).toBe(410);
    expect(Object.isFrozen(survivalEscrowConfig)).toBe(true);
    expect(Object.isFrozen(survivalEscrowConfig.trancheFractions)).toBe(true);
  });
});

describe("Phase 2 dMRV, bounty, and rollover rules config", () => {
  it("pins Phase 2 dMRV verification constants", () => {
    expect(verificationV2Config.maxPhysicalVerifyMeters).toBe(50);
    expect(verificationV2Config.adaptiveMaxPhysicalVerifyMeters).toBe(100);
    expect(verificationV2Config.adaptiveGpsAccuracyThresholdMeters).toBe(25);
    expect(verificationV2Config.minTreeSpacingMeters).toBe(2.5);
    expect(verificationV2Config.sparseAreaVerifierRadiusMeters).toBe(2000);
    expect(verificationV2Config.maxTravelSpeedKmh).toBe(200);
    expect(verificationV2Config.aiScreenMaxAttempts).toBe(3);
    expect(verificationV2Config.aiScreenTimeoutMs).toBe(25_000);
    expect(verificationV2Config.collusionClusterMinSize).toBe(3);
    expect(verificationV2Config.collusionClusterMaxSize).toBe(10);
    expect(verificationV2Config.collusionClusterInternalRatio).toBe(0.7);
    expect(verificationV2Config.collusionClusterFlagDays).toBe(30);
    expect(verificationV2Config.collusionFlaggedHoneypotRate).toBe(0.2);
    expect(verificationV2Config.collusionFlaggedJuryRouteRate).toBe(0.5);
    expect(Object.isFrozen(verificationV2Config)).toBe(true);
  });

  it("pins local bounty trust gate and QUICK_PLANTING cap constants", () => {
    expect(localBountyLogicConfig.minCreatorPoints).toBe(5);
    expect(localBountyLogicConfig.minCreatorTrustScore).toBe(40);
    expect(localBountyLogicConfig.tax).toBe(0.1);
    expect(localBountyLogicConfig.maxActiveQuickPlantingPer30d).toBe(1);
    expect(localBountyLogicConfig.quickPlantingWindowDays).toBe(30);
    expect(Object.isFrozen(localBountyLogicConfig)).toBe(true);
  });

  it("pins survival escrow rollover bounds", () => {
    expect(survivalEscrowConfig.maxRolloverCycles).toBe(2);
    expect(survivalEscrowConfig.minRolloverPi).toBe(1);
    expect(survivalEscrowConfig.minRolloverWindowDays).toBe(14);
    expect(survivalEscrowConfig.maxRolloverWindowDays).toBe(90);
    expect(Object.isFrozen(survivalEscrowConfig)).toBe(true);
  });
});
