import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/providers/session-provider", () => ({
  default: () => ({
    session: { id: "user-1", username: "alice", isLoggedIn: true, isAdmin: false },
    accessToken: "session-token",
    isPiBrowser: true,
  }),
}));

import { HttpJsonError } from "@/lib/http/post-json";
import type { AdRewardType, RewardWatchResult } from "@/hooks/use-pi-rewarded-ad";
import {
  detectRewardedAdSupport,
  isPiAdsEnabled,
  runRewardedAdFlow,
  type RewardedAdFlowInput,
  type RewardedAdPiBridge,
  type RewardedAdPost,
} from "@/hooks/use-pi-rewarded-ad";
import type {
  IsAdReadyResponse,
  PiAdsSDK,
  RequestAdResponse,
  ShowAdResponse,
} from "@/types/pi";

type PostMock = ReturnType<typeof vi.fn<RewardedAdPost>>;
type OnGrantedMock = ReturnType<typeof vi.fn<() => void | Promise<void>>>;

function createPiBridge(options?: {
  features?: string[] | (() => Promise<string[]>);
  nativeFeaturesList?: unknown;
  ready?: boolean | (() => Promise<IsAdReadyResponse>);
  requestResult?: RequestAdResponse["result"] | (() => Promise<RequestAdResponse>);
  showResult?: ShowAdResponse | (() => Promise<ShowAdResponse>);
  withAds?: boolean;
}) {
  const isAdReady = vi.fn(async (): Promise<IsAdReadyResponse> => {
    if (typeof options?.ready === "function") return options.ready();
    return { type: "rewarded", ready: options?.ready ?? true };
  });
  const requestAd = vi.fn(async (): Promise<RequestAdResponse> => {
    if (typeof options?.requestResult === "function") {
      return options.requestResult();
    }
    return {
      type: "rewarded",
      result: options?.requestResult ?? "AD_LOADED",
    };
  });
  const showAd = vi.fn(async (): Promise<ShowAdResponse> => {
    if (typeof options?.showResult === "function") return options.showResult();
    return (
      options?.showResult ?? {
        type: "rewarded",
        result: "AD_REWARDED",
        adId: "ad_123",
      }
    );
  });
  const ads: PiAdsSDK = { isAdReady, requestAd, showAd };
  const features = options?.features ?? ["ad_network", "payments"];
  const nativeFeaturesList =
    "nativeFeaturesList" in (options ?? {})
      ? options?.nativeFeaturesList
      : vi.fn(async () => (typeof features === "function" ? features() : features));

  const pi: RewardedAdPiBridge = {
    nativeFeaturesList: nativeFeaturesList as
      | (() => Promise<string[]>)
      | undefined,
    ...(options?.withAds === false ? {} : { Ads: ads }),
  };

  return { pi, ads, features };
}

type FlowOverrides = Partial<
  Omit<RewardedAdFlowInput, "post" | "onGranted">
> & {
  post?: RewardedAdPost;
  onGranted?: () => void | Promise<void>;
};

function makeFlowInput(overrides: FlowOverrides = {}) {
  const piBridge = createPiBridge();
  const defaultPost = vi.fn<RewardedAdPost>(async () => ({
    status: 200,
    data: {
      ok: true,
      adId: "ad_123",
      rewardType: "FREE_AI_REC" as AdRewardType,
      pointsCredited: 0,
      freeAiRecsCredited: 1,
      message: "+1 Free AI Tree Rec added.",
    },
  }));
  const defaultOnGranted = vi.fn<() => void | Promise<void>>(async () => {});
  return {
    rewardType: "FREE_AI_REC" as AdRewardType,
    enabled: true,
    isPiBrowser: true,
    isLoggedIn: true,
    accessToken: "tok-123",
    pi: piBridge.pi,
    ...overrides,
    post: (overrides.post ?? defaultPost) as PostMock,
    onGranted: (overrides.onGranted ?? defaultOnGranted) as OnGrantedMock,
    piBridge,
  };
}

