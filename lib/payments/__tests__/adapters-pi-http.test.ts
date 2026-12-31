import { describe, expect, it, vi } from "vitest";

import {
  createHorizonAdapter,
  createLocationIqGeocoder,
  createPiPlatformAdapter,
} from "@/lib/payments/adapters";
import { normalizeIsoCountryCode } from "@/lib/payments/adapters/pi-http";
import { PaymentPortError } from "@/lib/payments/types";
import { makePaymentDto } from "./fixtures";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function statusResponse(status: number): Response {
  return new Response(status >= 500 ? "error" : null, { status });
}

type FetchCall = { url: string; init?: RequestInit };

function createFetchMock(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response,
) {
  const calls: FetchCall[] = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  });
  return { fetchImpl, calls };
}

describe("createHorizonAdapter", () => {
  const TX_URL = "https://api.testnet.minepi.com/transactions/abc123";

  it("fetches the transaction and operations with redirect error and parses them", async () => {
    const { fetchImpl, calls } = createFetchMock((url) => {
      if (url === TX_URL) {
        return jsonResponse({
          hash: "abc123",
          successful: true,
          memo_type: "text",
          memo: "pay-1",
          extra_field: "ignored",
        });
      }
      if (url === `${TX_URL}/operations?limit=200`) {
        return jsonResponse({
          _embedded: {
            records: [
              {
                type: "payment",
                asset_type: "native",
                to: "GAPPWALLET",
                amount: "10.0000000",
                id: "op-1",
              },
              {
                type: "manage_data",
                asset_type: "native",
                to: "GOTHER",
                amount: "0.0000000",
                id: "op-2",
              },
            ],
          },
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });

    const adapter = createHorizonAdapter({ fetchImpl, timeoutMs: 1000 });
    const tx = await adapter.getTransaction(TX_URL);

    expect(calls.map((call) => call.url)).toEqual([
      TX_URL,
      `${TX_URL}/operations?limit=200`,
    ]);
    for (const call of calls) {
      expect(call.init?.redirect).toBe("error");
    }
    expect(tx).toEqual({
      hash: "abc123",
      successful: true,
      memoType: "text",
      memo: "pay-1",
      operations: [
        {
          type: "payment",
          assetType: "native",
          to: "GAPPWALLET",
          amount: "10.0000000",
        },
        {
          type: "manage_data",
          assetType: "native",
          to: "GOTHER",
          amount: "0.0000000",
        },
      ],
    });
  });

  it("maps 404 to PaymentPortError(horizon, not_found)", async () => {
    const { fetchImpl } = createFetchMock(() => statusResponse(404));
    const adapter = createHorizonAdapter({ fetchImpl });
    await expect(adapter.getTransaction(TX_URL)).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "horizon",
      reason: "not_found",
    });
    await expect(adapter.getTransaction(TX_URL)).rejects.toBeInstanceOf(
      PaymentPortError,
    );
  });

  it("maps network errors and 5xx to unavailable", async () => {
    const network = createFetchMock(() => {
      throw new Error("network down");
    });
    await expect(
      createHorizonAdapter({ fetchImpl: network.fetchImpl }).getTransaction(
        TX_URL,
      ),
    ).rejects.toMatchObject({ port: "horizon", reason: "unavailable" });

    const server = createFetchMock(() => statusResponse(503));
    await expect(
      createHorizonAdapter({ fetchImpl: server.fetchImpl }).getTransaction(
        TX_URL,
      ),
    ).rejects.toMatchObject({ port: "horizon", reason: "unavailable" });
  });

  it("maps malformed responses and timeouts to unavailable", async () => {
    const malformed = createFetchMock((url) =>
      jsonResponse(
        url === TX_URL
          ? { hash: "abc123" }
          : { _embedded: { records: [] } },
      ),
    );
    await expect(
      createHorizonAdapter({ fetchImpl: malformed.fetchImpl }).getTransaction(
        TX_URL,
      ),
    ).rejects.toMatchObject({ port: "horizon", reason: "unavailable" });

    const hanging = createFetchMock(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("aborted"));
          });
        }),
    );
    await expect(
      createHorizonAdapter({
        fetchImpl: hanging.fetchImpl,
        timeoutMs: 5,
      }).getTransaction(TX_URL),
    ).rejects.toMatchObject({ port: "horizon", reason: "unavailable" });
  });
});

