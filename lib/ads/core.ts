import { adRewardConfig, operationalPointsConfig } from "@/config/rules";

import type {
  AdsCaller,
  AdsFailureCode,
  AdsService,
  AdRewardStore,
  DailyAdStatus,
  PiAdsPlatformClient,
  VerifyRewardedAdFailure,
  VerifyRewardedAdResult,
} from "./types";
import { getUtcDayWindow, parseVerifyRewardedAdInput } from "./validation";

const MAX_ADS_PER_DAY = adRewardConfig.maxRewardedAdsPerUtcDay;
const POINTS_PER_AD = adRewardConfig.pointsPerRewardedAd;
const FREE_AI_RECS_PER_AD = adRewardConfig.freeAiRecsPerRewardedAd;
const POINTS_SOFT_CAP = operationalPointsConfig.activitySoftCap;

export type CreateAdsServiceOptions = {
  readonly enabled: boolean;
  readonly piAdsClient: PiAdsPlatformClient;
  readonly store: AdRewardStore;
  readonly now?: () => Date;
};

function failure(
  code: AdsFailureCode,
  status: VerifyRewardedAdFailure["status"],
  message: string,
): VerifyRewardedAdFailure {
  return { ok: false, code, status, message };
}

function softCapMessage(): string {
  return `Your Operational Points are at the ${POINTS_SOFT_CAP}-point activity soft cap. Choose +${FREE_AI_RECS_PER_AD} Free AI Tree Rec instead.`;
}

