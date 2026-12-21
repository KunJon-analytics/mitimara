import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import type { Caller } from "@/lib/auth/core";
import type { HttpAuth } from "@/lib/auth/http";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  STARTER_POINTS,
  localBountyLogicConfig,
  subscriptionConfig,
} from "@/config/rules";
import {
  createInngestPaymentEvents,
  createInngestStepPort,
  createLocationIqGeocoder,
  createPiPayoutAdapter,
  createPiPlatformAdapter,
  createPrismaPaymentStores,
  createHorizonAdapter,
  withSerializableRetry,
  type PiBackendLike,
} from "@/lib/payments/adapters";
import {
  createPaymentHttp,
  parseCompletePaymentBody,
  parseIncompletePaymentBody,
  parsePaymentIdBody,
} from "@/lib/payments/http";
import {
  decideExchangeSettle,
  floorToStroops,
} from "@/lib/payments/rules";
import {
  PaymentPortError,
  type BountyClaimDecision,
  type ExchangeReserveDecision,
  type PaymentCaller,
  type PaymentEvent,
  type PaymentFailure,
  type PaymentSettlement,
  type PiPaymentSnapshot,
} from "@/lib/payments/types";

const TREE_REWARD_POT_NAME = "Planter / Verifier Rewards Pot";
const NOW = new Date("2026-12-21T12:00:00.000Z");

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function statusResponse(status: number): Response {
  return new Response(status >= 500 ? "error" : null, { status });
}

