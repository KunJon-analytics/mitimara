import { env } from "@/env.mjs";
import { prisma } from "@/lib/prisma";

import { createAdsService } from "./core";
import { createPiAdsHttpClient } from "./pi-ads-http";
import { createPrismaAdRewardStore } from "./store";
import type { AdsService, PiAdsPlatformClient } from "./types";

export * from "./types";
export * from "./validation";
export * from "./pi-ads-http";
export * from "./store";
export * from "./core";

function createDisabledPiAdsClient(): PiAdsPlatformClient {
  return {
    async getRewardedAdStatus() {
      return {
        ok: false,
        reason: "http",
        status: 503,
        message: "Pi Ads are disabled",
      };
    },
  };
}

function buildPiAdsClient(enabled: boolean): PiAdsPlatformClient {
  if (!enabled) {
    return createDisabledPiAdsClient();
  }
  return createPiAdsHttpClient({
    apiKey: env.PI_API_KEY,
    baseUrl: env.PI_PLATFORM_API_URL,
  });
}

let cachedAdsService: AdsService | undefined;

export function getAdsService(): AdsService {
  if (!cachedAdsService) {
    const enabled = env.PI_ADS_ENABLED === "true";
    cachedAdsService = createAdsService({
      enabled,
      piAdsClient: buildPiAdsClient(enabled),
      store: createPrismaAdRewardStore(prisma),
    });
  }
  return cachedAdsService;
}

export const adsService: AdsService = {
  verifyAndGrantRewardedAd: (caller, input) =>
    getAdsService().verifyAndGrantRewardedAd(caller, input),
  getDailyAdStatus: (userId) => getAdsService().getDailyAdStatus(userId),
};
