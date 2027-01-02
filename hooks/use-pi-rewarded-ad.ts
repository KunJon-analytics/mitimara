"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useQueryClient } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import type { AdRewardType } from "@/lib/ads/types";
import {
  HttpJsonError,
  isHttpJsonError,
  postJson,
  type PostJsonOptions,
  type PostJsonResult,
} from "@/lib/http/post-json";
import {
  getPiSdkStatus,
  getServerPiSdkStatus,
  subscribePiSdk,
} from "@/lib/pi/sdk-store";
import { isPlainRecord } from "@/lib/shared/guards";
import type {
  PiAdsSDK,
  PiSDK,
  RequestAdResponse,
  ShowAdResponse,
} from "@/types/pi";

export type { AdRewardType } from "@/lib/ads/types";

export type RewardedAdSupportState =
  | "disabled"
  | "checking"
  | "supported"
  | "unsupported"
  | "outside_pi_browser";

export type RewardedAdClientErrorCode =
  | "ADS_DISABLED"
  | "OUTSIDE_PI_BROWSER"
  | "ADS_UNSUPPORTED"
  | "NOT_AUTHENTICATED"
  | "INVALID_INPUT"
  | "AD_IN_PROGRESS"
  | "AD_NOT_AVAILABLE"
  | "AD_LOAD_FAILED"
  | "AD_DISPLAY_ERROR"
  | "AD_NETWORK_ERROR"
  | "USER_UNAUTHENTICATED"
  | "AD_CLOSED"
  | "AD_RECEIPT_MISSING"
  | "VERIFY_UNAVAILABLE"
  | "VERIFY_FAILED"
  | "AD_ALREADY_CLAIMED"
  | "DAILY_AD_LIMIT_REACHED"
  | "POINTS_SOFT_CAP_REACHED"
  | "AD_REWARD_REVOKED"
  | "AD_REWARD_FAILED"
  | "AD_REWARD_PENDING"
  | "AD_ID_MISMATCH"
  | "AD_REWARD_NOT_CREDITED"
  | "USER_NOT_FOUND";

export type RewardedAdWatchOutcome =
  | {
      readonly ok: true;
      readonly rewardType: AdRewardType;
      readonly adId: string;
      readonly pointsCredited: number;
      readonly freeAiRecsCredited: number;
      readonly newPoints?: number;
      readonly newFreeAiRecsRemaining?: number;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly code: RewardedAdClientErrorCode;
      readonly message: string;
    };

export type RewardWatchResult = RewardedAdWatchOutcome;

export type RewardedAdPiBridge = {
  readonly nativeFeaturesList?: PiSDK["nativeFeaturesList"];
  readonly Ads?: PiAdsSDK;
};

const KNOWN_ERROR_CODES: ReadonlySet<string> = new Set<RewardedAdClientErrorCode>([
  "ADS_DISABLED",
  "OUTSIDE_PI_BROWSER",
  "ADS_UNSUPPORTED",
  "NOT_AUTHENTICATED",
  "INVALID_INPUT",
  "AD_IN_PROGRESS",
  "AD_NOT_AVAILABLE",
  "AD_LOAD_FAILED",
  "AD_DISPLAY_ERROR",
  "AD_NETWORK_ERROR",
  "USER_UNAUTHENTICATED",
  "AD_CLOSED",
  "AD_RECEIPT_MISSING",
  "VERIFY_UNAVAILABLE",
  "VERIFY_FAILED",
  "AD_ALREADY_CLAIMED",
  "DAILY_AD_LIMIT_REACHED",
  "POINTS_SOFT_CAP_REACHED",
  "AD_REWARD_REVOKED",
  "AD_REWARD_FAILED",
  "AD_REWARD_PENDING",
  "AD_ID_MISMATCH",
  "AD_REWARD_NOT_CREDITED",
  "USER_NOT_FOUND",
]);

