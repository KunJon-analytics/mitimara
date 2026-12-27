import { describe, expect, it } from "vitest";
import {
  getVerificationQuorum,
  milestoneWeights,
  r1BridgePoints,
  survivalWindowConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";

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
    expect(verificationV2Config.maxPhysicalVerifyMeters).toBe(150);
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
