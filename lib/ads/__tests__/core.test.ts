import { describe, expect, it, vi } from "vitest";

import { createAdsService } from "@/lib/ads/core";
import type {
  AdRewardStore,
  AdRewardType,
  GrantRewardedAdInput,
  GrantRewardedAdResult,
  PiAdsPlatformClient,
  PiAdsPlatformResult,
  RewardedAdStatusDTO,
} from "@/lib/ads/types";
import {
  computeRewardedPointsDelta,
  getUtcDayWindow,
  parseVerifyRewardedAdInput,
  rewardedAdStatusDtoSchema,
  validateAdId,
} from "@/lib/ads/validation";

const BASE_NOW = new Date("2027-01-02T23:59:00.000Z");

type StoredLedgerRow = {
  adId: string;
  userId: string;
  rewardType: AdRewardType;
  pointsCredited: number;
  freeAiRecsCredited: number;
  mediatorAckStatus: string;
  mediatorGrantedAt: string | null;
  createdAt: Date;
};

type TestUser = {
  id: string;
  points: number;
  freeAiRecsRemaining: number;
  policingPoints: number;
  trustTier: "RESTRICTED" | "SEEDLING";
};

function makeGrantedDto(
  overrides: Partial<RewardedAdStatusDTO> = {},
): RewardedAdStatusDTO {
  return {
    identifier: "ad_123",
    mediator_ack_status: "granted",
    mediator_granted_at: "2027-01-02T23:58:00.000Z",
    mediator_revoked_at: null,
    ...overrides,
  };
}

function createHarness(options?: {
  enabled?: boolean;
  now?: Date;
  points?: number;
  freeAiRecs?: number;
  clientResult?: (adId: string) => PiAdsPlatformResult;
}) {
  let currentNow = options?.now ?? BASE_NOW;
  const users = new Map<string, TestUser>([
    [
      "user-1",
      {
        id: "user-1",
        points: options?.points ?? 100,
        freeAiRecsRemaining: options?.freeAiRecs ?? 0,
        policingPoints: 1,
        trustTier: "RESTRICTED",
      },
    ],
  ]);
  const ledger: StoredLedgerRow[] = [];
  const epochShares: unknown[] = [];

  const store: AdRewardStore = {
    findByAdId: vi.fn(async (adId: string) => {
      const row = ledger.find((entry) => entry.adId === adId);
      return row
        ? {
            adId: row.adId,
            userId: row.userId,
            rewardType: row.rewardType,
          }
        : null;
    }),
    countGrantedInWindow: vi.fn(
      async (userId: string, start: Date, end: Date) =>
        ledger.filter(
          (row) =>
            row.userId === userId &&
            row.createdAt >= start &&
            row.createdAt < end,
        ).length,
    ),
    getUserPoints: vi.fn(async (userId: string) => {
      const user = users.get(userId);
      return user ? user.points : null;
    }),
    grantRewardedAdAtomic: vi.fn(
      async (input: GrantRewardedAdInput): Promise<GrantRewardedAdResult> => {
        if (ledger.some((row) => row.adId === input.adId)) {
          return { status: "replay" };
        }
        const usedToday = ledger.filter(
          (row) =>
            row.userId === input.userId &&
            row.createdAt >= input.dayStart &&
            row.createdAt < input.dayEnd,
        ).length;
        if (usedToday >= input.maxPerDay) {
          return { status: "daily_cap_reached" };
        }
        const user = users.get(input.userId);
        if (!user) {
          return { status: "user_not_found" };
        }

        let pointsCredited = 0;
        let freeAiRecsCredited = 0;
        if (input.rewardType === "OPERATIONAL_POINTS") {
          if (user.points >= input.pointsSoftCap) {
            return { status: "soft_cap_reached" };
          }
          pointsCredited = Math.max(
            0,
            Math.min(input.pointsPerAd, input.pointsSoftCap - user.points),
          );
          if (pointsCredited <= 0) {
            return { status: "soft_cap_reached" };
          }
          user.points += pointsCredited;
        } else {
          freeAiRecsCredited = input.freeAiRecsPerAd;
          user.freeAiRecsRemaining += freeAiRecsCredited;
        }

        ledger.push({
          adId: input.adId,
          userId: input.userId,
          rewardType: input.rewardType,
          pointsCredited,
          freeAiRecsCredited,
          mediatorAckStatus: input.mediatorAckStatus,
          mediatorGrantedAt: input.mediatorGrantedAt,
          createdAt: currentNow,
        });

        return {
          status: "granted",
          pointsCredited,
          freeAiRecsCredited,
          newPoints: user.points,
          newFreeAiRecsRemaining: user.freeAiRecsRemaining,
          remainingToday: Math.max(0, input.maxPerDay - (usedToday + 1)),
        };
      },
    ),
  };

  const client: PiAdsPlatformClient = {
    getRewardedAdStatus: vi.fn(async (adId: string) => {
      if (options?.clientResult) {
        return options.clientResult(adId);
      }
      return { ok: true as const, dto: makeGrantedDto({ identifier: adId }) };
    }),
  };

  const service = createAdsService({
    enabled: options?.enabled ?? true,
    piAdsClient: client,
    store,
    now: () => currentNow,
  });

  return {
    service,
    store,
    client,
    users,
    ledger,
    epochShares,
    setNow: (next: Date) => {
      currentNow = next;
    },
  };
}