const ERROR_CODE_MESSAGES: Readonly<Record<string, string>> = {
  ADS_DISABLED: "Rewarded ads are not available right now.",
  OUTSIDE_PI_BROWSER: "Open MitiMara in Pi Browser to watch rewarded ads.",
  ADS_UNSUPPORTED:
    "Rewarded ads aren't supported in this Pi Browser version. Update Pi Browser and try again.",
  NOT_AUTHENTICATED: "Sign in with Pi to earn rewards from rewarded ads.",
  INVALID_INPUT: "Choose a valid rewarded ad credit.",
  AD_ALREADY_CLAIMED: "This ad reward has already been claimed.",
  DAILY_AD_LIMIT_REACHED:
    "You have reached today's limit of rewarded ads. Try again after 00:00 UTC.",
  POINTS_SOFT_CAP_REACHED:
    "Your Operational Points are at the activity soft cap. Choose +1 Free AI Tree Rec instead.",
  AD_REWARD_REVOKED:
    "Pi Ad Network marked this ad reward as revoked. No credits were granted.",
  AD_REWARD_FAILED:
    "Pi Ad Network could not confirm this ad was completed. No credits were granted.",
  AD_REWARD_PENDING:
    "Pi Ad Network has not confirmed this ad reward yet. Try again shortly.",
  AD_ID_MISMATCH:
    "The ad verification response did not match this ad. No credits were granted.",
  VERIFY_UNAVAILABLE:
    "We couldn't confirm your ad reward with the server. No credits were granted. Please try again.",
  VERIFY_FAILED:
    "We couldn't confirm your ad reward with the server. No credits were granted. Please try again.",
  USER_NOT_FOUND: "Account not found.",
};

function failure(
  code: RewardedAdClientErrorCode,
  message: string,
): RewardedAdWatchOutcome {
  return { ok: false, code, message };
}

function serverMessageForCode(code: RewardedAdClientErrorCode): string {
  return (
    ERROR_CODE_MESSAGES[code] ??
    "We couldn't confirm your ad reward with the server. No credits were granted."
  );
}

function normalizeErrorCode(raw: unknown): RewardedAdClientErrorCode {
  if (typeof raw === "string" && KNOWN_ERROR_CODES.has(raw)) {
    return raw as RewardedAdClientErrorCode;
  }
  return "VERIFY_FAILED";
}

export function isPiAdsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PI_ADS_ENABLED === "true";
}

export async function detectRewardedAdSupport(input: {
  readonly enabled: boolean;
  readonly isPiBrowser: boolean;
  readonly pi: RewardedAdPiBridge | null | undefined;
}): Promise<RewardedAdSupportState> {
  if (!input.enabled) return "disabled";
  if (!input.isPiBrowser) return "outside_pi_browser";

  const pi = input.pi;
  if (!pi || typeof pi !== "object") return "unsupported";
  if (typeof pi.nativeFeaturesList !== "function") return "unsupported";

  const ads = pi.Ads;
  if (
    !ads ||
    typeof ads.isAdReady !== "function" ||
    typeof ads.requestAd !== "function" ||
    typeof ads.showAd !== "function"
  ) {
    return "unsupported";
  }

  try {
    const features = await pi.nativeFeaturesList();
    if (!Array.isArray(features) || !features.includes("ad_network")) {
      return "unsupported";
    }
  } catch {
    return "unsupported";
  }

  return "supported";
}

function mapRequestAdFailure(
  result: RequestAdResponse["result"] | undefined,
): RewardedAdWatchOutcome {
  if (result === "ADS_NOT_SUPPORTED") {
    return failure(
      "ADS_UNSUPPORTED",
      "Rewarded ads aren't supported in this Pi Browser version. Update Pi Browser and try again.",
    );
  }
  if (result === "AD_NOT_AVAILABLE") {
    return failure(
      "AD_NOT_AVAILABLE",
      "No rewarded ad is available right now. Please try again later.",
    );
  }
  return failure(
    "AD_LOAD_FAILED",
    "We couldn't load a rewarded ad right now. Please try again.",
  );
}