function expectBadRequest(fn: () => unknown): void {
  let thrown: unknown;
  try {
    fn();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(Error);
  expect((thrown as { status?: unknown }).status).toBe(400);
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

function makePaymentDto(overrides: Record<string, unknown> = {}) {
  return {
    identifier: "pay-1",
    user_uid: "uid-1",
    amount: 10,
    memo: "memo",
    metadata: { type: "DONATE", purpose: "user-1" },
    from_address: "GFROM",
    to_address: "GAPPWALLET",
    direction: "user_to_app",
    created_at: "2026-12-21T00:00:00.000Z",
    network: "Pi Testnet",
    status: {
      developer_approved: false,
      transaction_verified: false,
      developer_completed: false,
      cancelled: false,
      user_cancelled: false,
    },
    transaction: null,
    ...overrides,
  };
}

function makeSnapshot(
  overrides: Partial<PiPaymentSnapshot> = {},
): PiPaymentSnapshot {
  return {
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
    transaction: null,
    ...overrides,
  };
}

const CALLER: Caller = {
  id: "user-1",
  uid: "uid-1",
  username: "alice",
  points: 200,
  policingPoints: 1,
  isAdmin: false,
};

const PAYMENT_CALLER: PaymentCaller = { id: CALLER.id, uid: CALLER.uid };

describe("payment HTTP body parsers", () => {
  it("parses paymentId and strips extra request fields", () => {
    expect(
      parsePaymentIdBody({
        paymentId: " pay-1 ",
        txURL: "https://evil.example/transactions/abc",
        amount: 999,
        metadata: { type: "DONATE", purpose: "other" },
      }),
    ).toBe("pay-1");
  });

  it("rejects missing, blank, and non-object paymentId bodies", () => {
    for (const body of [
      null,
      undefined,
      "pay-1",
      7,
      [],
      {},
      { paymentId: "   " },
      { paymentId: 42 },
    ]) {
      expectBadRequest(() => parsePaymentIdBody(body));
    }
  });

  it("parses complete payment bodies and strips extra fields", () => {
    expect(
      parseCompletePaymentBody({
        paymentId: "pay-1",
        txid: " tx-1 ",
        txURL: "https://evil.example/transactions/abc",
        amount: 1,
        metadata: { type: "DONATE" },
      }),
    ).toEqual({ paymentId: "pay-1", txid: "tx-1" });

    const withoutTxid = parseCompletePaymentBody({ paymentId: "pay-1" });
    expect(withoutTxid).toEqual({ paymentId: "pay-1" });
    expect("txid" in withoutTxid).toBe(false);
  });

  it("rejects malformed complete payment bodies", () => {
    for (const body of [
      null,
      [],
      "pay-1",
      {},
      { paymentId: "" },
      { paymentId: 12 },
      { paymentId: "pay-1", txid: 12 },
      { paymentId: "pay-1", txid: "   " },
    ]) {
      expectBadRequest(() => parseCompletePaymentBody(body));
    }
  });

  it("parses incomplete bodies from paymentId or legacy payment.identifier", () => {
    expect(
      parseIncompletePaymentBody({
        paymentId: "pay-1",
        payment: { identifier: "legacy-1" },
        transaction: { _link: "https://evil.example" },
        txURL: "https://evil.example",
        amount: 99,
        metadata: { type: "DONATE" },
      }),
    ).toBe("pay-1");

    expect(
      parseIncompletePaymentBody({
        payment: {
          identifier: "legacy-1",
          transaction: { txid: "tx-1", _link: "https://evil.example" },
        },
        txURL: "https://evil.example",
        amount: 99,
        metadata: { type: "DONATE" },
      }),
    ).toBe("legacy-1");
  });

  it("rejects malformed incomplete bodies", () => {
    for (const body of [
      null,
      undefined,
      "pay-1",
      [],
      {},
      { paymentId: "   " },
      { paymentId: 12 },
      { payment: {} },
      { payment: null },
      { payment: { identifier: "" } },
      { payment: { identifier: 12 } },
    ]) {
      expectBadRequest(() => parseIncompletePaymentBody(body));
    }
  });
});

type FakeSettlement = {
  [K in keyof PaymentSettlement]: ReturnType<typeof vi.fn>;
};

function createFakeSettlement(): FakeSettlement {
  return {
    approveU2A: vi.fn(),
    completeU2A: vi.fn(),
    cancelU2A: vi.fn(),
    recoverIncomplete: vi.fn(),
    claimReward: vi.fn(),
    initiateExchange: vi.fn(),
  };
}

function asSettlement(settlement: FakeSettlement): PaymentSettlement {
  return settlement as unknown as PaymentSettlement;
}

function createFakeHttpAuth(caller: Caller = CALLER) {
  const withCaller = vi.fn(
    <Ctx>(
      handler: (
        request: Request,
        authenticatedCaller: Caller,
        context: Ctx,
      ) => Promise<Response>,
    ) =>
      (request: Request, context: Ctx) =>
        handler(request, caller, context),
  );
  return {
    auth: { withCaller } as unknown as Pick<HttpAuth, "withCaller">,
    withCaller,
  };
}

function makeRequest(body?: unknown): Request {
  if (body === undefined) {
    return new Request("https://app.example/api/payments", { method: "POST" });
  }
  return new Request("https://app.example/api/payments", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("createPaymentHttp", () => {
  it("delegates auth, parses JSON, and maps ok results to 200", async () => {
    const settlement = createFakeSettlement();
    settlement.approveU2A.mockResolvedValue({
      ok: true,
      paymentId: "pay-1",
      alreadyApproved: true,
    });
    const { auth, withCaller } = createFakeHttpAuth();
    const getSettlement = vi.fn(() => asSettlement(settlement));
    const http = createPaymentHttp(getSettlement, () => auth);

    const handler = http.withPayment(async (_request, caller, _context, body, s) => {
      const paymentId = parsePaymentIdBody(body);
      return s.approveU2A(caller, paymentId);
    });
    const response = await handler(
      makeRequest({
        paymentId: "pay-1",
        txURL: "https://evil.example",
        amount: 999,
        metadata: { type: "X" },
      }) as never,
      {},
    );

    expect(withCaller).toHaveBeenCalledTimes(1);
    expect(getSettlement).toHaveBeenCalledTimes(1);
    expect(settlement.approveU2A).toHaveBeenCalledWith(
      expect.objectContaining(PAYMENT_CALLER),
      "pay-1",
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      paymentId: "pay-1",
      alreadyApproved: true,
    });
  });

  it("maps PaymentFailure to its exact status and optional flags", async () => {
    const cases: Array<{
      failure: PaymentFailure;
      expected: Record<string, unknown>;
    }> = [
      {
        failure: {
          ok: false,
          failure: "provider_unavailable",
          status: 503,
          message: "Pi complete failed",
          retryable: true,
          committed: true,
        },
        expected: {
          success: false,
          error: "Pi complete failed",
          retryable: true,
          committed: true,
        },
      },
      {
        failure: {
          ok: false,
          failure: "payment_conflict",
          status: 409,
          message: "Already completed",
        },
        expected: { success: false, error: "Already completed" },
      },
      {
        failure: {
          ok: false,
          failure: "forbidden",
          status: 403,
          message: "Wrong user",
        },
        expected: { success: false, error: "Wrong user" },
      },
      {
        failure: {
          ok: false,
          failure: "not_found",
          status: 404,
          message: "Not found",
        },
        expected: { success: false, error: "Not found" },
      },
    ];

    for (const { failure, expected } of cases) {
      const settlement = createFakeSettlement();
      settlement.completeU2A.mockResolvedValue(failure);
      const { auth } = createFakeHttpAuth();
      const http = createPaymentHttp(
        () => asSettlement(settlement),
        () => auth,
      );
      const handler = http.withPayment(
        async (_request, caller, _context, _body, s) =>
          s.completeU2A(caller, { paymentId: "pay-1" }),
      );
      const response = await handler(makeRequest({ paymentId: "pay-1" }) as never, {});
      expect(response.status).toBe(failure.status);
      await expect(response.json()).resolves.toEqual(expected);
    }
  });

  it("returns 400 for invalid JSON and invalid bodies", async () => {
    const settlement = createFakeSettlement();
    const { auth } = createFakeHttpAuth();
    const http = createPaymentHttp(
      () => asSettlement(settlement),
      () => auth,
    );
    const handler = http.withPayment(
      async (_request, caller, _context, body, s) => {
        const paymentId = parsePaymentIdBody(body);
        return s.approveU2A(caller, paymentId);
      },
    );

    const invalidJson = await handler(makeRequest("{not json") as never, {});
    expect(invalidJson.status).toBe(400);
    await expect(invalidJson.json()).resolves.toEqual({
      success: false,
      error: "Invalid JSON body",
    });

    const missingId = await handler(makeRequest({ txURL: "https://evil" }) as never, {});
    expect(missingId.status).toBe(400);
    const missingJson = (await missingId.json()) as { success: boolean; error: string };
    expect(missingJson.success).toBe(false);
    expect(typeof missingJson.error).toBe("string");
    expect(settlement.approveU2A).not.toHaveBeenCalled();
  });

  it("catches unexpected errors as 500", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const settlement = createFakeSettlement();
      settlement.approveU2A.mockRejectedValue(new Error("db exploded"));
      const { auth } = createFakeHttpAuth();
      const http = createPaymentHttp(
        () => asSettlement(settlement),
        () => auth,
      );
      const handler = http.withPayment(async (_request, caller, _context, _body, s) =>
        s.approveU2A(caller, "pay-1"),
      );
      const response = await handler(makeRequest({ paymentId: "pay-1" }) as never, {});
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        success: false,
        error: "Internal server error",
      });
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("runs withAnonymousPayment without withCaller", async () => {
    const settlement = createFakeSettlement();
    settlement.recoverIncomplete.mockResolvedValue({
      ok: true,
      paymentId: "pay-1",
      outcome: "completed",
    });
    const { auth, withCaller } = createFakeHttpAuth();
    const http = createPaymentHttp(
      () => asSettlement(settlement),
      () => auth,
    );
    const handler = http.withAnonymousPayment(
      async (_request, _context, body, s) => {
        const paymentId = parseIncompletePaymentBody(body);
        return s.recoverIncomplete(paymentId);
      },
    );
    const response = await handler(
      makeRequest({ payment: { identifier: "pay-1" } }) as never,
      {},
    );
    expect(withCaller).not.toHaveBeenCalled();
    expect(settlement.recoverIncomplete).toHaveBeenCalledWith("pay-1");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      paymentId: "pay-1",
      outcome: "completed",
    });
  });
});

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

type MockedPiClient = {
  [K in keyof PiBackendLike]: ReturnType<typeof vi.fn>;
};

function createFakePiClient(): MockedPiClient {
  return {
    getIncompleteServerPayments: vi.fn(async () => ({
      incomplete_server_payments: [],
    })),
    getPayment: vi.fn(async () => makePaymentDto()),
    createPayment: vi.fn(async () => "pay-new"),
    submitPayment: vi.fn(async () => "tx-submit"),
    completePayment: vi.fn(async () => ({
      transaction: { txid: "tx-complete" },
    })),
    cancelPayment: vi.fn(async () => ({})),
  };
}

