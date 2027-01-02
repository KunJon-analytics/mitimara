import { describe, expect, it } from "vitest";

import {
  adRewardConfig,
  adoptionConfig,
  groveConfig,
} from "@/config/rules";
import { MAX_BOUNTY_H3_CELLS } from "@/lib/geo/h3";

describe("Phase 5 rewarded ad rules config", () => {
  it("pins non-dilutive rewarded ad credits and daily cap", () => {
    expect(Object.isFrozen(adRewardConfig)).toBe(true);
    expect(adRewardConfig.pointsPerRewardedAd).toBe(2);
    expect(adRewardConfig.freeAiRecsPerRewardedAd).toBe(1);
    expect(adRewardConfig.maxRewardedAdsPerUtcDay).toBe(3);
    expect(adRewardConfig.epochSharesGranted).toBe(0);
    expect(adRewardConfig.policingPointsGranted).toBe(0);
  });
});

describe("Phase 5 adoption rules config", () => {
  it("pins Adopt-a-Tree bounds, presets, and pot/escrow split", () => {
    expect(Object.isFrozen(adoptionConfig)).toBe(true);
    expect(adoptionConfig.treeMinPi).toBe(1);
    expect(adoptionConfig.treeMaxPi).toBe(5);
    expect(adoptionConfig.treePresetPi).toEqual([1, 2, 5]);
    expect(adoptionConfig.treePotFraction).toBe(0.1);
    expect(adoptionConfig.treeEscrowFraction).toBe(0.9);
    expect(
      adoptionConfig.treePotFraction + adoptionConfig.treeEscrowFraction,
    ).toBe(1);
  });

  it("pins Adopt-a-Hex bounds, presets, and dedication cap", () => {
    expect(adoptionConfig.hexMinPi).toBe(5);
    expect(adoptionConfig.hexMaxPi).toBe(20);
    expect(adoptionConfig.hexPresetPi).toEqual([5, 10, 20]);
    expect(adoptionConfig.hexPotFraction).toBe(1.0);
    expect(adoptionConfig.maxDedicationLength).toBe(160);
  });
});

describe("Phase 5 Grove rules config", () => {
  it("pins creation gates, planting target bounds, H3 cap, and slugs", () => {
    expect(Object.isFrozen(groveConfig)).toBe(true);
    expect(groveConfig.minCreatorTrustScore).toBe(40);
    expect(groveConfig.creationFeePi).toBe(0);
    expect(groveConfig.minPlantingTarget).toBe(1);
    expect(groveConfig.maxPlantingTarget).toBe(100000);
    expect(groveConfig.maxH3Cells).toBe(MAX_BOUNTY_H3_CELLS);
    expect(groveConfig.slugMinLength).toBe(3);
    expect(groveConfig.slugMaxLength).toBe(64);
    expect(groveConfig.reservedSlugs).toEqual([
      "create",
      "new",
      "edit",
      "admin",
      "api",
      "embed",
      "app",
    ]);
  });
});