describe("createPiPlatformAdapter", () => {
  const BASE_URL = "https://api.testnet.minepi.com/v2/";

  it("maps Pi payment DTOs for getPayment", async () => {
    const { fetchImpl, calls } = createFetchMock(() =>
      jsonResponse(
        makePaymentDto({
          identifier: "pay-1",
          transaction: {
            txid: "tx-1",
            verified: true,
            _link: "https://api.testnet.minepi.com/transactions/tx-1",
          },
        }),
      ),
    );
    const adapter = createPiPlatformAdapter({
      apiKey: "test-key",
      baseUrl: BASE_URL,
      fetchImpl,
    });

    const snapshot = await adapter.getPayment("pay-1");

    expect(calls[0]?.url).toBe(
      "https://api.testnet.minepi.com/v2/payments/pay-1",
    );
    expect(calls[0]?.init?.method).toBe("GET");
    expect(calls[0]?.init?.headers).toMatchObject({
      Authorization: "Key test-key",
    });
    expect(snapshot).toEqual({
      paymentId: "pay-1",
      uid: "uid-1",
      amount: 10,
      direction: "user_to_app",
      type: "DONATE",
      purposeId: "user-1",
      toAddress: "GAPPWALLET",
      status: {
        developerApproved: false,
        transactionVerified: false,
        developerCompleted: false,
        cancelled: false,
        userCancelled: false,
      },
      transaction: {
        txid: "tx-1",
        verified: true,
        txUrl: "https://api.testnet.minepi.com/transactions/tx-1",
      },
    });
  });

  it("posts approve, complete, and cancel requests", async () => {
    const { fetchImpl, calls } = createFetchMock(() =>
      jsonResponse({ ok: true }),
    );
    const adapter = createPiPlatformAdapter({
      apiKey: "test-key",
      baseUrl: BASE_URL,
      fetchImpl,
    });

    await adapter.approve("pay-1");
    await adapter.complete("pay-1", "tx-1");
    await adapter.cancel("pay-1");

    expect(calls.map((call) => call.url)).toEqual([
      "https://api.testnet.minepi.com/v2/payments/pay-1/approve",
      "https://api.testnet.minepi.com/v2/payments/pay-1/complete",
      "https://api.testnet.minepi.com/v2/payments/pay-1/cancel",
    ]);
    expect(calls[1]?.init?.method).toBe("POST");
    expect(calls[1]?.init?.body).toBe(JSON.stringify({ txid: "tx-1" }));
    expect(calls[1]?.init?.headers).toMatchObject({
      Authorization: "Key test-key",
      "Content-Type": "application/json",
    });
  });

  it("maps 404 to not_found and other errors to unavailable", async () => {
    const notFound = createFetchMock(() => statusResponse(404));
    await expect(
      createPiPlatformAdapter({
        apiKey: "k",
        baseUrl: BASE_URL,
        fetchImpl: notFound.fetchImpl,
      }).getPayment("missing"),
    ).rejects.toMatchObject({ port: "pi_platform", reason: "not_found" });

    const unavailable = createFetchMock(() => statusResponse(500));
    await expect(
      createPiPlatformAdapter({
        apiKey: "k",
        baseUrl: BASE_URL,
        fetchImpl: unavailable.fetchImpl,
      }).approve("pay-1"),
    ).rejects.toMatchObject({ port: "pi_platform", reason: "unavailable" });

    const malformed = createFetchMock(() => jsonResponse({ identifier: "pay-1" }));
    await expect(
      createPiPlatformAdapter({
        apiKey: "k",
        baseUrl: BASE_URL,
        fetchImpl: malformed.fetchImpl,
      }).getPayment("pay-1"),
    ).rejects.toMatchObject({ port: "pi_platform", reason: "unavailable" });
  });
});