function setupPayoutAdapter(client: MockedPiClient) {
  const createClientSpy = vi.fn(() => client as unknown as PiBackendLike);
  const adapter = createPiPayoutAdapter({
    apiKey: "api-key",
    walletSecret: "wallet-secret",
    createClient: createClientSpy,
  });
  return { adapter, createClientSpy };
}

describe("createPiPayoutAdapter", () => {
  it("lazily creates the client and unwraps incomplete_server_payments and arrays", async () => {
    const client = createFakePiClient();
    const first = makePaymentDto({ identifier: "pay-1" });
    const second = makePaymentDto({ identifier: "pay-2" });
    client.getIncompleteServerPayments.mockResolvedValueOnce({
      incomplete_server_payments: [first, second],
    });
    const { adapter, createClientSpy } = setupPayoutAdapter(client);

    expect(createClientSpy).not.toHaveBeenCalled();

    const wrapped = await adapter.listIncomplete();
    expect(wrapped.map((payment) => payment.paymentId)).toEqual([
      "pay-1",
      "pay-2",
    ]);
    expect(createClientSpy).toHaveBeenCalledTimes(1);

    client.getIncompleteServerPayments.mockResolvedValueOnce([second]);
    const arrayShape = await adapter.listIncomplete();
    expect(arrayShape.map((payment) => payment.paymentId)).toEqual(["pay-2"]);
    expect(createClientSpy).toHaveBeenCalledTimes(1);
  });

  it("maps getPayment and createPayment/submitPayment/cancelPayment", async () => {
    const client = createFakePiClient();
    client.getPayment.mockResolvedValue(
      makePaymentDto({
        identifier: "pay-9",
        direction: "app_to_user",
        metadata: { type: "CLAIM_REWARD", purpose: "reward-1" },
        transaction: {
          txid: "tx-9",
          verified: true,
          _link: "https://api.testnet.minepi.com/transactions/tx-9",
        },
      }),
    );
    const { adapter } = setupPayoutAdapter(client);

    const snapshot = await adapter.getPayment("pay-9");
    expect(snapshot).toEqual({
      paymentId: "pay-9",
      uid: "uid-1",
      amount: 10,
      direction: "app_to_user",
      type: "CLAIM_REWARD",
      purposeId: "reward-1",
      toAddress: "GAPPWALLET",
      status: {
        developerApproved: false,
        transactionVerified: false,
        developerCompleted: false,
        cancelled: false,
        userCancelled: false,
      },
      transaction: {
        txid: "tx-9",
        verified: true,
        txUrl: "https://api.testnet.minepi.com/transactions/tx-9",
      },
    });

    await expect(
      adapter.createPayment({
        amount: 1.25,
        memo: "Reward",
        purpose: "reward-1",
        type: "CLAIM_REWARD",
        uid: "uid-1",
      }),
    ).resolves.toBe("pay-new");
    expect(client.createPayment).toHaveBeenCalledWith({
      amount: 1.25,
      memo: "Reward",
      metadata: { purpose: "reward-1", type: "CLAIM_REWARD" },
      uid: "uid-1",
    });

    await expect(adapter.submitPayment("pay-new")).resolves.toBe("tx-submit");
    expect(client.submitPayment).toHaveBeenCalledWith("pay-new");

    await adapter.cancelPayment("pay-new");
    expect(client.cancelPayment).toHaveBeenCalledWith("pay-new");
  });

  it("maps completePayment confirmations and missing txids to null", async () => {
    const client = createFakePiClient();
    const { adapter } = setupPayoutAdapter(client);

    client.completePayment.mockResolvedValueOnce({
      transaction: { txid: "tx-confirmed" },
    });
    await expect(
      adapter.completePayment("pay-1", "tx-confirmed"),
    ).resolves.toEqual({ txid: "tx-confirmed" });
    expect(client.completePayment).toHaveBeenCalledWith(
      "pay-1",
      "tx-confirmed",
    );

    for (const response of [
      { transaction: null },
      {},
      { transaction: {} },
      { transaction: { txid: "" } },
      null,
    ]) {
      client.completePayment.mockResolvedValueOnce(response);
      await expect(adapter.completePayment("pay-1", "tx-1")).resolves.toEqual({
        txid: null,
      });
    }
  });

  it("rejects malformed responses from pi-backend", async () => {
    const client = createFakePiClient();
    const { adapter } = setupPayoutAdapter(client);

    client.getIncompleteServerPayments.mockResolvedValueOnce({ foo: [] });
    await expect(adapter.listIncomplete()).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });

    client.getIncompleteServerPayments.mockResolvedValueOnce([
      { identifier: "pay-1" },
    ]);
    await expect(adapter.listIncomplete()).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });

    client.getPayment.mockResolvedValueOnce("not-an-object");
    await expect(adapter.getPayment("pay-1")).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });

    client.createPayment.mockResolvedValueOnce("");
    await expect(
      adapter.createPayment({
        amount: 1,
        memo: "Reward",
        purpose: "reward-1",
        type: "CLAIM_REWARD",
        uid: "uid-1",
      }),
    ).rejects.toMatchObject({ port: "pi_payouts", reason: "unavailable" });

    client.submitPayment.mockResolvedValueOnce(42);
    await expect(adapter.submitPayment("pay-1")).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });

    client.completePayment.mockResolvedValueOnce("not-an-object");
    await expect(
      adapter.completePayment("pay-1", "tx-1"),
    ).rejects.toMatchObject({ port: "pi_payouts", reason: "unavailable" });

    client.completePayment.mockResolvedValueOnce({
      transaction: { txid: 42 },
    });
    await expect(
      adapter.completePayment("pay-1", "tx-1"),
    ).rejects.toMatchObject({ port: "pi_payouts", reason: "unavailable" });
  });

  it("maps pi-backend failures to PaymentPortError with status-aware reasons", async () => {
    const client = createFakePiClient();
    const { adapter } = setupPayoutAdapter(client);

    client.getPayment.mockRejectedValueOnce(
      Object.assign(new Error("missing"), { response: { status: 404 } }),
    );
    await expect(adapter.getPayment("pay-missing")).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "not_found",
    });

    client.getPayment.mockRejectedValueOnce(new Error("network down"));
    await expect(adapter.getPayment("pay-1")).rejects.toMatchObject({
      port: "pi_payouts",
      reason: "unavailable",
    });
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

function p2034Error(): Error & { code: "P2034" } {
  return Object.assign(new Error("write conflict"), { code: "P2034" as const });
}