function expectNoStoreCalls(store: AdRewardStore) {
  expect(store.findByAdId).not.toHaveBeenCalled();
  expect(store.countGrantedInWindow).not.toHaveBeenCalled();
  expect(store.getUserPoints).not.toHaveBeenCalled();
  expect(store.grantRewardedAdAtomic).not.toHaveBeenCalled();
}

describe("lib/ads/validation helpers", () => {
  it("validates strict adId values and rejects traversal/query/whitespace", () => {
    expect(validateAdId("ad_123")).toBe("ad_123");
    expect(validateAdId("  ad_123  ")).toBe("ad_123");
    expect(validateAdId("A-Z_a-z-09")).toBe("A-Z_a-z-09");
    expect(validateAdId("a".repeat(128))).toBe("a".repeat(128));

    for (const bad of [
      "",
      "   ",
      "../etc/passwd",
      "ad/123",
      "ad?x=1",
      "ad#frag",
      "ad 123",
      "ad\n123",
      "a".repeat(129),
      "ad.123",
      null,
      undefined,
      123,
    ]) {
      expect(validateAdId(bad)).toBeNull();
    }
  });

  it("computes the pure UTC day window", () => {
    const { start, end } = getUtcDayWindow(
      new Date("2027-01-02T23:59:59.999Z"),
    );
    expect(start.toISOString()).toBe("2027-01-02T00:00:00.000Z");
    expect(end.toISOString()).toBe("2027-01-03T00:00:00.000Z");
  });

  it("computes the soft-cap delta clamped to 0 and pointsPerAd", () => {
    expect(computeRewardedPointsDelta(100)).toBe(2);
    expect(computeRewardedPointsDelta(498)).toBe(2);
    expect(computeRewardedPointsDelta(499)).toBe(1);
    expect(computeRewardedPointsDelta(500)).toBe(0);
    expect(computeRewardedPointsDelta(650)).toBe(0);
  });

  it("parses valid verify input and rejects malformed payloads", () => {
    expect(
      parseVerifyRewardedAdInput({
        adId: " ad_123 ",
        rewardType: "FREE_AI_REC",
      }),
    ).toEqual({
      ok: true,
      value: { adId: "ad_123", rewardType: "FREE_AI_REC" },
    });

    for (const bad of [
      null,
      [],
      {},
      { adId: "ad_123" },
      { adId: "ad_123", rewardType: "POINTS" },
      { adId: "../ad", rewardType: "OPERATIONAL_POINTS" },
    ]) {
      expect(parseVerifyRewardedAdInput(bad).ok).toBe(false);
    }
  });

  it("validates RewardedAdStatusDTO via Zod", () => {
    expect(rewardedAdStatusDtoSchema.safeParse(makeGrantedDto()).success).toBe(
      true,
    );
    expect(
      rewardedAdStatusDtoSchema.safeParse({
        ...makeGrantedDto(),
        mediator_ack_status: "unknown",
      }).success,
    ).toBe(false);
    expect(
      rewardedAdStatusDtoSchema.safeParse({ identifier: "ad_123" }).success,
    ).toBe(false);
  });
});