describe("createLocationIqGeocoder", () => {
  it("returns display_name on 200", async () => {
    const { fetchImpl, calls } = createFetchMock(() =>
      jsonResponse({ display_name: "Nairobi, Kenya" }),
    );
    const geocoder = createLocationIqGeocoder({
      token: "test-token",
      fetchImpl,
    });

    await expect(
      geocoder.reverse({ latitude: -1.2921, longitude: 36.8219 }),
    ).resolves.toBe("Nairobi, Kenya");

    const url = new URL(calls[0]!.url);
    expect(url.origin).toBe("https://eu1.locationiq.com");
    expect(url.pathname).toBe("/v1/reverse");
    expect(url.searchParams.get("key")).toBe("test-token");
    expect(url.searchParams.get("lat")).toBe("-1.2921");
    expect(url.searchParams.get("lon")).toBe("36.8219");
    expect(url.searchParams.get("format")).toBe("json");
    expect(url.searchParams.get("addressdetails")).toBe("1");
  });

  it("reverseCountryCode requests addressdetails=1 and normalizes lowercase ISO-2", async () => {
    const { fetchImpl, calls } = createFetchMock(() =>
      jsonResponse({
        display_name: "Lagos, Nigeria",
        address: { country_code: "ng" },
      }),
    );
    const geocoder = createLocationIqGeocoder({
      token: "test-token",
      fetchImpl,
    });

    await expect(
      geocoder.reverseCountryCode!({ latitude: 6.5244, longitude: 3.3792 }),
    ).resolves.toBe("NG");

    const url = new URL(calls[0]!.url);
    expect(url.origin).toBe("https://eu1.locationiq.com");
    expect(url.pathname).toBe("/v1/reverse");
    expect(url.searchParams.get("addressdetails")).toBe("1");
    expect(url.searchParams.get("format")).toBe("json");
  });

  it("reverseCountryCode returns null for missing or malformed country_code", async () => {
    for (const payload of [
      { display_name: "No address" },
      { address: {} },
      { address: { country_code: null } },
      { address: { country_code: "Nigeria" } },
      { address: { country_code: "12" } },
      { address: { country_code: "nga" } },
    ]) {
      const { fetchImpl } = createFetchMock(() => jsonResponse(payload));
      const geocoder = createLocationIqGeocoder({
        token: "test-token",
        fetchImpl,
      });
      await expect(
        geocoder.reverseCountryCode!({ latitude: 1, longitude: 2 }),
      ).resolves.toBeNull();
    }
  });

  it("reverseCountryCode returns null on HTTP non-OK, network errors, and timeouts", async () => {
    const serverError = createFetchMock(() => statusResponse(500));
    await expect(
      createLocationIqGeocoder({
        token: "t",
        fetchImpl: serverError.fetchImpl,
      }).reverseCountryCode!({ latitude: 1, longitude: 2 }),
    ).resolves.toBeNull();

    const networkError = createFetchMock(() => {
      throw new Error("network down");
    });
    await expect(
      createLocationIqGeocoder({
        token: "t",
        fetchImpl: networkError.fetchImpl,
      }).reverseCountryCode!({ latitude: 1, longitude: 2 }),
    ).resolves.toBeNull();

    const hanging = createFetchMock(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("aborted"));
          });
        }),
    );
    await expect(
      createLocationIqGeocoder({
        token: "t",
        fetchImpl: hanging.fetchImpl,
        timeoutMs: 5,
      }).reverseCountryCode!({ latitude: 1, longitude: 2 }),
    ).resolves.toBeNull();
  });

  it("reverse() still returns display_name unchanged", async () => {
    const { fetchImpl } = createFetchMock(() =>
      jsonResponse({
        display_name: "Nairobi, Kenya",
        address: { country_code: "ke" },
      }),
    );
    const geocoder = createLocationIqGeocoder({
      token: "test-token",
      fetchImpl,
    });
    await expect(
      geocoder.reverse({ latitude: -1.2921, longitude: 36.8219 }),
    ).resolves.toBe("Nairobi, Kenya");
  });

  it("returns null on non-2xx, network errors, malformed bodies, and timeouts", async () => {
    const serverError = createFetchMock(() => statusResponse(500));
    await expect(
      createLocationIqGeocoder({
        token: "t",
        fetchImpl: serverError.fetchImpl,
      }).reverse({ latitude: 1, longitude: 2 }),
    ).resolves.toBeNull();

    const networkError = createFetchMock(() => {
      throw new Error("network down");
    });
    await expect(
      createLocationIqGeocoder({
        token: "t",
        fetchImpl: networkError.fetchImpl,
      }).reverse({ latitude: 1, longitude: 2 }),
    ).resolves.toBeNull();

    const malformed = createFetchMock(() => new Response("not json"));
    await expect(
      createLocationIqGeocoder({
        token: "t",
        fetchImpl: malformed.fetchImpl,
      }).reverse({ latitude: 1, longitude: 2 }),
    ).resolves.toBeNull();

    const hanging = createFetchMock(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("aborted"));
          });
        }),
    );
    await expect(
      createLocationIqGeocoder({
        token: "t",
        fetchImpl: hanging.fetchImpl,
        timeoutMs: 5,
      }).reverse({ latitude: 1, longitude: 2 }),
    ).resolves.toBeNull();
  });
});

describe("normalizeIsoCountryCode", () => {
  it("normalizes strict two-letter codes and rejects everything else", () => {
    expect(normalizeIsoCountryCode("ng")).toBe("NG");
    expect(normalizeIsoCountryCode("KE")).toBe("KE");
    expect(normalizeIsoCountryCode(" k e ")).toBeNull();
    expect(normalizeIsoCountryCode("Nigeria")).toBeNull();
    expect(normalizeIsoCountryCode("12")).toBeNull();
    expect(normalizeIsoCountryCode("nga")).toBeNull();
    expect(normalizeIsoCountryCode(null)).toBeNull();
    expect(normalizeIsoCountryCode(undefined)).toBeNull();
    expect(normalizeIsoCountryCode(42)).toBeNull();
  });
});