describe("withSerializableRetry", () => {
  it("retries P2034 up to max retries and can succeed", async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(p2034Error())
      .mockRejectedValueOnce(p2034Error())
      .mockResolvedValueOnce("ok");

    await expect(withSerializableRetry(fn)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("stops after max retries and rethrows the P2034 error", async () => {
    const error = p2034Error();
    const fn = vi.fn(async () => {
      throw error;
    });

    await expect(withSerializableRetry(fn, 2)).rejects.toBe(error);
    expect(fn).toHaveBeenCalledTimes(3);

    const singleRetryFn = vi.fn(async () => {
      throw error;
    });
    await expect(withSerializableRetry(singleRetryFn, 1)).rejects.toBe(error);
    expect(singleRetryFn).toHaveBeenCalledTimes(2);
  });

  it("rethrows non-P2034 errors immediately", async () => {
    const error = new Error("not a conflict");
    const fn = vi.fn(async () => {
      throw error;
    });

    await expect(withSerializableRetry(fn)).rejects.toBe(error);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("createInngestStepPort and createInngestPaymentEvents", () => {
  it("passes two arguments to step.sendEvent and delegates step.run", async () => {
    const run = vi.fn(async (...args: [string, () => Promise<unknown>]) =>
      args[1](),
    );
    const sendEvent = vi.fn(async (...args: [string, PaymentEvent]) => {
      void args;
      return {};
    });
    const port = createInngestStepPort({
      run: <T,>(id: string, fn: () => Promise<T>) =>
        run(id, fn) as Promise<T>,
      sendEvent: (id, payload) => sendEvent(id, payload),
    });
    const event: PaymentEvent = {
      id: "payments/payment-completed:pay-1",
      name: "payments/payment-completed",
      data: { paymentId: "pay-1" },
    };

    await expect(port.run("step-1", async () => 42)).resolves.toBe(42);
    expect(run).toHaveBeenCalledWith("step-1", expect.any(Function));

    await port.emit("emit-1", event);

    expect(sendEvent).toHaveBeenCalledTimes(1);
    const call = sendEvent.mock.calls[0] as unknown as unknown[];
    expect(call).toHaveLength(2);
    expect(call).toEqual([
      "emit-1",
      {
        id: "payments/payment-completed:pay-1",
        name: "payments/payment-completed",
        data: { paymentId: "pay-1" },
      },
    ]);
  });

  it("forwards events to the sender", async () => {
    const send = vi.fn(async () => ({}));
    const events = createInngestPaymentEvents(send);
    const event: PaymentEvent = {
      id: "pots/balance-updated:payment:pay-1",
      name: "pots/balance-updated",
      data: { amount: 10 },
    };

    await events.send(event);
    expect(send).toHaveBeenCalledWith(event);
  });
});

type FakePrisma = {
  payment: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    upsert: ReturnType<typeof vi.fn>;
  };
  user: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    aggregate: ReturnType<typeof vi.fn>;
  };
  pot: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  localBounty: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  participantReward: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  pointsForPiExchange: {
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  tree: { count: ReturnType<typeof vi.fn> };
  treeVerification: { count: ReturnType<typeof vi.fn> };
  $transaction: ReturnType<typeof vi.fn>;
  transactionCalls: unknown[];
};

function mockAsync<T>(fallback: T) {
  return vi.fn(async (...args: unknown[]): Promise<T> => {
    void args;
    return fallback;
  });
}

function createFakePrisma(): FakePrisma {
  const delegates = {
    payment: {
      findUnique: mockAsync<unknown>(null),
      findMany: mockAsync<unknown[]>([]),
      create: mockAsync<unknown>({}),
      updateMany: mockAsync<{ count: number }>({ count: 0 }),
      upsert: mockAsync<unknown>({}),
    },
    user: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
      aggregate: mockAsync<unknown>({
        _sum: { points: 0 },
      }),
    },
    pot: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    localBounty: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
      update: mockAsync<unknown>({}),
    },
    participantReward: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    pointsForPiExchange: {
      findUnique: mockAsync<unknown>(null),
      findFirst: mockAsync<unknown>(null),
      count: mockAsync<number>(0),
      create: mockAsync<unknown>({ id: "exchange-1" }),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    tree: {
      count: mockAsync<number>(0),
    },
    treeVerification: {
      count: mockAsync<number>(0),
    },
  };
  const transactionCalls: unknown[] = [];
  const $transaction = vi.fn(async (fn: unknown, options?: unknown) => {
    transactionCalls.push(options);
    if (typeof fn !== "function") {
      throw new Error("Expected an interactive transaction");
    }
    return (fn as (tx: typeof delegates) => Promise<unknown>)(delegates);
  });
  return { ...delegates, $transaction, transactionCalls };
}

function setupStores(prisma: FakePrisma = createFakePrisma()) {
  const stores = createPrismaPaymentStores(
    prisma as unknown as PrismaClient,
    {
      treeRewardPotName: TREE_REWARD_POT_NAME,
      starterPoints: STARTER_POINTS,
      localBountyTax: localBountyLogicConfig.tax,
      minCreatorPoints: localBountyLogicConfig.minCreatorPoints,
      subscriptionPoints: subscriptionConfig.userPointsPerPi,
    },
  );
  return { stores, prisma };
}

describe("createPrismaPaymentStores — payments", () => {
  it("maps findById, findActiveByPurpose, and getCompleted", async () => {
    const row = {
      paymentId: "pay-1",
      amount: 10,
      type: "DONATE",
      purposeId: "user-1",
      status: "INITIALIZED",
      txId: null,
      isRefunded: false,
    };
    const { stores, prisma } = setupStores();
    prisma.payment.findUnique.mockResolvedValueOnce(row);
    await expect(stores.payments.findById("pay-1")).resolves.toEqual(row);
    expect(prisma.payment.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { paymentId: "pay-1" } }),
    );

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    await expect(stores.payments.findById("missing")).resolves.toBeNull();

    const completed = { ...row, paymentId: "pay-done", status: "COMPLETED" };
    prisma.payment.findMany.mockResolvedValueOnce([row, completed]);
    await expect(
      stores.payments.findActiveByPurpose("DONATE", "user-1"),
    ).resolves.toEqual(completed);
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: "DONATE",
          purposeId: "user-1",
          status: { not: "CANCELLED" },
        },
      }),
    );

    prisma.payment.findUnique.mockResolvedValueOnce(completed);
    await expect(stores.payments.getCompleted("pay-done")).resolves.toEqual(
      completed,
    );
    prisma.payment.findUnique.mockResolvedValueOnce(row);
    await expect(stores.payments.getCompleted("pay-1")).resolves.toBeNull();
  });

  it("reserves U2A payments idempotently and handles unique races", async () => {
    const { stores, prisma } = setupStores();
    const input = {
      paymentId: "pay-1",
      type: "DONATE" as const,
      purposeId: "user-1",
      amount: 10,
    };

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.payment.create.mockResolvedValueOnce({ paymentId: "pay-1" });
    await expect(stores.payments.reserveU2A(input)).resolves.toBe("reserved");
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          paymentId: "pay-1",
          amount: 10,
          type: "DONATE",
          purposeId: "user-1",
          status: "INITIALIZED",
        },
      }),
    );

    const existing = {
      paymentId: "pay-1",
      amount: 10,
      type: "DONATE",
      purposeId: "user-1",
      status: "INITIALIZED",
      txId: null,
      isRefunded: false,
    };
    prisma.payment.findUnique.mockResolvedValueOnce(existing);
    await expect(stores.payments.reserveU2A(input)).resolves.toBe(
      "already_reserved",
    );

    prisma.payment.findUnique.mockResolvedValueOnce({
      ...existing,
      amount: 9,
    });
    await expect(stores.payments.reserveU2A(input)).resolves.toBe("conflict");

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.payment.create.mockRejectedValueOnce({ code: "P2002" });
    prisma.payment.findUnique.mockResolvedValueOnce(existing);
    await expect(stores.payments.reserveU2A(input)).resolves.toBe(
      "already_reserved",
    );
  });

  it("completes SUBSCRIBE payments in one interactive transaction", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: 1,
    });

    const result = await stores.payments.completeU2A({
      paymentId: "pay-1",
      txid: "tx-1",
    });

    expect(result).toEqual({
      transitioned: true,
      type: "SUBSCRIBE",
      purposeId: "user-1",
      amount: 1,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.transactionCalls[0]).toBeUndefined();
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-1", status: "INITIALIZED" },
      data: { status: "COMPLETED", txId: "tx-1" },
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        points: { increment: subscriptionConfig.userPointsPerPi },
      },
    });
    expect(prisma.localBounty.updateMany).not.toHaveBeenCalled();
  });

  it("completes LOCAL_BOUNTY payments and books the floored tax + creator bonus", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 29.99,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 29.99,
      creatorId: "creator-1",
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await stores.payments.completeU2A({
      paymentId: "pay-1",
      txid: "tx-1",
    });

    expect(result).toEqual({
      transitioned: true,
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 29.99,
    });
    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1", paymentId: null },
      data: {
        paymentId: "pay-1",
        bountyClaimed: {
          increment: floorToStroops(29.99 * localBountyLogicConfig.tax),
        },
      },
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "creator-1" },
      data: {
        points: {
          increment: localBountyLogicConfig.minCreatorPoints * 3,
        },
      },
    });
  });

  it("rolls back when a SUBSCRIBE user row is missing", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "SUBSCRIBE",
      purposeId: "missing-user",
      amount: 1,
    });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "missing-user" },
      data: {
        points: { increment: subscriptionConfig.userPointsPerPi },
      },
    });
  });

  it("rolls back when a LOCAL_BOUNTY creator row is missing", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 10,
      creatorId: "missing-creator",
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: "missing-creator" },
      data: {
        points: {
          increment: localBountyLogicConfig.minCreatorPoints * 3,
        },
      },
    });
  });

  it("rolls back when the bounty was already deposited", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.payment.findUnique.mockResolvedValueOnce({
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    prisma.localBounty.findUnique.mockResolvedValueOnce({
      totalBounty: 10,
      creatorId: "creator-1",
    });
    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
    });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it("reports non-transitioned completion states and missing payments", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce({ status: "COMPLETED" });
    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).resolves.toEqual({ transitioned: false, status: "COMPLETED" });

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce({ status: "CANCELLED" });
    await expect(
      stores.payments.completeU2A({ paymentId: "pay-1", txid: "tx-1" }),
    ).resolves.toEqual({ transitioned: false, status: "CANCELLED" });

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce(null);
    await expect(
      stores.payments.completeU2A({ paymentId: "missing", txid: "tx-1" }),
    ).rejects.toMatchObject({ port: "store", reason: "not_found" });
  });

  it("soft-cancels only INITIALIZED payments and reports race outcomes", async () => {
    const { stores, prisma } = setupStores();
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await expect(stores.payments.cancelU2A("pay-1")).resolves.toBe("cancelled");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-1", status: "INITIALIZED" },
      data: { status: "CANCELLED" },
    });
    expect("delete" in (prisma.payment as unknown as Record<string, unknown>)).toBe(
      false,
    );

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce({ status: "COMPLETED" });
    await expect(stores.payments.cancelU2A("pay-1")).resolves.toBe("completed");

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce({ status: "CANCELLED" });
    await expect(stores.payments.cancelU2A("pay-1")).resolves.toBe(
      "already_cancelled",
    );

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.payment.findUnique.mockResolvedValueOnce(null);
    await expect(stores.payments.cancelU2A("missing")).resolves.toBe("not_found");
  });

  it("inserts, syncs, marks submitted/completed payments", async () => {
    const { stores, prisma } = setupStores();

    prisma.payment.create.mockResolvedValueOnce({ paymentId: "pay-1" });
    await stores.payments.insertA2U({
      paymentId: "pay-1",
      type: "CLAIM_REWARD",
      purposeId: "reward-1",
      amount: 2,
    });
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentId: "pay-1",
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
          amount: 2,
          status: "INITIALIZED",
        }),
      }),
    );

    prisma.payment.create.mockRejectedValueOnce({ code: "P2002" });
    await expect(
      stores.payments.insertA2U({
        paymentId: "pay-1",
        type: "CLAIM_REWARD",
        purposeId: "reward-1",
        amount: 2,
      }),
    ).rejects.toMatchObject({ port: "store", reason: "conflict" });

    const snapshot = makeSnapshot({
      paymentId: "pay-2",
      transaction: {
        txid: "tx-pi",
        verified: true,
        txUrl: "https://api.testnet.minepi.com/transactions/tx-pi",
      },
    });
    prisma.payment.findUnique.mockResolvedValueOnce({
      status: "INITIALIZED",
      txId: "tx-existing",
    });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.payments.syncFromPi(snapshot, "INITIALIZED");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-2", status: { not: "COMPLETED" } },
      data: {
        amount: snapshot.amount,
        type: snapshot.type,
        purposeId: snapshot.purposeId,
        status: "INITIALIZED",
        txId: "tx-existing",
      },
    });

    prisma.payment.findUnique.mockResolvedValueOnce({ status: "INITIALIZED" });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.payments.markSubmitted("pay-2", "tx-submitted");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-2", status: "INITIALIZED" },
      data: { txId: "tx-submitted" },
    });

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    await expect(
      stores.payments.markSubmitted("missing", "tx"),
    ).rejects.toMatchObject({ port: "store", reason: "not_found" });

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.payments.markCompleted("pay-2", "tx-done");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-2" },
      data: { status: "COMPLETED", txId: "tx-done" },
    });

    prisma.payment.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      stores.payments.markCompleted("missing", "tx-done"),
    ).rejects.toMatchObject({ port: "store", reason: "not_found" });
  });

  it.each(["INITIALIZED", "CANCELLED"] as const)(
    "syncFromPi leaves an existing COMPLETED row untouched when called with %s",
    async (status) => {
      const { stores, prisma } = setupStores();
      prisma.payment.findUnique.mockResolvedValueOnce({
        status: "COMPLETED",
        txId: "tx-done",
      });

      await stores.payments.syncFromPi(
        makeSnapshot({ paymentId: "pay-done", transaction: null }),
        status,
      );

      expect(prisma.payment.updateMany).not.toHaveBeenCalled();
      expect(prisma.payment.create).not.toHaveBeenCalled();
      expect(prisma.payment.upsert).not.toHaveBeenCalled();
    },
  );

  it("syncFromPi creates a missing row and handles a racing insert with a guarded update", async () => {
    const { stores, prisma } = setupStores();
    const snapshot = makeSnapshot({
      paymentId: "pay-new",
      transaction: {
        txid: "tx-new",
        verified: true,
        txUrl: "https://api.testnet.minepi.com/transactions/tx-new",
      },
    });

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.payment.create.mockResolvedValueOnce({ paymentId: "pay-new" });
    await stores.payments.syncFromPi(snapshot, "INITIALIZED");
    expect(prisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          paymentId: "pay-new",
          amount: snapshot.amount,
          type: snapshot.type,
          purposeId: snapshot.purposeId,
          status: "INITIALIZED",
          txId: "tx-new",
        },
      }),
    );

    prisma.payment.findUnique.mockResolvedValueOnce(null);
    prisma.payment.create.mockRejectedValueOnce({ code: "P2002" });
    prisma.payment.findUnique.mockResolvedValueOnce({
      status: "INITIALIZED",
      txId: "tx-raced",
    });
    prisma.payment.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.payments.syncFromPi(snapshot, "CANCELLED");
    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { paymentId: "pay-new", status: { not: "COMPLETED" } },
      data: {
        amount: snapshot.amount,
        type: snapshot.type,
        purposeId: snapshot.purposeId,
        status: "CANCELLED",
        txId: "tx-raced",
      },
    });
  });
});