describe("use-pi-rewarded-ad helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("isPiAdsEnabled reads NEXT_PUBLIC_PI_ADS_ENABLED === 'true'", () => {
    vi.stubEnv("NEXT_PUBLIC_PI_ADS_ENABLED", "true");
    expect(isPiAdsEnabled()).toBe(true);
    vi.stubEnv("NEXT_PUBLIC_PI_ADS_ENABLED", "false");
    expect(isPiAdsEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_PI_ADS_ENABLED", "");
    expect(isPiAdsEnabled()).toBe(false);
  });

  describe("detectRewardedAdSupport", () => {
    it("returns disabled without touching Pi when feature flag is off", async () => {
      const bridge = createPiBridge();
      await expect(
        detectRewardedAdSupport({
          enabled: false,
          isPiBrowser: true,
          pi: bridge.pi,
        }),
      ).resolves.toBe("disabled");
      expect(bridge.pi.nativeFeaturesList).not.toHaveBeenCalled();
    });

    it("returns outside_pi_browser when not in Pi Browser", async () => {
      const bridge = createPiBridge();
      await expect(
        detectRewardedAdSupport({
          enabled: true,
          isPiBrowser: false,
          pi: bridge.pi,
        }),
      ).resolves.toBe("outside_pi_browser");
    });

    it.each([
      ["missing Pi bridge", undefined],
      ["missing Ads", { withAds: false }],
      [
        "missing nativeFeaturesList",
        { nativeFeaturesList: undefined },
      ],
      ["features without ad_network", { features: ["payments"] }],
      ["nativeFeaturesList throws", { features: async () => { throw new Error("boom"); } }],
    ])("returns unsupported for %s", async (_label, opts) => {
      const bridge = createPiBridge(opts as Parameters<typeof createPiBridge>[0]);
      await expect(
        detectRewardedAdSupport({
          enabled: true,
          isPiBrowser: true,
          pi: _label === "missing Pi bridge" ? undefined : bridge.pi,
        }),
      ).resolves.toBe("unsupported");
    });

    it("returns supported when ad_network is present and Pi.Ads exists", async () => {
      const bridge = createPiBridge();
      await expect(
        detectRewardedAdSupport({
          enabled: true,
          isPiBrowser: true,
          pi: bridge.pi,
        }),
      ).resolves.toBe("supported");
      expect(bridge.pi.nativeFeaturesList).toHaveBeenCalledTimes(1);
    });
  });

  describe("runRewardedAdFlow", () => {
    it("returns ADS_DISABLED with zero Pi SDK calls and zero POST when feature flag is off", async () => {
      const input = makeFlowInput({ enabled: false });
      const result = await runRewardedAdFlow(input);

      expect(result).toMatchObject({ ok: false, code: "ADS_DISABLED" });
      expect(input.piBridge.ads.isAdReady).not.toHaveBeenCalled();
      expect(input.piBridge.ads.requestAd).not.toHaveBeenCalled();
      expect(input.piBridge.ads.showAd).not.toHaveBeenCalled();
      expect(input.pi?.nativeFeaturesList).not.toHaveBeenCalled();
      expect(input.post).not.toHaveBeenCalled();
      expect(input.onGranted).not.toHaveBeenCalled();
    });

    it("returns ADS_UNSUPPORTED with zero ad calls when nativeFeaturesList is missing ad_network", async () => {
      const bridge = createPiBridge({ features: ["payments"] });
      const input = makeFlowInput({ pi: bridge.pi });

      const result = await runRewardedAdFlow(input);

      expect(result).toMatchObject({ ok: false, code: "ADS_UNSUPPORTED" });
      expect(bridge.ads.isAdReady).not.toHaveBeenCalled();
      expect(bridge.ads.requestAd).not.toHaveBeenCalled();
      expect(bridge.ads.showAd).not.toHaveBeenCalled();
      expect(input.post).not.toHaveBeenCalled();
      expect(input.onGranted).not.toHaveBeenCalled();
    });

    it("returns OUTSIDE_PI_BROWSER with zero Pi calls outside Pi Browser", async () => {
      const input = makeFlowInput({ isPiBrowser: false });
      const result = await runRewardedAdFlow(input);

      expect(result).toMatchObject({ ok: false, code: "OUTSIDE_PI_BROWSER" });
      expect(input.piBridge.ads.isAdReady).not.toHaveBeenCalled();
      expect(input.post).not.toHaveBeenCalled();
      expect(input.onGranted).not.toHaveBeenCalled();
    });

    it.each([
      ["logged out", { isLoggedIn: false, accessToken: "tok-123" }],
      ["missing access token", { isLoggedIn: true, accessToken: "" }],
      ["blank access token", { isLoggedIn: true, accessToken: "   " }],
    ])(
      "requires an authenticated user and access token (%s)",
      async (_label, authOverrides) => {
        const input = makeFlowInput(authOverrides);
        const result = await runRewardedAdFlow(input);

        expect(result).toMatchObject({ ok: false, code: "NOT_AUTHENTICATED" });
        expect(input.piBridge.ads.isAdReady).not.toHaveBeenCalled();
        expect(input.post).not.toHaveBeenCalled();
        expect(input.onGranted).not.toHaveBeenCalled();
      },
    );

    it("uses requestAd fallback when isAdReady is false, then verifies on the server", async () => {
      const bridge = createPiBridge({ ready: false });
      const input = makeFlowInput({ pi: bridge.pi });

      const result = await runRewardedAdFlow(input);

      expect(result.ok).toBe(true);
      expect(bridge.ads.isAdReady).toHaveBeenCalledWith("rewarded");
      expect(bridge.ads.requestAd).toHaveBeenCalledWith("rewarded");
      expect(bridge.ads.showAd).toHaveBeenCalledWith("rewarded");
      expect(input.post).toHaveBeenCalledTimes(1);
      expect(input.post).toHaveBeenCalledWith(
        "/api/ads/rewarded/verify",
        { adId: "ad_123", rewardType: "FREE_AI_REC" },
        {
          headers: { Authorization: "Bearer tok-123" },
          timeout: 10000,
          credentials: "include",
        },
      );
      expect(input.onGranted).toHaveBeenCalledTimes(1);
    });

    it("skips requestAd when isAdReady is true", async () => {
      const bridge = createPiBridge({ ready: true });
      const input = makeFlowInput({ pi: bridge.pi });

      const result = await runRewardedAdFlow(input);

      expect(result.ok).toBe(true);
      expect(bridge.ads.isAdReady).toHaveBeenCalledWith("rewarded");
      expect(bridge.ads.requestAd).not.toHaveBeenCalled();
      expect(bridge.ads.showAd).toHaveBeenCalledWith("rewarded");
    });

    it.each([
      ["AD_FAILED_TO_LOAD", "AD_LOAD_FAILED"],
      ["AD_NOT_AVAILABLE", "AD_NOT_AVAILABLE"],
      ["ADS_NOT_SUPPORTED", "ADS_UNSUPPORTED"],
    ])(
      "does not show an ad or POST when requestAd returns %s",
      async (requestResult, expectedCode) => {
        const bridge = createPiBridge({
          ready: false,
          requestResult: requestResult as RequestAdResponse["result"],
        });
        const input = makeFlowInput({ pi: bridge.pi });

        const result = await runRewardedAdFlow(input);

        expect(result).toMatchObject({ ok: false, code: expectedCode });
        expect(bridge.ads.showAd).not.toHaveBeenCalled();
        expect(input.post).not.toHaveBeenCalled();
        expect(input.onGranted).not.toHaveBeenCalled();
      },
    );

    it("does not POST when AD_REWARDED is returned without an adId", async () => {
      const bridge = createPiBridge({
        showResult: { type: "rewarded", result: "AD_REWARDED" },
      });
      const input = makeFlowInput({ pi: bridge.pi });

      const result = await runRewardedAdFlow(input);

      expect(result).toMatchObject({ ok: false, code: "AD_RECEIPT_MISSING" });
      expect(input.post).not.toHaveBeenCalled();
      expect(input.onGranted).not.toHaveBeenCalled();
      if (!result.ok) {
        expect(result.message).toContain("No credits were granted");
      }
    });

    it("does not POST when AD_REWARDED has a blank adId", async () => {
      const bridge = createPiBridge({
        showResult: { type: "rewarded", result: "AD_REWARDED", adId: "   " },
      });
      const input = makeFlowInput({ pi: bridge.pi });

      const result = await runRewardedAdFlow(input);

      expect(result).toMatchObject({ ok: false, code: "AD_RECEIPT_MISSING" });
      expect(input.post).not.toHaveBeenCalled();
      expect(input.onGranted).not.toHaveBeenCalled();
    });

    it.each([
      ["USER_UNAUTHENTICATED", "USER_UNAUTHENTICATED", /sign in/i],
      ["AD_CLOSED", "AD_CLOSED", /closed/i],
      ["AD_NOT_AVAILABLE", "AD_NOT_AVAILABLE", /available/i],
      ["ADS_NOT_SUPPORTED", "ADS_UNSUPPORTED", /update Pi Browser/i],
      ["AD_DISPLAY_ERROR", "AD_DISPLAY_ERROR", /display/i],
      ["AD_NETWORK_ERROR", "AD_NETWORK_ERROR", /network/i],
    ])(
      "shows clear plain-English feedback and never POSTs for showAd result %s",
      async (showResult, expectedCode, messagePattern) => {
        const bridge = createPiBridge({
          showResult: {
            type: "rewarded",
            result: showResult as ShowAdResponse["result"],
          },
        });
        const input = makeFlowInput({ pi: bridge.pi });

        const result = await runRewardedAdFlow(input);

        expect(result).toMatchObject({ ok: false, code: expectedCode });
        if (!result.ok) {
          expect(result.message).toMatch(messagePattern);
        }
        expect(input.post).not.toHaveBeenCalled();
        expect(input.onGranted).not.toHaveBeenCalled();
      },
    );

    it("never grants optimistic credit before the server resolves, and refreshes state only on server granted", async () => {
      let resolvePost!: (value: {
        status: number;
        data: Record<string, unknown>;
      }) => void;
      const post = vi.fn(
        () =>
          new Promise<{ status: number; data: Record<string, unknown> }>(
            (resolve) => {
              resolvePost = resolve;
            },
          ),
      );
      const onGranted = vi.fn(async () => {});
      const bridge = createPiBridge();
      const flowPromise = runRewardedAdFlow(
        makeFlowInput({ pi: bridge.pi, post, onGranted }),
      );

      await vi.waitFor(() => {
        expect(post).toHaveBeenCalledTimes(1);
      });
      expect(onGranted).not.toHaveBeenCalled();

      resolvePost({
        status: 200,
        data: {
          ok: true,
          adId: "ad_123",
          rewardType: "FREE_AI_REC",
          pointsCredited: 0,
          freeAiRecsCredited: 1,
          message: "+1 Free AI Tree Rec added.",
        },
      });

      const result = await flowPromise;
      expect(result).toMatchObject({
        ok: true,
        rewardType: "FREE_AI_REC",
        pointsCredited: 0,
        freeAiRecsCredited: 1,
        message: "+1 Free AI Tree Rec added.",
      });
      expect(onGranted).toHaveBeenCalledTimes(1);
    });

    it.each([
      [
        "revoked",
        409,
        "AD_REWARD_REVOKED",
        "Pi Ad Network marked this ad reward as revoked. No credits were granted.",
        /revoked/i,
      ],
      [
        "failed",
        422,
        "AD_REWARD_FAILED",
        "Pi Ad Network could not confirm this ad was completed. No credits were granted.",
        /could not confirm/i,
      ],
      [
        "pending",
        409,
        "AD_REWARD_PENDING",
        "Pi Ad Network has not confirmed this ad reward yet. Try again shortly.",
        /has not confirmed/i,
      ],
      [
        "daily cap",
        429,
        "DAILY_AD_LIMIT_REACHED",
        "You have reached today's limit of 3 rewarded ads. Try again after 00:00 UTC.",
        /limit/i,
      ],
      [
        "soft cap",
        409,
        "POINTS_SOFT_CAP_REACHED",
        "Your Operational Points are at the 500-point activity soft cap. Choose +1 Free AI Tree Rec instead.",
        /Free AI Tree Rec/i,
      ],
    ])(
      "surfaces server %s rejection with zero optimistic credit and no refresh",
      async (_label, status, code, serverError, messagePattern) => {
        const post = vi.fn(async () => {
          throw new HttpJsonError("Request failed", status, {
            ok: false,
            code,
            error: serverError,
          });
        });
        const input = makeFlowInput({ post });

        const result = await runRewardedAdFlow(input);

        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.code).toBe(code);
          expect(result.message).toMatch(messagePattern);
        }
        expect(input.onGranted).not.toHaveBeenCalled();
      },
    );

    it("fails closed when the verify network request throws", async () => {
      const post = vi.fn(async () => {
        throw new Error("network down");
      });
      const input = makeFlowInput({ post });

      const result = await runRewardedAdFlow(input);

      expect(result).toMatchObject({ ok: false, code: "VERIFY_UNAVAILABLE" });
      expect(input.onGranted).not.toHaveBeenCalled();
    });

    it("does not treat a malformed or zero-credit server success as granted", async () => {
      const post = vi.fn(async () => ({
        status: 200,
        data: { ok: true, pointsCredited: 0, freeAiRecsCredited: 0 },
      }));
      const input = makeFlowInput({ post });

      const result = await runRewardedAdFlow(input);

      expect(result).toMatchObject({
        ok: false,
        code: "AD_REWARD_NOT_CREDITED",
      });
      expect(input.onGranted).not.toHaveBeenCalled();
    });

    it("posts OPERATIONAL_POINTS rewardType and reports server credits", async () => {
      const bridge = createPiBridge();
      const post = vi.fn(async () => ({
        status: 200,
        data: {
          ok: true,
          adId: "ad_123",
          rewardType: "OPERATIONAL_POINTS",
          pointsCredited: 2,
          freeAiRecsCredited: 0,
          newPoints: 102,
          newFreeAiRecsRemaining: 0,
          message: "+2 Operational Points added.",
        },
      }));
      const input = makeFlowInput({
        rewardType: "OPERATIONAL_POINTS",
        pi: bridge.pi,
        post,
      });

      const result = await runRewardedAdFlow(input);

      expect(result).toMatchObject({
        ok: true,
        rewardType: "OPERATIONAL_POINTS",
        pointsCredited: 2,
        freeAiRecsCredited: 0,
        message: "+2 Operational Points added.",
      });
      expect(post).toHaveBeenCalledWith(
        "/api/ads/rewarded/verify",
        { adId: "ad_123", rewardType: "OPERATIONAL_POINTS" },
        expect.any(Object),
      );
    });
  });
});

// Compile-time sanity check that the exported result type is usable.
const _resultTypeCheck: RewardWatchResult | null = null;
void _resultTypeCheck;