describe("createAdsService — flag gating and input validation", () => {
  it("fails closed with zero HTTP calls and zero store calls when the flag is off", async () => {
    const harness = createHarness({ enabled: false });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_123", rewardType: "OPERATIONAL_POINTS" },
    );

    expect(result).toMatchObject({
      ok: false,
      code: "ADS_DISABLED",
      status: 503,
    });
    expect(harness.client.getRewardedAdStatus).not.toHaveBeenCalled();
    expectNoStoreCalls(harness.store);
    expect(harness.ledger).toHaveLength(0);
    expect(harness.users.get("user-1")?.points).toBe(100);
  });

  it("getDailyAdStatus reports disabled without touching the store", async () => {
    const harness = createHarness({ enabled: false });

    await expect(
      harness.service.getDailyAdStatus("user-1"),
    ).resolves.toEqual({
      enabled: false,
      usedToday: 0,
      maxPerDay: 3,
      remainingToday: 0,
    });
    expect(harness.store.countGrantedInWindow).not.toHaveBeenCalled();
  });

  it.each([
    ["null body", null],
    ["array body", []],
    ["missing adId", { rewardType: "OPERATIONAL_POINTS" }],
    ["missing rewardType", { adId: "ad_123" }],
    ["empty adId", { adId: "", rewardType: "FREE_AI_REC" }],
    [
      "path traversal adId",
      { adId: "../etc/passwd", rewardType: "OPERATIONAL_POINTS" },
    ],
    ["slash adId", { adId: "ad/123", rewardType: "OPERATIONAL_POINTS" }],
    ["query adId", { adId: "ad?x=1", rewardType: "OPERATIONAL_POINTS" }],
    ["fragment adId", { adId: "ad#x", rewardType: "OPERATIONAL_POINTS" }],
    ["space adId", { adId: "ad 123", rewardType: "OPERATIONAL_POINTS" }],
    [
      "too-long adId",
      { adId: "a".repeat(129), rewardType: "OPERATIONAL_POINTS" },
    ],
    [
      "invalid rewardType",
      { adId: "ad_123", rewardType: "POINTS" },
    ],
    ["numeric adId", { adId: 12345, rewardType: "FREE_AI_REC" }],
  ])("rejects %s with zero HTTP calls and zero credits", async (_label, input) => {
    const harness = createHarness();

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      input,
    );

    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      status: 400,
    });
    expect(harness.client.getRewardedAdStatus).not.toHaveBeenCalled();
    expectNoStoreCalls(harness.store);
    expect(harness.ledger).toHaveLength(0);
  });

  it("trims a valid adId before verification and storage", async () => {
    const harness = createHarness();

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "  ad_trimmed  ", rewardType: "FREE_AI_REC" },
    );

    expect(result.ok).toBe(true);
    expect(harness.client.getRewardedAdStatus).toHaveBeenCalledWith(
      "ad_trimmed",
    );
    expect(harness.ledger[0]?.adId).toBe("ad_trimmed");
  });
});

