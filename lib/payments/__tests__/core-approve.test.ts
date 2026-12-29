import { describe, expect, it, vi } from "vitest";

import { subscriptionConfig } from "@/config/rules";
import { createTestPaymentHarness } from "@/lib/payments/testing";
import {
  CALLER,
  makeBounty,
  makePiPayment,
  makeStoredPayment,
} from "./fixtures";

describe("PaymentSettlement.approveU2A", () => {
  it("approves a DONATE payment and reserves an INITIALIZED row", async () => {
    const harness = createTestPaymentHarness();
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-1", type: "DONATE", amount: 10 }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-1");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyApproved: false,
    });
    const stored = harness.stores.payments.get("pay-1");
    expect(stored).toMatchObject({
      paymentId: "pay-1",
      type: "DONATE",
      purposeId: CALLER.id,
      amount: 10,
      status: "INITIALIZED",
      txId: null,
      isRefunded: false,
    });
    expect(harness.piPlatform.calls).toEqual([
      { method: "getPayment", paymentId: "pay-1" },
      { method: "approve", paymentId: "pay-1" },
    ]);
    expect(harness.piPlatform.getPaymentSnapshot("pay-1")?.status.developerApproved).toBe(
      true,
    );
  });

  it("approves a SUBSCRIBE payment at the configured fee", async () => {
    const harness = createTestPaymentHarness();
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-sub",
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee,
        purposeId: CALLER.id,
      }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-sub");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-sub",
      alreadyApproved: false,
    });
    expect(harness.stores.payments.get("pay-sub")).toMatchObject({
      type: "SUBSCRIBE",
      amount: subscriptionConfig.fee,
      purposeId: CALLER.id,
      status: "INITIALIZED",
    });
  });

  it("approves a LOCAL_BOUNTY payment owned by the caller", async () => {
    const harness = createTestPaymentHarness({
      seed: { bounties: [makeBounty()] },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-bounty",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-bounty");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-bounty",
      alreadyApproved: false,
    });
    expect(harness.stores.payments.get("pay-bounty")).toMatchObject({
      type: "LOCAL_BOUNTY",
      amount: 10,
      purposeId: "bounty-1",
      status: "INITIALIZED",
    });
  });

  it("is idempotent on re-approve and skips Pi approve when already developerApproved", async () => {
    const harness = createTestPaymentHarness();
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-1", type: "DONATE", amount: 10 }),
    );

    const first = await harness.settlement.approveU2A(CALLER, "pay-1");
    const second = await harness.settlement.approveU2A(CALLER, "pay-1");

    expect(first).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyApproved: false,
    });
    expect(second).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyApproved: true,
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "approve"),
    ).toHaveLength(1);
    expect(harness.stores.payments.size).toBe(1);
  });

  it("re-approves an existing INITIALIZED row against Pi when not yet developerApproved", async () => {
    const harness = createTestPaymentHarness({
      seed: { payments: [makeStoredPayment()] },
    });
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-1", type: "DONATE", amount: 10 }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-1");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyApproved: true,
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "approve"),
    ).toHaveLength(1);
  });

  it("rejects a mismatched caller uid", async () => {
    const harness = createTestPaymentHarness();
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-1", uid: "other-uid" }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
    expect(harness.stores.payments.size).toBe(0);
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "approve"),
    ).toHaveLength(0);
  });

  it.each(["CLAIM_REWARD", "POINTS_EXCHANGE", "EPOCH_PAYOUT", "UNKNOWN"])(
    "rejects non-U2A type %s",
    async (type) => {
      const harness = createTestPaymentHarness();
      harness.piPlatform.setPayment(
        makePiPayment({ paymentId: "pay-1", type }),
      );

      const result = await harness.settlement.approveU2A(CALLER, "pay-1");

      expect(result).toMatchObject({
        ok: false,
        failure: "unsupported_type",
        status: 400,
      });
      expect(harness.stores.payments.size).toBe(0);
    },
  );

  it("rejects a SUBSCRIBE amount mismatch", async () => {
    const harness = createTestPaymentHarness();
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-1",
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee + 0.5,
        purposeId: CALLER.id,
      }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "amount_mismatch",
      status: 400,
    });
    expect(harness.stores.payments.size).toBe(0);
  });

  it("rejects a deposit for an expired draft Local Bounty", async () => {
    const harness = createTestPaymentHarness({
      seed: {
        bounties: [
          makeBounty({
            endDate: new Date("2026-12-21T12:00:00.000Z"),
          }),
        ],
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-expired",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-expired");

    expect(result).toMatchObject({
      ok: false,
      failure: "payment_conflict",
      status: 409,
      message:
        "Local bounty end date has already passed. Update the bounty dates before depositing.",
    });
    expect(harness.stores.payments.size).toBe(0);
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "approve"),
    ).toHaveLength(0);
  });

  it("rejects a second concurrent INITIALIZED deposit payment for the same Local Bounty", async () => {
    const harness = createTestPaymentHarness({
      seed: {
        bounties: [makeBounty()],
        payments: [
          makeStoredPayment({
            paymentId: "pay-existing",
            type: "LOCAL_BOUNTY",
            purposeId: "bounty-1",
            amount: 10,
            status: "INITIALIZED",
          }),
        ],
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-new",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-new");

    expect(result).toMatchObject({
      ok: false,
      failure: "payment_conflict",
      status: 409,
      message:
        "Another deposit payment is already in progress for this local bounty",
    });
    expect(harness.stores.payments.size).toBe(1);
    expect(harness.stores.payments.has("pay-new")).toBe(false);
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "approve"),
    ).toHaveLength(0);
  });

  it("rejects a LOCAL_BOUNTY amount mismatch", async () => {
    const harness = createTestPaymentHarness({
      seed: { bounties: [makeBounty({ totalBounty: 10 })] },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-1",
        type: "LOCAL_BOUNTY",
        amount: 9.99,
        purposeId: "bounty-1",
      }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "amount_mismatch",
      status: 400,
    });
  });

  it("rejects an already-funded local bounty", async () => {
    const harness = createTestPaymentHarness({
      seed: {
        bounties: [makeBounty({ paymentId: "pay-existing" })],
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-1",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "bounty_already_deposited",
      status: 409,
    });
    expect(harness.stores.payments.size).toBe(0);
  });

  it.each(["COMPLETED", "CANCELLED"] as const)(
    "rejects %s existing payment rows with 409",
    async (status) => {
      const harness = createTestPaymentHarness({
        seed: {
          payments: [makeStoredPayment({ status })],
        },
      });
      harness.piPlatform.setPayment(
        makePiPayment({ paymentId: "pay-1", type: "DONATE", amount: 10 }),
      );

      const result = await harness.settlement.approveU2A(CALLER, "pay-1");

      expect(result).toMatchObject({ ok: false, status: 409 });
      expect(
        harness.piPlatform.calls.filter((call) => call.method === "approve"),
      ).toHaveLength(0);
    },
  );

  it("rejects a conflicting INITIALIZED row with 409", async () => {
    const harness = createTestPaymentHarness({
      seed: {
        payments: [
          makeStoredPayment({
            type: "SUBSCRIBE",
            amount: subscriptionConfig.fee,
            purposeId: CALLER.id,
          }),
        ],
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-1", type: "DONATE", amount: 10 }),
    );

    const result = await harness.settlement.approveU2A(CALLER, "pay-1");

    expect(result).toMatchObject({ ok: false, status: 409 });
  });

  it("maps a missing Pi payment to 404 not_found", async () => {
    const harness = createTestPaymentHarness();

    const result = await harness.settlement.approveU2A(CALLER, "missing");

    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("maps an unavailable Pi approve failure to provider_unavailable 503", async () => {
    const harness = createTestPaymentHarness();
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-1", type: "DONATE", amount: 10 }),
    );
    harness.piPlatform.failNext("approve", "unavailable");

    const result = await harness.settlement.approveU2A(CALLER, "pay-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
    });
  });

  it.each([
    [
      "active_payment_exists",
      409,
      "payment_conflict",
      "Another deposit payment is already in progress for this local bounty",
    ],
    ["bounty_not_found", 404, "not_found", "Local bounty not found"],
    [
      "bounty_forbidden",
      403,
      "forbidden",
      "Only the local bounty creator can fund this bounty",
    ],
    [
      "bounty_already_deposited",
      409,
      "bounty_already_deposited",
      "Local bounty already has a deposit",
    ],
    [
      "bounty_amount_mismatch",
      400,
      "amount_mismatch",
      "Payment amount does not match the local bounty total",
    ],
    [
      "bounty_expired",
      409,
      "payment_conflict",
      "Local bounty end date has already passed. Update the bounty dates before depositing.",
    ],
    [
      "conflict",
      409,
      "payment_conflict",
      "Payment conflicts with an existing payment",
    ],
  ] as const)(
    "maps reserveU2A result %s to %i %s",
    async (reserveResult, status, failure, message) => {
      const harness = createTestPaymentHarness({
        seed: { bounties: [makeBounty()] },
      });
      harness.piPlatform.setPayment(
        makePiPayment({
          paymentId: "pay-bounty",
          type: "LOCAL_BOUNTY",
          amount: 10,
          purposeId: "bounty-1",
        }),
      );
      vi.spyOn(harness.stores.ports.payments, "reserveU2A").mockResolvedValue(
        reserveResult,
      );

      const result = await harness.settlement.approveU2A(CALLER, "pay-bounty");

      expect(result).toEqual({ ok: false, failure, status, message });
      expect(
        harness.piPlatform.calls.filter((call) => call.method === "approve"),
      ).toHaveLength(0);
    },
  );

  it("passes callerId and the captured now to reserveU2A", async () => {
    const harness = createTestPaymentHarness({
      seed: { bounties: [makeBounty()] },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-bounty",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      }),
    );
    const reserveSpy = vi
      .spyOn(harness.stores.ports.payments, "reserveU2A")
      .mockResolvedValue("reserved");

    const result = await harness.settlement.approveU2A(CALLER, "pay-bounty");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-bounty",
      alreadyApproved: false,
    });
    expect(reserveSpy).toHaveBeenCalledWith({
      paymentId: "pay-bounty",
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
      callerId: CALLER.id,
      now: harness.now(),
    });
  });

  it("fails closed in-memory when LOCAL_BOUNTY reserveU2A omits callerId", async () => {
    const harness = createTestPaymentHarness({
      seed: { bounties: [makeBounty()] },
    });

    const result = await harness.stores.ports.payments.reserveU2A({
      paymentId: "pay-bounty",
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });

    expect(result).toBe("bounty_forbidden");
  });
});
