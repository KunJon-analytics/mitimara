import { describe, expect, it } from "vitest";

import { createTestPaymentHarness } from "@/lib/payments/testing";
import { CALLER, makePiPayment, makeStoredPayment } from "./fixtures";

describe("PaymentSettlement.cancelU2A", () => {
  it("checks local DB COMPLETED first and returns 409 without touching Pi", async () => {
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

    const result = await harness.settlement.cancelU2A(CALLER, "pay-1");

    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(harness.piPlatform.calls).toHaveLength(0);
    expect(harness.stores.payments.get("pay-1")?.status).toBe("COMPLETED");
  });

  it("rejects a wrong uid caller with 403 without calling Pi cancel", async () => {
    const harness = createTestPaymentHarness({
      seed: { payments: [makeStoredPayment({ paymentId: "pay-1" })] },
    });
    harness.piPlatform.setPayment(
      makePiPayment({ paymentId: "pay-1", uid: "other-uid" }),
    );

    const result = await harness.settlement.cancelU2A(CALLER, "pay-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toHaveLength(0);
    expect(harness.stores.payments.get("pay-1")?.status).toBe("INITIALIZED");
  });

  it.each([
    { label: "developerCompleted", status: { developerCompleted: true } },
    { label: "transactionVerified", status: { transactionVerified: true } },
  ])(
    "rejects 409 when Pi shows $label",
    async ({ status }) => {
      const harness = createTestPaymentHarness({
        seed: { payments: [makeStoredPayment({ paymentId: "pay-1" })] },
      });
      harness.piPlatform.setPayment(
        makePiPayment({ paymentId: "pay-1", status }),
      );

      const result = await harness.settlement.cancelU2A(CALLER, "pay-1");

      expect(result).toMatchObject({ ok: false, status: 409 });
      expect(
        harness.piPlatform.calls.filter((call) => call.method === "cancel"),
      ).toHaveLength(0);
      expect(harness.stores.payments.get("pay-1")?.status).toBe("INITIALIZED");
    },
  );

  it("cancels on Pi and soft-transitions INITIALIZED to CANCELLED while keeping the row", async () => {
    const harness = createTestPaymentHarness({
      seed: { payments: [makeStoredPayment({ paymentId: "pay-1" })] },
    });
    harness.piPlatform.setPayment(makePiPayment({ paymentId: "pay-1" }));

    const first = await harness.settlement.cancelU2A(CALLER, "pay-1");

    expect(first).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCancelled: false,
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toHaveLength(1);
    expect(harness.stores.payments.get("pay-1")?.status).toBe("CANCELLED");
    expect(harness.stores.payments.has("pay-1")).toBe(true);

    const second = await harness.settlement.cancelU2A(CALLER, "pay-1");

    expect(second).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCancelled: true,
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toHaveLength(1);
    expect(harness.stores.payments.get("pay-1")?.status).toBe("CANCELLED");
  });

  it("skips Pi cancel when Pi already reports userCancelled", async () => {
    const harness = createTestPaymentHarness({
      seed: { payments: [makeStoredPayment({ paymentId: "pay-1" })] },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-1",
        status: { userCancelled: true },
      }),
    );

    const result = await harness.settlement.cancelU2A(CALLER, "pay-1");

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCancelled: false,
    });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "cancel"),
    ).toHaveLength(0);
    expect(harness.stores.payments.get("pay-1")?.status).toBe("CANCELLED");
  });

  it("returns 404 not_found when no local row exists", async () => {
    const harness = createTestPaymentHarness();

    const result = await harness.settlement.cancelU2A(CALLER, "missing");

    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
    expect(harness.piPlatform.calls).toHaveLength(0);
  });
});