describe("createAdsService — Pi Ads Network verification", () => {
  it("fails closed when the Pi Ads HTTP client fails or becomes unavailable", async () => {
    const harness = createHarness({
      clientResult: () => ({
        ok: false,
        reason: "http",
        status: 500,
        message: "upstream error",
      }),
    });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_123", rewardType: "OPERATIONAL_POINTS" },
    );

    expect(result).toMatchObject({
      ok: false,
      code: "VERIFICATION_UNAVAILABLE",
      status: 502,
    });
    expect(harness.store.grantRewardedAdAtomic).not.toHaveBeenCalled();
    expect(harness.ledger).toHaveLength(0);
    expect(harness.users.get("user-1")?.points).toBe(100);
  });

  it("fails closed if the Pi Ads client throws unexpectedly", async () => {
    const harness = createHarness();
    vi.mocked(harness.client.getRewardedAdStatus).mockRejectedValueOnce(
      new Error("socket hang up"),
    );

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_123", rewardType: "OPERATIONAL_POINTS" },
    );

    expect(result).toMatchObject({
      ok: false,
      code: "VERIFICATION_UNAVAILABLE",
      status: 502,
    });
    expect(harness.store.grantRewardedAdAtomic).not.toHaveBeenCalled();
  });

  it.each([
    [
      "revoked",
      { mediator_ack_status: "revoked" as const },
      "AD_REWARD_REVOKED",
      409,
    ],
    [
      "failed",
      { mediator_ack_status: "failed" as const },
      "AD_REWARD_FAILED",
      422,
    ],
    [
      "null",
      { mediator_ack_status: null },
      "AD_REWARD_PENDING",
      409,
    ],
  ])(
    "grants zero credits when mediator_ack_status is %s",
    async (_label, dtoOverride, expectedCode, expectedStatus) => {
      const harness = createHarness({
        clientResult: () => ({
          ok: true,
          dto: makeGrantedDto({ ...dtoOverride, identifier: "ad_123" }),
        }),
      });

      const result = await harness.service.verifyAndGrantRewardedAd(
        { id: "user-1" },
        { adId: "ad_123", rewardType: "OPERATIONAL_POINTS" },
      );

      expect(result).toMatchObject({
        ok: false,
        code: expectedCode,
        status: expectedStatus,
      });
      expect(harness.store.grantRewardedAdAtomic).not.toHaveBeenCalled();
      expect(harness.ledger).toHaveLength(0);
      expect(harness.users.get("user-1")?.points).toBe(100);
      expect(harness.users.get("user-1")?.freeAiRecsRemaining).toBe(0);
    },
  );

  it("grants zero credits when the verified identifier does not match the requested adId", async () => {
    const harness = createHarness({
      clientResult: () => ({
        ok: true,
        dto: makeGrantedDto({ identifier: "different_ad" }),
      }),
    });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_123", rewardType: "FREE_AI_REC" },
    );

    expect(result).toMatchObject({
      ok: false,
      code: "AD_ID_MISMATCH",
      status: 422,
    });
    expect(harness.store.grantRewardedAdAtomic).not.toHaveBeenCalled();
    expect(harness.ledger).toHaveLength(0);
  });

  it("rejects a replayed adId during the pre-check with zero HTTP calls and zero credits", async () => {
    const harness = createHarness();
    await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_replay", rewardType: "OPERATIONAL_POINTS" },
    );
    expect(harness.users.get("user-1")?.points).toBe(102);

    vi.mocked(harness.client.getRewardedAdStatus).mockClear();
    vi.mocked(harness.store.grantRewardedAdAtomic).mockClear();

    const replay = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_replay", rewardType: "OPERATIONAL_POINTS" },
    );

    expect(replay).toMatchObject({
      ok: false,
      code: "AD_ALREADY_CLAIMED",
      status: 409,
    });
    expect(harness.client.getRewardedAdStatus).not.toHaveBeenCalled();
    expect(harness.store.grantRewardedAdAtomic).not.toHaveBeenCalled();
    expect(harness.users.get("user-1")?.points).toBe(102);
    expect(harness.ledger).toHaveLength(1);
  });

  it("returns AD_ALREADY_CLAIMED when the atomic store detects a replay race", async () => {
    const harness = createHarness();
    vi.mocked(harness.store.grantRewardedAdAtomic).mockResolvedValueOnce({
      status: "replay",
    });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_race", rewardType: "FREE_AI_REC" },
    );

    expect(result).toMatchObject({
      ok: false,
      code: "AD_ALREADY_CLAIMED",
      status: 409,
    });
    expect(harness.users.get("user-1")?.freeAiRecsRemaining).toBe(0);
  });
});

