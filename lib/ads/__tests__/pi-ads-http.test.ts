import { describe, expect, it, vi } from "vitest";

import {
  buildPiAdsStatusUrl,
  createPiAdsHttpClient,
  type PiAdsFetchLike,
} from "@/lib/ads/pi-ads-http";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeGrantedDto(overrides: Record<string, unknown> = {}) {
  return {
    identifier: "ad_123",
    mediator_ack_status: "granted",
    mediator_granted_at: "2027-01-02T11:59:00.000Z",
    mediator_revoked_at: null,
    ...overrides,
  };
}

describe("buildPiAdsStatusUrl", () => {
  const expected =
    "https://api.minepi.com/v2/ads_network/status/ad_123";

  it.each([
    "https://api.minepi.com",
    "https://api.minepi.com/",
    "https://api.minepi.com/v2",
    "https://api.minepi.com/v2/",
    "https://api.minepi.com/v2///",
  ])("normalizes %s without duplicating /v2", (baseUrl) => {
    const url = buildPiAdsStatusUrl(baseUrl, "ad_123");
    expect(url).toBe(expected);
    expect(url).not.toContain("/v2/v2");
  });

  it("encodes the adId as a single path segment", () => {
    expect(
      buildPiAdsStatusUrl("https://api.minepi.com", "ad/with?chars#x"),
    ).toBe(
      "https://api.minepi.com/v2/ads_network/status/ad%2Fwith%3Fchars%23x",
    );
  });

  it("rejects a blank base URL", () => {
    expect(() => buildPiAdsStatusUrl("   ", "ad_123")).toThrow();
  });
});

describe("createPiAdsHttpClient", () => {
  it("calls GET /v2/ads_network/status/{adId} with Authorization: Key <apiKey> and parses a granted DTO", async () => {
    const dto = makeGrantedDto();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl: PiAdsFetchLike = vi.fn(async (url, init) => {
      calls.push({ url, init });
      return jsonResponse(dto);
    });

    const client = createPiAdsHttpClient({
      apiKey: "server-api-key",
      baseUrl: "https://api.minepi.com/v2/",
      fetchFn: fetchImpl,
    });

    const result = await client.getRewardedAdStatus("ad_123");

    expect(result).toEqual({ ok: true, dto });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://api.minepi.com/v2/ads_network/status/ad_123",
    );
    expect(calls[0].init?.method).toBe("GET");
    expect(calls[0].init?.redirect).toBe("error");
    expect(calls[0].init?.headers).toMatchObject({
      Authorization: "Key server-api-key",
    });
  });

  it("defaults the base URL to https://api.minepi.com when omitted", async () => {
    const fetchImpl: PiAdsFetchLike = vi
      .fn()
      .mockResolvedValue(jsonResponse(makeGrantedDto()));
    const client = createPiAdsHttpClient({
      apiKey: "server-api-key",
      fetchFn: fetchImpl,
    });

    await client.getRewardedAdStatus("ad_123");

    expect(vi.mocked(fetchImpl).mock.calls[0]?.[0]).toBe(
      "https://api.minepi.com/v2/ads_network/status/ad_123",
    );
  });

  it("accepts null mediator timestamps and null mediator_ack_status", async () => {
    const dto = makeGrantedDto({
      mediator_ack_status: null,
      mediator_granted_at: null,
      mediator_revoked_at: "2027-01-02T12:00:00.000Z",
    });
    const fetchImpl: PiAdsFetchLike = vi
      .fn()
      .mockResolvedValue(jsonResponse(dto));
    const client = createPiAdsHttpClient({
      apiKey: "server-api-key",
      fetchFn: fetchImpl,
    });

    const result = await client.getRewardedAdStatus("ad_123");

    expect(result).toEqual({ ok: true, dto });
  });

  it.each([400, 401, 403, 404, 429, 500, 503])(
    "fails closed on non-200 HTTP status %s",
    async (status) => {
      const fetchImpl: PiAdsFetchLike = vi
        .fn()
        .mockResolvedValue(jsonResponse({ error: "nope" }, status));
      const client = createPiAdsHttpClient({
        apiKey: "server-api-key",
        fetchFn: fetchImpl,
      });

      const result = await client.getRewardedAdStatus("ad_123");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toBe("http");
        expect(result.status).toBe(status);
      }
    },
  );

  it("fails closed when the response JSON is malformed", async () => {
    const fetchImpl: PiAdsFetchLike = vi.fn(async () => {
      return new Response("{not-json", {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const client = createPiAdsHttpClient({
      apiKey: "server-api-key",
      fetchFn: fetchImpl,
    });

    const result = await client.getRewardedAdStatus("ad_123");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("malformed");
    }
  });

  it.each([
    ["missing identifier", { mediator_ack_status: "granted" }],
    ["empty identifier", { identifier: "" }],
    ["invalid ack status", { mediator_ack_status: "approved" }],
    ["non-string granted timestamp", { mediator_granted_at: 12345 }],
    ["non-string revoked timestamp", { mediator_revoked_at: 12345 }],
  ])("fails closed on schema-invalid response (%s)", async (_label, body) => {
    const fetchImpl: PiAdsFetchLike = vi
      .fn()
      .mockResolvedValue(jsonResponse(body));
    const client = createPiAdsHttpClient({
      apiKey: "server-api-key",
      fetchFn: fetchImpl,
    });

    const result = await client.getRewardedAdStatus("ad_123");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("malformed");
    }
  });

  it("fails closed when fetch rejects or times out", async () => {
    const fetchImpl: PiAdsFetchLike = vi
      .fn()
      .mockRejectedValue(new Error("network down"));
    const client = createPiAdsHttpClient({
      apiKey: "server-api-key",
      fetchFn: fetchImpl,
    });

    const result = await client.getRewardedAdStatus("ad_123");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("network");
    }
  });

  it("rejects an empty API key", () => {
    expect(() =>
      createPiAdsHttpClient({
        apiKey: "   ",
        fetchFn: vi.fn() as unknown as PiAdsFetchLike,
      }),
    ).toThrow();
  });
});
