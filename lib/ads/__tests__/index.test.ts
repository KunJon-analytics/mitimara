import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env.mjs", () => ({
  env: {
    PI_ADS_ENABLED: "false",
    PI_API_KEY: "   ",
    PI_PLATFORM_API_URL: "https://api.minepi.com",
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {},
}));

describe("ads composition root with Pi.Ads disabled", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("does not throw when PI_ADS_ENABLED is off and PI_API_KEY is blank", async () => {
    const { getAdsService } = await import("@/lib/ads");

    let service: ReturnType<typeof getAdsService> | undefined;
    expect(() => {
      service = getAdsService();
    }).not.toThrow();
    expect(service).toBeDefined();
  });

  it("returns disabled status and ADS_DISABLED without touching the network or store", async () => {
    const { getAdsService } = await import("@/lib/ads");
    const service = getAdsService();

    await expect(service.getDailyAdStatus("user-1")).resolves.toEqual({
      enabled: false,
      usedToday: 0,
      maxPerDay: 3,
      remainingToday: 0,
    });

    await expect(
      service.verifyAndGrantRewardedAd(
        { id: "user-1" },
        { adId: "ad_1", rewardType: "OPERATIONAL_POINTS" },
      ),
    ).resolves.toMatchObject({
      ok: false,
      code: "ADS_DISABLED",
      status: 503,
    });
  });
});