describe("createPrismaPaymentStores — bounties", () => {
  it("reads deposit state, reads matching deposit record, and sets location", async () => {
    const { stores, prisma } = setupStores();

    prisma.localBounty.findUnique.mockResolvedValueOnce({
      id: "bounty-1",
      totalBounty: 10,
      paymentId: "pay-1",
      creatorId: "creator-1",
    });
    await expect(stores.bounties.getDepositState("bounty-1")).resolves.toEqual({
      id: "bounty-1",
      totalBounty: 10,
      paymentId: "pay-1",
      creatorId: "creator-1",
    });

    const record = {
      id: "bounty-1",
      title: "Trees",
      totalBounty: 10,
      centerLatitude: -1.2,
      centerLongitude: 36.8,
      radius: 5,
      location: null,
      paymentId: "pay-1",
    };
    prisma.localBounty.findUnique.mockResolvedValueOnce(record);
    await expect(
      stores.bounties.getForDeposit("bounty-1", "pay-1"),
    ).resolves.toEqual(record);

    prisma.localBounty.findUnique.mockResolvedValueOnce({
      ...record,
      paymentId: "other-pay",
    });
    await expect(
      stores.bounties.getForDeposit("bounty-1", "pay-1"),
    ).resolves.toBeNull();

    prisma.localBounty.findUnique.mockResolvedValueOnce({
      ...record,
      paymentId: null,
    });
    await expect(
      stores.bounties.getForDeposit("bounty-1", "pay-1"),
    ).resolves.toBeNull();

    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 1 });
    await stores.bounties.setLocation("bounty-1", "Nairobi");
    expect(prisma.localBounty.updateMany).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      data: { location: "Nairobi" },
    });

    prisma.localBounty.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      stores.bounties.setLocation("missing", "Nairobi"),
    ).rejects.toMatchObject({ port: "store", reason: "not_found" });
  });
});