describe("createAdsService — UTC daily cap", () => {
  it("allows 3 ads per UTC day and rejects the 4th with zero credits and zero HTTP calls", async () => {
    const harness = createHarness({
      now: new Date("2027-01-02T23:59:00.000Z"),
    });

    for (let index = 1; index <= 3; index += 1) {
      const result = await harness.service.verifyAndGrantRewardedAd(
        { id: "user-1" },
        { adId: `ad_day1_${index}`, rewardType: "FREE_AI_REC" },
      );
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.usedToday).toBe(index);
        expect(result.remainingToday).toBe(3 - index);
      }
    }

    vi.mocked(harness.client.getRewardedAdStatus).mockClear();
    vi.mocked(harness.store.grantRewardedAdAtomic).mockClear();

    const fourth = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_day1_4", rewardType: "FREE_AI_REC" },
    );

    expect(fourth).toMatchObject({
      ok: false,
      code: "DAILY_AD_LIMIT_REACHED",
      status: 429,
    });
    expect(harness.client.getRewardedAdStatus).not.toHaveBeenCalled();
    expect(harness.store.grantRewardedAdAtomic).not.toHaveBeenCalled();
    expect(harness.ledger).toHaveLength(3);
    expect(harness.users.get("user-1")?.freeAiRecsRemaining).toBe(3);

    await expect(
      harness.service.getDailyAdStatus("user-1"),
    ).resolves.toEqual({
      enabled: true,
      usedToday: 3,
      maxPerDay: 3,
      remainingToday: 0,
    });
  });

  it("allows a fresh day after the UTC midnight rollover", async () => {
    const harness = createHarness({
      now: new Date("2027-01-02T23:59:00.000Z"),
    });

    for (let index = 1; index <= 3; index += 1) {
      await harness.service.verifyAndGrantRewardedAd(
        { id: "user-1" },
        { adId: `ad_day1_${index}`, rewardType: "FREE_AI_REC" },
      );
    }
    const capped = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_day1_4", rewardType: "FREE_AI_REC" },
    );
    expect(capped.ok).toBe(false);

    harness.setNow(new Date("2027-01-03T00:00:01.000Z"));

    const fresh = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_day2_1", rewardType: "FREE_AI_REC" },
    );

    expect(fresh.ok).toBe(true);
    if (fresh.ok) {
      expect(fresh.usedToday).toBe(1);
      expect(fresh.remainingToday).toBe(2);
    }
    expect(harness.users.get("user-1")?.freeAiRecsRemaining).toBe(4);
    await expect(
      harness.service.getDailyAdStatus("user-1"),
    ).resolves.toEqual({
      enabled: true,
      usedToday: 1,
      maxPerDay: 3,
      remainingToday: 2,
    });
  });

  it("returns DAILY_AD_LIMIT_REACHED when the atomic store detects a daily-cap race", async () => {
    const harness = createHarness();
    vi.mocked(harness.store.grantRewardedAdAtomic).mockResolvedValueOnce({
      status: "daily_cap_reached",
    });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_cap_race", rewardType: "OPERATIONAL_POINTS" },
    );

    expect(result).toMatchObject({
      ok: false,
      code: "DAILY_AD_LIMIT_REACHED",
      status: 429,
    });
    expect(harness.users.get("user-1")?.points).toBe(100);
  });
});