export function createAdsService(
  options: CreateAdsServiceOptions,
): AdsService {
  const { enabled, piAdsClient, store } = options;
  const clock = options.now ?? (() => new Date());

  async function verifyAndGrantRewardedAd(
    caller: AdsCaller,
    input: unknown,
  ): Promise<VerifyRewardedAdResult> {
    if (!enabled) {
      return failure(
        "ADS_DISABLED",
        503,
        "Rewarded ads are not available right now.",
      );
    }

    const parsed = parseVerifyRewardedAdInput(input);
    if (!parsed.ok) {
      return failure("INVALID_INPUT", 400, "Invalid ad verification request.");
    }
    const { adId, rewardType } = parsed.value;

    const currentNow = clock();
    const { start, end } = getUtcDayWindow(currentNow);

    try {
      const existing = await store.findByAdId(adId);
      if (existing) {
        return failure(
          "AD_ALREADY_CLAIMED",
          409,
          "This ad reward has already been claimed.",
        );
      }

      const usedToday = await store.countGrantedInWindow(
        caller.id,
        start,
        end,
      );
      if (usedToday >= MAX_ADS_PER_DAY) {
        return failure(
          "DAILY_AD_LIMIT_REACHED",
          429,
          `You have reached today's limit of ${MAX_ADS_PER_DAY} rewarded ads. Try again after 00:00 UTC.`,
        );
      }

      if (rewardType === "OPERATIONAL_POINTS") {
        const userPoints = await store.getUserPoints(caller.id);
        if (userPoints === null) {
          return failure("USER_NOT_FOUND", 404, "Account not found.");
        }
        if (userPoints >= POINTS_SOFT_CAP) {
          return failure(
            "POINTS_SOFT_CAP_REACHED",
            409,
            softCapMessage(),
          );
        }
      }

      let verification;
      try {
        verification = await piAdsClient.getRewardedAdStatus(adId);
      } catch {
        verification = {
          ok: false as const,
          reason: "network" as const,
          message: "Pi Ads verification failed",
        };
      }

      if (!verification.ok) {
        return failure(
          "VERIFICATION_UNAVAILABLE",
          502,
          "We could not verify this ad with Pi right now. No credits were granted; please try again later.",
        );
      }

      const { dto } = verification;
      if (dto.identifier !== adId) {
        return failure(
          "AD_ID_MISMATCH",
          422,
          "The ad verification response did not match this ad. No credits were granted.",
        );
      }

      if (dto.mediator_ack_status === "revoked") {
        return failure(
          "AD_REWARD_REVOKED",
          409,
          "Pi Ad Network marked this ad reward as revoked. No credits were granted.",
        );
      }
      if (dto.mediator_ack_status === "failed") {
        return failure(
          "AD_REWARD_FAILED",
          422,
          "Pi Ad Network could not confirm this ad was completed. No credits were granted.",
        );
      }
      if (dto.mediator_ack_status === null) {
        return failure(
          "AD_REWARD_PENDING",
          409,
          "Pi Ad Network has not confirmed this ad reward yet. Try again shortly.",
        );
      }
      if (dto.mediator_ack_status !== "granted") {
        return failure(
          "AD_REWARD_FAILED",
          422,
          "Pi Ad Network could not confirm this ad was completed. No credits were granted.",
        );
      }

      const grant = await store.grantRewardedAdAtomic({
        adId,
        userId: caller.id,
        rewardType,
        mediatorAckStatus: "granted",
        mediatorGrantedAt: dto.mediator_granted_at,
        maxPerDay: MAX_ADS_PER_DAY,
        dayStart: start,
        dayEnd: end,
        pointsPerAd: POINTS_PER_AD,
        freeAiRecsPerAd: FREE_AI_RECS_PER_AD,
        pointsSoftCap: POINTS_SOFT_CAP,
      });

      if (grant.status === "replay") {
        return failure(
          "AD_ALREADY_CLAIMED",
          409,
          "This ad reward has already been claimed.",
        );
      }
      if (grant.status === "daily_cap_reached") {
        return failure(
          "DAILY_AD_LIMIT_REACHED",
          429,
          `You have reached today's limit of ${MAX_ADS_PER_DAY} rewarded ads. Try again after 00:00 UTC.`,
        );
      }
      if (grant.status === "soft_cap_reached") {
        return failure(
          "POINTS_SOFT_CAP_REACHED",
          409,
          softCapMessage(),
        );
      }
      if (grant.status === "user_not_found") {
        return failure("USER_NOT_FOUND", 404, "Account not found.");
      }

      const remainingToday = Math.max(0, grant.remainingToday);
      const usedTodayAfter = Math.max(0, MAX_ADS_PER_DAY - remainingToday);
      const message =
        rewardType === "OPERATIONAL_POINTS"
          ? `+${grant.pointsCredited} Operational Points added.`
          : `+${grant.freeAiRecsCredited} Free AI Tree Rec added.`;

      return {
        ok: true,
        adId,
        rewardType,
        pointsCredited: grant.pointsCredited,
        freeAiRecsCredited: grant.freeAiRecsCredited,
        newPoints: grant.newPoints,
        newFreeAiRecsRemaining: grant.newFreeAiRecsRemaining,
        usedToday: usedTodayAfter,
        maxPerDay: MAX_ADS_PER_DAY,
        remainingToday,
        message,
      };
    } catch (error) {
      console.error("[ads] Failed to verify rewarded ad", error);
      return failure(
        "VERIFICATION_UNAVAILABLE",
        502,
        "We could not verify this ad with Pi right now. No credits were granted; please try again later.",
      );
    }
  }

  async function getDailyAdStatus(userId: string): Promise<DailyAdStatus> {
    if (!enabled) {
      return {
        enabled: false,
        usedToday: 0,
        maxPerDay: MAX_ADS_PER_DAY,
        remainingToday: 0,
      };
    }

    const currentNow = clock();
    const { start, end } = getUtcDayWindow(currentNow);
    const usedToday = await store.countGrantedInWindow(userId, start, end);
    return {
      enabled: true,
      usedToday,
      maxPerDay: MAX_ADS_PER_DAY,
      remainingToday: Math.max(0, MAX_ADS_PER_DAY - usedToday),
    };
  }

  return { verifyAndGrantRewardedAd, getDailyAdStatus };
}