describe("createPrismaPaymentStores — claims", () => {
  it("runs Serializable claims inside withSerializableRetry and guards isClaimed", async () => {
    const { stores, prisma } = setupStores();
    const rewardRow = {
      id: "reward-1",
      userId: "user-1",
      isClaimed: false,
      treesPlanted: 2,
      treesVerified: 1,
      user: { uid: "uid-1" },
      localBounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-1",
        endDate: NOW,
        participantRewards: [
          { treesPlanted: 2, treesVerified: 1 },
          { treesPlanted: 1, treesVerified: 0 },
        ],
      },
    };
    prisma.participantReward.findUnique.mockResolvedValueOnce(rewardRow);
    const decision: BountyClaimDecision = {
      action: "claim",
      amount: 7.5,
      uid: "uid-1",
    };
    const decide = vi.fn(() => decision);

    const result = await stores.claims.claim(
      "reward-1",
      "user-1",
      NOW,
      decide,
    );

    expect(result).toEqual(decision);
    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(decide).toHaveBeenCalledWith({
      reward: {
        id: "reward-1",
        userId: "user-1",
        uid: "uid-1",
        isClaimed: false,
        treesPlanted: 2,
        treesVerified: 1,
        bounty: {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-1",
          endDate: NOW,
          unclaimed: [
            { treesPlanted: 2, treesVerified: 1 },
            { treesPlanted: 1, treesVerified: 0 },
          ],
        },
      },
    });
    expect(prisma.participantReward.updateMany).toHaveBeenCalledWith({
      where: { id: "reward-1", userId: "user-1", isClaimed: false },
      data: { isClaimed: true },
    });
    expect(prisma.localBounty.update).toHaveBeenCalledWith({
      where: { id: "bounty-1" },
      data: { bountyClaimed: { increment: 7.5 } },
    });
  });

  it("returns reject decisions without writes and rolls back on claim conflicts", async () => {
    const { stores, prisma } = setupStores();
    prisma.participantReward.findUnique.mockResolvedValueOnce(null);
    const reject: BountyClaimDecision = {
      action: "reject",
      code: "not_found",
      status: 404,
      message: "Reward not found",
    };
    const decide = vi.fn(() => reject);
    await expect(
      stores.claims.claim("missing", "user-1", NOW, decide),
    ).resolves.toEqual(reject);
    expect(decide).toHaveBeenCalledWith({ reward: null });
    expect(prisma.participantReward.updateMany).not.toHaveBeenCalled();
    expect(prisma.localBounty.update).not.toHaveBeenCalled();

    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
      isClaimed: false,
      treesPlanted: 1,
      treesVerified: 0,
      user: { uid: "uid-1" },
      localBounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
        paymentId: "pay-1",
        endDate: NOW,
        participantRewards: [],
      },
    });
    prisma.participantReward.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      stores.claims.claim("reward-1", "user-1", NOW, () => ({
        action: "claim",
        amount: 5,
        uid: "uid-1",
      })),
    ).rejects.toMatchObject({ port: "store", reason: "conflict" });
    expect(prisma.localBounty.update).not.toHaveBeenCalled();
  });

  it("retries P2034 from the Serializable transaction", async () => {
    const { stores, prisma } = setupStores();
    prisma.participantReward.findUnique.mockResolvedValue(null);
    prisma.$transaction
      .mockRejectedValueOnce(p2034Error())
      .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(prisma),
      );
    const reject: BountyClaimDecision = {
      action: "reject",
      code: "not_found",
      status: 404,
      message: "Reward not found",
    };

    await expect(
      stores.claims.claim("missing", "user-1", NOW, () => reject),
    ).resolves.toEqual(reject);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });
});