function mapShowAdFailure(
  result: ShowAdResponse["result"] | undefined,
): RewardedAdWatchOutcome {
  switch (result) {
    case "USER_UNAUTHENTICATED":
      return failure(
        "USER_UNAUTHENTICATED",
        "Sign in to Pi Browser before watching a rewarded ad.",
      );
    case "AD_CLOSED":
      return failure(
        "AD_CLOSED",
        "You closed the ad before it finished. No reward was credited.",
      );
    case "AD_NOT_AVAILABLE":
      return failure(
        "AD_NOT_AVAILABLE",
        "No rewarded ad is available right now. Please try again later.",
      );
    case "ADS_NOT_SUPPORTED":
      return failure(
        "ADS_UNSUPPORTED",
        "Rewarded ads aren't supported in this Pi Browser version. Update Pi Browser and try again.",
      );
    case "AD_DISPLAY_ERROR":
      return failure(
        "AD_DISPLAY_ERROR",
        "The ad could not be displayed. Please try again.",
      );
    case "AD_NETWORK_ERROR":
      return failure(
        "AD_NETWORK_ERROR",
        "The ad could not load because of a network error. Check your connection and try again.",
      );
    default:
      return failure(
        "AD_NOT_AVAILABLE",
        "The ad did not finish. No reward was credited.",
      );
  }
}

export type RewardedAdPost = (
  url: string,
  body: unknown,
  options?: PostJsonOptions,
) => Promise<PostJsonResult<unknown>>;

export type RewardedAdFlowInput = {
  readonly rewardType: AdRewardType;
  readonly enabled: boolean;
  readonly isPiBrowser: boolean;
  readonly isLoggedIn: boolean;
  readonly accessToken: string;
  readonly pi: RewardedAdPiBridge | null | undefined;
  readonly post?: RewardedAdPost;
  readonly onGranted?: () => void | Promise<void>;
};

