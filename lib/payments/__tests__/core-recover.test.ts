import { describe, expect, it } from "vitest";

import { subscriptionConfig } from "@/config/rules";
import { buildEventId } from "@/lib/payments/rules";
import { createTestPaymentHarness } from "@/lib/payments/testing";
import {
  CALLER,
  HORIZON_URL,
  completionHarness,
  makePiPayment,
  makeStoredPayment,
  makeUser,
} from "./fixtures";

describe("PaymentSettlement.completeU2A and recoverIncomplete", () => {

  it("rejects a transaction with no DB row with 404 and does not touch Horizon or Pi /complete", async () => {
    const harness = createTestPaymentHarness();
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-missing",
        type: "DONATE",
        amount: 10,
        transaction: {
          txid: "abc123",
          verified: true,
          txUrl: HORIZON_URL,
        },
      }),
    );

    const result = await harness.settlement.recoverIncomplete("pay-missing");

    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
    expect(harness.horizon.calls).toHaveLength(0);
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "complete"),
    ).toHaveLength(0);
    expect(harness.events.sent).toHaveLength(0);
    expect(harness.stores.payments.size).toBe(0);
  });

  it("recovers a DB-COMPLETED payment by reconciling Pi /complete without re-fulfilling or re-emitting", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee,
        purposeId: CALLER.id,
        status: "COMPLETED",
        txId: "abc123",
      },
      pi: {
        status: { developerCompleted: false },
      },
      seed: { users: [makeUser({ points: 110 })] },
    });

    const result = await harness.settlement.recoverIncomplete("pay-1");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      outcome: "already_completed",
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "complete"),
    ).toEqual([{ method: "complete", paymentId: "pay-1", txid: "abc123" }]);
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(110);
    expect(harness.events.sent).toHaveLength(0);
  });

  it("returns retryable 503 committed:true if Pi /complete reconciliation fails after DB commit", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "DONATE",
        amount: 10,
        status: "COMPLETED",
        txId: "abc123",
      },
      pi: { status: { developerCompleted: false } },
    });
    harness.piPlatform.failNext("complete", "unavailable");

    const result = await harness.settlement.recoverIncomplete("pay-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
      committed: true,
    });
  });

  it("does not call Pi /complete when the DB-COMPLETED payment is already developerCompleted", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "DONATE",
        amount: 10,
        status: "COMPLETED",
        txId: "abc123",
      },
      pi: { status: { developerCompleted: true } },
    });

    const result = await harness.settlement.recoverIncomplete("pay-1");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      outcome: "already_completed",
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "complete"),
    ).toHaveLength(0);
  });

  it("recoverIncomplete freshly completes a verified transaction, runs critical fulfillment, and emits the completion event", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee,
        purposeId: CALLER.id,
      },
      seed: { users: [makeUser({ points: 10 })] },
    });

    const result = await harness.settlement.recoverIncomplete("pay-1");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      outcome: "completed",
    });
    expect(harness.stores.payments.get("pay-1")).toMatchObject({
      status: "COMPLETED",
      txId: "abc123",
    });
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(
      10 + subscriptionConfig.userPointsPerPi,
    );
    expect(harness.piPlatform.calls).toContainEqual({
      method: "complete",
      paymentId: "pay-1",
      txid: "abc123",
    });
    expect(harness.events.sent).toEqual([
      {
        id: buildEventId.paymentCompleted("pay-1"),
        name: "payments/payment-completed",
        data: { paymentId: "pay-1" },
      },
    ]);
    expect(harness.revalidatedCount).toBe(1);
  });

  it("recoverIncomplete with transaction === null cancels on Pi and soft-transitions INITIALIZED to CANCELLED", async () => {
    const harness = createTestPaymentHarness({
      seed: { payments: [makeStoredPayment({ paymentId: "pay-1" })] },
    });
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-1", transaction: null }),
    );

    const result = await harness.settlement.recoverIncomplete("pay-1");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      outcome: "cancelled",
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toEqual([{ method: "cancel", paymentId: "pay-1" }]);
    expect(harness.stores.payments.get("pay-1")?.status).toBe("CANCELLED");
    expect(harness.stores.payments.has("pay-1")).toBe(true);
  });

  it("recoverIncomplete with transaction === null creates no row when absent", async () => {
    const harness = createTestPaymentHarness();
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-ghost", transaction: null }),
    );

    const result = await harness.settlement.recoverIncomplete("pay-ghost");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-ghost",
      outcome: "cancelled",
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toEqual([{ method: "cancel", paymentId: "pay-ghost" }]);
    expect(harness.stores.payments.has("pay-ghost")).toBe(false);
  });

  it("recoverIncomplete with transaction === null skips Pi cancel when already cancelled on Pi", async () => {
    const harness = createTestPaymentHarness({
      seed: { payments: [makeStoredPayment({ paymentId: "pay-1" })] },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-1",
        transaction: null,
        status: { cancelled: true },
      }),
    );

    const result = await harness.settlement.recoverIncomplete("pay-1");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      outcome: "cancelled",
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toHaveLength(0);
    expect(harness.stores.payments.get("pay-1")?.status).toBe("CANCELLED");
  });

  it("recoverIncomplete with transaction === null rejects 409 when DB row is COMPLETED without cancelling on Pi", async () => {
    const harness = createTestPaymentHarness({
      seed: {
        payments: [
          makeStoredPayment({
            paymentId: "pay-1",
            status: "COMPLETED",
            txId: "abc123",
          }),
        ],
      },
    });
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-1", transaction: null }),
    );

    const result = await harness.settlement.recoverIncomplete("pay-1");

    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toHaveLength(0);
    expect(harness.stores.payments.get("pay-1")?.status).toBe("COMPLETED");
  });

});