describe("createPrismaPaymentStores — exchanges", () => {
  it("reserves an exchange using profile-compatible eligibility semantics", async () => {
    const { stores, prisma } = setupStores();
    const createdAt = new Date(NOW.getTime() - 100 * 24 * 60 * 60 * 1000);
    const lastExchangeAt = new Date(NOW.getTime() - 40 * 24 * 60 * 60 * 1000);
    prisma.user.findUnique.mockResolvedValueOnce({
      points: 200,
      createdAt,
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
    prisma.user.aggregate.mockResolvedValueOnce({
      _sum: { points: 500 },
    });
    prisma.pointsForPiExchange.findFirst.mockResolvedValueOnce({
      updatedAt: lastExchangeAt,
    });
    prisma.pointsForPiExchange.count.mockResolvedValueOnce(0);
    prisma.tree.count.mockResolvedValueOnce(1);
    prisma.treeVerification.count.mockResolvedValueOnce(0);
    prisma.pointsForPiExchange.create.mockResolvedValueOnce({ id: "ex-1" });

    const reserveDecision: ExchangeReserveDecision = {
      action: "reserve",
      amount: 19.8,
      pointsTraded: 190,
      lastExchange: lastExchangeAt,
      type: "PLANTER_VERIFIER",
    };
    const decide = vi.fn(() => reserveDecision);

    const result = await stores.exchanges.reserve("user-1", NOW, decide);

    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.pointsForPiExchange.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-1" },
        orderBy: { createdAt: "desc" },
      }),
    );
    expect(prisma.pointsForPiExchange.count).toHaveBeenCalledWith({
      where: { userId: "user-1", status: "INITIATED" },
    });
    expect(prisma.tree.count).toHaveBeenCalledWith({
      where: {
        planterId: "user-1",
        isAuthentic: true,
        updatedAt: { gt: lastExchangeAt },
      },
    });
    expect(prisma.treeVerification.count).toHaveBeenCalledWith({
      where: {
        verifierId: "user-1",
        tree: { isAuthentic: true },
        updatedAt: { gt: lastExchangeAt },
      },
    });
    expect(decide).toHaveBeenCalledWith({
      user: {
        points: 200,
        createdAt,
        lastExchangeAt,
        eligibleAuthTrees: 1,
      },
      pendingExchangeCount: 0,
      potBalance: 50,
      totalUserPoints: 500,
    });
    expect(prisma.pointsForPiExchange.create).toHaveBeenCalledWith({
      data: {
        amount: 19.8,
        pointsTraded: 190,
        lastExchange: lastExchangeAt,
        type: "PLANTER_VERIFIER",
        status: "INITIATED",
        userId: "user-1",
      },
      select: { id: true },
    });
    expect(result).toEqual({ ...reserveDecision, exchangeId: "ex-1" });
  });

  it("handles reserve rejection and missing users without creating exchanges", async () => {
    const { stores, prisma } = setupStores();
    const createdAt = new Date(NOW.getTime() - 100 * 24 * 60 * 60 * 1000);
    prisma.user.findUnique.mockResolvedValueOnce({
      points: 200,
      createdAt,
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 0 });
    prisma.user.aggregate.mockResolvedValueOnce({ _sum: { points: 200 } });
    prisma.pointsForPiExchange.findFirst.mockResolvedValueOnce(null);
    prisma.pointsForPiExchange.count.mockResolvedValueOnce(0);
    prisma.tree.count.mockResolvedValueOnce(0);
    prisma.treeVerification.count.mockResolvedValueOnce(0);

    const reject: ExchangeReserveDecision = {
      action: "reject",
      code: "no_eligible_trees",
      status: 400,
      message: "No authentic tree planted or verified!",
    };
    const decide = vi.fn(() => reject);
    await expect(stores.exchanges.reserve("user-1", NOW, decide)).resolves.toEqual(
      reject,
    );
    expect(prisma.tree.count).toHaveBeenCalledWith({
      where: {
        planterId: "user-1",
        isAuthentic: true,
        updatedAt: { gt: createdAt },
      },
    });
    expect(prisma.pointsForPiExchange.create).not.toHaveBeenCalled();

    prisma.user.findUnique.mockResolvedValueOnce(null);
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 10 });
    prisma.user.aggregate.mockResolvedValueOnce({ _sum: { points: 10 } });
    const missingReject: ExchangeReserveDecision = {
      action: "reject",
      code: "not_found",
      status: 404,
      message: "User not found",
    };
    const missingDecide = vi.fn((snapshot) => {
      expect(snapshot).toEqual({
        user: null,
        pendingExchangeCount: 0,
        potBalance: 10,
        totalUserPoints: 10,
      });
      return missingReject;
    });
    await expect(
      stores.exchanges.reserve("missing", NOW, missingDecide),
    ).resolves.toEqual(missingReject);
  });

  it("settles an exchange with conditional debits and status transition", async () => {
    const { stores, prisma } = setupStores();
    prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce({
      id: "ex-1",
      status: "INITIATED",
      amount: 5,
      pointsTraded: 100,
      userId: "user-1",
      user: { points: 200, uid: "uid-1", username: "alice" },
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.pot.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.pointsForPiExchange.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await stores.exchanges.settle(
      "ex-1",
      decideExchangeSettle,
    );

    expect(result).toEqual({
      action: "debit",
      id: "ex-1",
      amount: 5,
      pointsTraded: 100,
      userId: "user-1",
      uid: "uid-1",
      username: "alice",
    });
    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: "user-1",
        points: { gte: 100 + STARTER_POINTS },
      },
      data: { points: { decrement: 100 } },
    });
    expect(prisma.pot.updateMany).toHaveBeenCalledWith({
      where: {
        name: TREE_REWARD_POT_NAME,
        balance: { gte: 5 },
      },
      data: { balance: { decrement: 5 } },
    });
    expect(prisma.pointsForPiExchange.updateMany).toHaveBeenCalledWith({
      where: { id: "ex-1", status: "INITIATED" },
      data: { status: "PAYMENT_CREATED" },
    });
  });

  it("denies exchanges without debits when points or pot are insufficient", async () => {
    const { stores, prisma } = setupStores();
    prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce({
      id: "ex-1",
      status: "INITIATED",
      amount: 5,
      pointsTraded: 100,
      userId: "user-1",
      user: { points: 50, uid: "uid-1", username: "alice" },
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
    prisma.pointsForPiExchange.updateMany.mockResolvedValueOnce({ count: 1 });

    const result = await stores.exchanges.settle(
      "ex-1",
      decideExchangeSettle,
    );

    expect(result).toEqual({
      action: "deny",
      id: "ex-1",
      reason: "insufficient_points",
    });
    expect(prisma.pointsForPiExchange.updateMany).toHaveBeenCalledWith({
      where: { id: "ex-1", status: "INITIATED" },
      data: { status: "DENIED" },
    });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.pot.updateMany).not.toHaveBeenCalled();
  });

  it("ignores non-INITIATED or missing exchanges", async () => {
    const { stores, prisma } = setupStores();
    prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce(null);
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });

    await expect(
      stores.exchanges.settle("missing", decideExchangeSettle),
    ).resolves.toEqual({ action: "ignore" });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.pointsForPiExchange.updateMany).not.toHaveBeenCalled();
  });

  it("rolls back settle debits when any conditional guard misses", async () => {
    const cases: Array<{
      userCount: number;
      potCount: number;
      exchangeCount: number;
    }> = [
      { userCount: 0, potCount: 1, exchangeCount: 1 },
      { userCount: 1, potCount: 0, exchangeCount: 1 },
      { userCount: 1, potCount: 1, exchangeCount: 0 },
    ];

    for (const counts of cases) {
      const { stores, prisma } = setupStores();
      prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce({
        id: "ex-1",
        status: "INITIATED",
        amount: 5,
        pointsTraded: 100,
        userId: "user-1",
        user: { points: 200, uid: "uid-1", username: "alice" },
      });
      prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
      prisma.user.updateMany.mockResolvedValueOnce({ count: counts.userCount });
      prisma.pot.updateMany.mockResolvedValueOnce({ count: counts.potCount });
      prisma.pointsForPiExchange.updateMany.mockResolvedValueOnce({
        count: counts.exchangeCount,
      });

      await expect(
        stores.exchanges.settle("ex-1", decideExchangeSettle),
      ).rejects.toMatchObject({ port: "store", reason: "conflict" });
    }
  });

  it("deny rolls back when the exchange status guard misses", async () => {
    const { stores, prisma } = setupStores();
    prisma.pointsForPiExchange.findUnique.mockResolvedValueOnce({
      id: "ex-1",
      status: "INITIATED",
      amount: 5,
      pointsTraded: 100,
      userId: "user-1",
      user: { points: 50, uid: "uid-1", username: "alice" },
    });
    prisma.pot.findUnique.mockResolvedValueOnce({ balance: 50 });
    prisma.pointsForPiExchange.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      stores.exchanges.settle("ex-1", decideExchangeSettle),
    ).rejects.toMatchObject({ port: "store", reason: "conflict" });
  });
});