describe("createAdsService — non-dilutive rewards", () => {
  it("grants +2 Operational Points, passes exact store inputs, and never touches policing or trust fields", async () => {
    const harness = createHarness({ points: 100 });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_points", rewardType: "OPERATIONAL_POINTS" },
    );

    expect(result).toMatchObject({
      ok: true,
      adId: "ad_points",
      rewardType: "OPERATIONAL_POINTS",
      pointsCredited: 2,
      freeAiRecsCredited: 0,
      newPoints: 102,
      newFreeAiRecsRemaining: 0,
      usedToday: 1,
      maxPerDay: 3,
      remainingToday: 2,
    });
    expect(harness.store.grantRewardedAdAtomic).toHaveBeenCalledWith(
      expect.objectContaining({
        adId: "ad_points",
        userId: "user-1",
        rewardType: "OPERATIONAL_POINTS",
        mediatorAckStatus: "granted",
        mediatorGrantedAt: "2027-01-02T23:58:00.000Z",
        maxPerDay: 3,
        pointsPerAd: 2,
        freeAiRecsPerAd: 1,
        pointsSoftCap: 500,
      }),
    );
    expect(harness.users.get("user-1")?.points).toBe(102);
    expect(harness.users.get("user-1")?.policingPoints).toBe(1);
    expect(harness.users.get("user-1")?.trustTier).toBe("RESTRICTED");
    expect(harness.epochShares).toHaveLength(0);
  });

  it("clamps Operational Points at the 500 soft cap", async () => {
    const harness = createHarness({ points: 499 });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_clamp", rewardType: "OPERATIONAL_POINTS" },
    );

    expect(result).toMatchObject({
      ok: true,
      pointsCredited: 1,
      newPoints: 500,
    });
    expect(harness.users.get("user-1")?.points).toBe(500);
  });

  it("rejects OPERATIONAL_POINTS at the 500 soft cap before HTTP and suggests +1 Free AI Tree Rec", async () => {
    const harness = createHarness({ points: 500 });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_at_cap", rewardType: "OPERATIONAL_POINTS" },
    );

    expect(result).toMatchObject({
      ok: false,
      code: "POINTS_SOFT_CAP_REACHED",
      status: 409,
    });
    if (!result.ok) {
      expect(result.message).toContain("Free AI Tree Rec");
      expect(result.message).toContain("500");
    }
    expect(harness.client.getRewardedAdStatus).not.toHaveBeenCalled();
    expect(harness.store.grantRewardedAdAtomic).not.toHaveBeenCalled();
    expect(harness.ledger).toHaveLength(0);
    expect(harness.users.get("user-1")?.points).toBe(500);
  });

  it("returns POINTS_SOFT_CAP_REACHED when the atomic store detects the soft cap race", async () => {
    const harness = createHarness({ points: 498 });
    vi.mocked(harness.store.grantRewardedAdAtomic).mockResolvedValueOnce({
      status: "soft_cap_reached",
    });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_soft_race", rewardType: "OPERATIONAL_POINTS" },
    );

    expect(result).toMatchObject({
      ok: false,
      code: "POINTS_SOFT_CAP_REACHED",
      status: 409,
    });
    if (!result.ok) {
      expect(result.message).toContain("Free AI Tree Rec");
    }
    expect(harness.users.get("user-1")?.points).toBe(498);
  });

  it("grants +1 Free AI Tree Rec without changing points, policing points, or trust tier", async () => {
    const harness = createHarness({ points: 100, freeAiRecs: 0 });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_freerec", rewardType: "FREE_AI_REC" },
    );

    expect(result).toMatchObject({
      ok: true,
      adId: "ad_freerec",
      rewardType: "FREE_AI_REC",
      pointsCredited: 0,
      freeAiRecsCredited: 1,
      newPoints: 100,
      newFreeAiRecsRemaining: 1,
    });
    expect(harness.users.get("user-1")?.points).toBe(100);
    expect(harness.users.get("user-1")?.freeAiRecsRemaining).toBe(1);
    expect(harness.users.get("user-1")?.policingPoints).toBe(1);
    expect(harness.users.get("user-1")?.trustTier).toBe("RESTRICTED");
    expect(harness.epochShares).toHaveLength(0);
    expect(harness.ledger[0]).toMatchObject({
      adId: "ad_freerec",
      rewardType: "FREE_AI_REC",
      pointsCredited: 0,
      freeAiRecsCredited: 1,
      mediatorAckStatus: "granted",
    });
  });

  it("does not enforce the Operational Points soft cap for FREE_AI_REC at 500 points", async () => {
    const harness = createHarness({ points: 500 });

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_freerec_cap", rewardType: "FREE_AI_REC" },
    );

    expect(result.ok).toBe(true);
    expect(harness.users.get("user-1")?.freeAiRecsRemaining).toBe(1);
    expect(harness.users.get("user-1")?.points).toBe(500);
  });

  it("handles a missing user cleanly with zero credits", async () => {
    const harness = createHarness();
    harness.users.delete("user-1");

    const result = await harness.service.verifyAndGrantRewardedAd(
      { id: "user-1" },
      { adId: "ad_no_user", rewardType: "FREE_AI_REC" },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("USER_NOT_FOUND");
      expect(result.status).toBe(404);
    }
    expect(harness.ledger).toHaveLength(0);
  });
});