export async function runRewardedAdFlow(
  input: RewardedAdFlowInput,
): Promise<RewardedAdWatchOutcome> {
  if (!input.enabled) {
    return failure("ADS_DISABLED", "Rewarded ads are not available right now.");
  }
  if (!input.isPiBrowser) {
    return failure(
      "OUTSIDE_PI_BROWSER",
      "Open MitiMara in Pi Browser to watch rewarded ads.",
    );
  }
  if (!input.isLoggedIn || input.accessToken.trim().length === 0) {
    return failure(
      "NOT_AUTHENTICATED",
      "Sign in with Pi to earn rewards from rewarded ads.",
    );
  }
  if (
    input.rewardType !== "OPERATIONAL_POINTS" &&
    input.rewardType !== "FREE_AI_REC"
  ) {
    return failure("INVALID_INPUT", "Choose a valid rewarded ad credit.");
  }

  const support = await detectRewardedAdSupport({
    enabled: input.enabled,
    isPiBrowser: input.isPiBrowser,
    pi: input.pi,
  });
  if (support !== "supported") {
    if (support === "disabled") {
      return failure(
        "ADS_DISABLED",
        "Rewarded ads are not available right now.",
      );
    }
    if (support === "outside_pi_browser") {
      return failure(
        "OUTSIDE_PI_BROWSER",
        "Open MitiMara in Pi Browser to watch rewarded ads.",
      );
    }
    return failure(
      "ADS_UNSUPPORTED",
      "Rewarded ads aren't supported in this Pi Browser version. Update Pi Browser and try again.",
    );
  }

  const ads = input.pi?.Ads;
  if (!ads) {
    return failure(
      "ADS_UNSUPPORTED",
      "Rewarded ads aren't supported in this Pi Browser version. Update Pi Browser and try again.",
    );
  }

  let ready = false;
  try {
    const readyResponse = await ads.isAdReady("rewarded");
    ready = readyResponse?.ready === true;
  } catch {
    ready = false;
  }

  if (!ready) {
    let requestResponse: RequestAdResponse;
    try {
      requestResponse = await ads.requestAd("rewarded");
    } catch {
      return failure(
        "AD_LOAD_FAILED",
        "We couldn't load a rewarded ad right now. Please try again.",
      );
    }
    if (!requestResponse || requestResponse.result !== "AD_LOADED") {
      return mapRequestAdFailure(requestResponse?.result);
    }
  }

  let showResponse: ShowAdResponse;
  try {
    showResponse = await ads.showAd("rewarded");
  } catch {
    return failure(
      "AD_DISPLAY_ERROR",
      "The ad could not be displayed. Please try again.",
    );
  }

  if (!showResponse || showResponse.result !== "AD_REWARDED") {
    return mapShowAdFailure(showResponse?.result);
  }

  const adId =
    typeof showResponse.adId === "string" ? showResponse.adId.trim() : "";
  if (adId.length === 0) {
    return failure(
      "AD_RECEIPT_MISSING",
      "Pi did not return an ad receipt. Rewarded ads require the approved Pi app. No credits were granted.",
    );
  }

  const post: RewardedAdPost = input.post ?? postJson;
  let response: PostJsonResult<unknown>;
  try {
    response = await post(
      "/api/ads/rewarded/verify",
      { adId, rewardType: input.rewardType },
      {
        headers: { Authorization: `Bearer ${input.accessToken}` },
        timeout: 10000,
        credentials: "include",
      },
    );
  } catch (error) {
    if (isHttpJsonError(error) && error instanceof HttpJsonError) {
      const data = isPlainRecord(error.data) ? error.data : undefined;
      const code = normalizeErrorCode(data?.code);
      if (error.status === 401 || code === "NOT_AUTHENTICATED") {
        return failure(
          "NOT_AUTHENTICATED",
          "Sign in with Pi again to confirm your ad reward.",
        );
      }
      const message =
        typeof data?.error === "string" && data.error.trim().length > 0
          ? data.error
          : serverMessageForCode(code);
      return failure(code, message);
    }
    return failure(
      "VERIFY_UNAVAILABLE",
      "We couldn't confirm your ad reward with the server. No credits were granted. Please try again.",
    );
  }

  const data = isPlainRecord(response.data) ? response.data : undefined;
  if (!data || data.ok !== true) {
    return failure(
      "VERIFY_FAILED",
      "We couldn't confirm your ad reward with the server. No credits were granted. Please try again.",
    );
  }

  const pointsCredited =
    typeof data.pointsCredited === "number" &&
    Number.isFinite(data.pointsCredited)
      ? data.pointsCredited
      : 0;
  const freeAiRecsCredited =
    typeof data.freeAiRecsCredited === "number" &&
    Number.isFinite(data.freeAiRecsCredited)
      ? data.freeAiRecsCredited
      : 0;

  if (pointsCredited <= 0 && freeAiRecsCredited <= 0) {
    return failure(
      "AD_REWARD_NOT_CREDITED",
      "Pi confirmed the ad, but no credits were added. Your balance was not changed.",
    );
  }

  const message =
    typeof data.message === "string" && data.message.trim().length > 0
      ? data.message
      : input.rewardType === "OPERATIONAL_POINTS"
        ? `+${pointsCredited} Operational Points added.`
        : `+${freeAiRecsCredited} Free AI Tree Rec added.`;

  try {
    await input.onGranted?.();
  } catch (error) {
    console.warn(
      "[ads] Failed to refresh profile after rewarded ad credit",
      error,
    );
  }

  const newPoints =
    typeof data.newPoints === "number" && Number.isFinite(data.newPoints)
      ? data.newPoints
      : undefined;
  const newFreeAiRecsRemaining =
    typeof data.newFreeAiRecsRemaining === "number" &&
    Number.isFinite(data.newFreeAiRecsRemaining)
      ? data.newFreeAiRecsRemaining
      : undefined;

  return {
    ok: true,
    rewardType: input.rewardType,
    adId,
    pointsCredited,
    freeAiRecsCredited,
    ...(newPoints !== undefined ? { newPoints } : {}),
    ...(newFreeAiRecsRemaining !== undefined
      ? { newFreeAiRecsRemaining }
      : {}),
    message,
  };
}