describe("payments module runtime import isolation", () => {
  const files = [
    "lib/payments/types.ts",
    "lib/payments/rules.ts",
    "lib/payments/core.ts",
    "lib/payments/workers.ts",
    "lib/payments/http.ts",
    "lib/payments/adapters.ts",
  ];

  function collectRuntimeImports(source: string): string[] {
    const imports: string[] = [];
    const staticImportRe =
      /(?:^|\n)[ \t]*(?:import|export)\s+(type\s+)?(?:([^;]*?)\s+from\s+)?["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = staticImportRe.exec(source)) !== null) {
      const [, typeKeyword, clause, moduleSource] = match;
      if (typeKeyword) continue;
      if (clause && clause.trim().startsWith("type ")) continue;
      if (
        clause &&
        clause.trim().startsWith("{") &&
        clause
          .replace(/[{}\s]/g, "")
          .split(",")
          .filter(Boolean)
          .every((specifier) => specifier.startsWith("type "))
      ) {
        continue;
      }
      imports.push(moduleSource);
    }
    const dynamicImportRe = /\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
    while ((match = dynamicImportRe.exec(source)) !== null) {
      imports.push(match[1]);
    }
    return imports;
  }

  it.each(files)(
    "%s has zero runtime imports of env, prisma, inngest client, auth index, pi-backend, or next",
    (file) => {
      const source = readFileSync(file, "utf8");
      const runtimeImports = collectRuntimeImports(source);
      const forbidden = runtimeImports.filter((moduleSource) =>
        [
          /^@\/env\.mjs$/,
          /^@\/lib\/prisma$/,
          /^@\/inngest\/client$/,
          /^@\/lib\/auth(\/index)?$/,
          /^pi-backend$/,
          /^next(\/|$)/,
        ].some((pattern) => pattern.test(moduleSource)),
      );
      expect(forbidden).toEqual([]);
    },
  );
});
