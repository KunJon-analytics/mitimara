import { describe, expect, it } from "vitest";
import {
  epochEconomyConfig,
  epochShareWeights,
  MAX_ADMIN_ECOSYSTEM_ADJUSTMENT,
  MAX_ADMIN_POLICING_ADJUSTMENT,
  operationalPointsConfig,
  survivalEscrowConfig,
} from "@/config/rules";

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
    expect(epochShareWeights.localVerify).toBe(8);
    expect(epochShareWeights.juryVerify).toBe(3);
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