export function usePiRewardedAd() {
  const { session, accessToken, isPiBrowser } = useCurrentSession();
  const queryClient = useQueryClient();
  const enabled = isPiAdsEnabled();
  const sdkStatus = useSyncExternalStore(
    subscribePiSdk,
    getPiSdkStatus,
    getServerPiSdkStatus,
  );

  const [isWatching, setIsWatching] = useState(false);
  const [lastOutcome, setLastOutcome] =
    useState<RewardedAdWatchOutcome | null>(null);
  const busyRef = useRef(false);

  const detectionKey = `${enabled}:${isPiBrowser}:${sdkStatus}`;
  const [detection, setDetection] = useState<{
    readonly key: string;
    readonly state: RewardedAdSupportState;
  }>({ key: "", state: "checking" });

  useEffect(() => {
    if (!enabled || !isPiBrowser || sdkStatus === "loading") {
      return;
    }
    let cancelled = false;
    const pi =
      typeof window !== "undefined"
        ? (window.Pi as RewardedAdPiBridge | undefined)
        : undefined;
    void detectRewardedAdSupport({ enabled, isPiBrowser, pi }).then((next) => {
      if (!cancelled) {
        setDetection({ key: detectionKey, state: next });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [detectionKey, enabled, isPiBrowser, sdkStatus]);

  const detectedState: RewardedAdSupportState =
    detection.key === detectionKey ? detection.state : "checking";
  const supportState: RewardedAdSupportState = !enabled
    ? "disabled"
    : !isPiBrowser
      ? "outside_pi_browser"
      : sdkStatus === "loading"
        ? "checking"
        : detectedState;

  const watchRewardedAd = useCallback(
    async (rewardType: AdRewardType): Promise<RewardedAdWatchOutcome> => {
      if (busyRef.current) {
        const outcome = failure(
          "AD_IN_PROGRESS",
          "A rewarded ad is already in progress.",
        );
        setLastOutcome(outcome);
        return outcome;
      }
      if (!enabled) {
        const outcome = failure(
          "ADS_DISABLED",
          "Rewarded ads are not available right now.",
        );
        setLastOutcome(outcome);
        return outcome;
      }

      busyRef.current = true;
      setIsWatching(true);
      try {
        const pi =
          typeof window !== "undefined"
            ? (window.Pi as RewardedAdPiBridge | undefined)
            : undefined;
        const outcome = await runRewardedAdFlow({
          rewardType,
          enabled,
          isPiBrowser,
          isLoggedIn: session.isLoggedIn,
          accessToken,
          pi,
          onGranted: async () => {
            await Promise.all([
              queryClient.invalidateQueries({
                queryKey: ["profile", session.id],
              }),
              queryClient.invalidateQueries({
                queryKey: ["ads-rewarded-status", session.id],
              }),
            ]);
          },
        });
        setLastOutcome(outcome);
        return outcome;
      } finally {
        busyRef.current = false;
        setIsWatching(false);
      }
    },
    [accessToken, enabled, isPiBrowser, queryClient, session.id, session.isLoggedIn],
  );

  const clearOutcome = useCallback(() => {
    setLastOutcome(null);
  }, []);

  return {
    isFeatureEnabled: enabled,
    supportState,
    isWatching,
    lastOutcome,
    watchRewardedAd,
    clearOutcome,
  };
}
