import { env } from "@/env.mjs";
import { prisma } from "@/lib/prisma";

import { createAdsService } from "./core";
import { createPiAdsHttpClient } from "./pi-ads-http";
import { createPrismaAdRewardStore } from "./store";
import type { AdsService } from "./types";

export * from "./types";
export * from "./validation";
export * from "./pi-ads-http";
export * from "./store";
export * from "./core";

let cachedAdsService: AdsService | undefined;

export function getAdsService(): AdsService {
  if (!cachedAdsService) {
    cachedAdsService = createAdsService({
      enabled: env.PI_ADS_ENABLED === "true",
      piAdsClient: createPiAdsHttpClient({
        apiKey: env.PI_API_KEY,
        baseUrl: env.PI_PLATFORM_API_URL,
      }),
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
