import { describe, expect, it, vi } from "vitest";

import type { Caller } from "@/lib/auth/core";
import type { HttpAuth } from "@/lib/auth/http";
import {
  createPaymentHttp,
  parseCompletePaymentBody,
  parseIncompletePaymentBody,
  parsePaymentIdBody,
} from "@/lib/payments/http";
import type {
  PaymentFailure,
  PaymentSettlement,
} from "@/lib/payments/types";
import { CALLER, PAYMENT_CALLER } from "./fixtures";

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
    claimBountyTranche: vi.fn(),
    claimAdoptionBonus: vi.fn(),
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
