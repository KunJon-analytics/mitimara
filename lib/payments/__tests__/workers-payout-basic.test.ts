import { describe, expect, it } from "vitest";

import {
  buildEventId,
  floorToStroops,
  formatPayoutSentNotice,
} from "@/lib/payments/rules";
import { createSimulatedStepPort } from "@/lib/payments/testing";
import type { StoredPayment } from "@/lib/payments/types";
import { PAYOUT_CONCURRENCY } from "@/lib/payments/workers";
import {
  CLAIM_REQUEST,
  EXPLORER,
  makePayoutPayment,
  makeStoredPayment,
  payoutCalls,
  setupPayoutWorkers,
  withPayoutPort,
} from "./fixtures";

describe("PaymentWorkers.payout", () => {

  it("exports limit-1 concurrency", () => {
    expect(PAYOUT_CONCURRENCY).toEqual({ limit: 1 });
  });

  it("rejects non-A2U types and non-positive amounts before running any step", async () => {
    const { workers } = setupPayoutWorkers({});
    const steps = createSimulatedStepPort();

    await expect(
      workers.payout({ ...CLAIM_REQUEST, type: "DONATE" as never }, steps),
    ).rejects.toThrow(/app-to-user/i);
    await expect(
      workers.payout({ ...CLAIM_REQUEST, amount: 0 }, steps),
    ).rejects.toThrow(/amount/i);
    await expect(
      workers.payout({ ...CLAIM_REQUEST, amount: 1e-9 }, steps),
    ).rejects.toThrow(/amount/i);
    await expect(
      workers.payout({ ...CLAIM_REQUEST, amount: Number.NaN }, steps),
    ).rejects.toThrow(/amount/i);

    expect(steps.runAttempts).toEqual({});
    expect(steps.emitted).toEqual([]);
  });

  it("floors the payout amount to stroops when creating the Pi payment", async () => {
    const { harness, workers } = setupPayoutWorkers({ paymentIds: ["payout-new"] });
    const steps = createSimulatedStepPort({ events: harness.events });

    await workers.payout({ ...CLAIM_REQUEST, amount: 1.14 }, steps);

    expect(payoutCalls(harness, "createPayment")[0]).toMatchObject({
      request: { ...CLAIM_REQUEST, amount: floorToStroops(1.14) },
    });
  });

  it("returns already_paid for an existing COMPLETED row without calling Pi", async () => {
    const { harness, workers } = setupPayoutWorkers({
      seedPayments: [
        makeStoredPayment({
          paymentId: "payout-done",
          amount: 1.5,
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
          status: "COMPLETED",
          txId: "aa11",
        }),
      ],
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
      outcome: "already_paid",
      paymentId: "payout-done",
      txid: "aa11",
    });

    expect(harness.piPayouts.calls).toEqual([]);
    expect(steps.emitted).toEqual([]);
  });

  it("drains ALL incomplete payments in paymentId order, then pays the request", async () => {
    const txA = "a".repeat(64);
    const txB = "b".repeat(64);
    const { harness } = setupPayoutWorkers({
      incomplete: [
        // Deliberately out of order.
        makePayoutPayment({ paymentId: "payout-b", purposeId: "reward-b" }),
        makePayoutPayment({
          paymentId: "payout-c",
          purposeId: "reward-c",
          transaction: { txid: txB, verified: true, txUrl: `${EXPLORER}/tx/${txB}` },
        }),
        makePayoutPayment({ paymentId: "payout-a", purposeId: "reward-a" }),
      ],
      paymentIds: ["payout-new"],
      txids: [txA, "c".repeat(64), "d".repeat(64)],
    });

    const dbAtComplete: StoredPayment[] = [];
    const workersWithSpy = withPayoutPort(harness, {
      async completePayment(paymentId, txid) {
        dbAtComplete.push(harness.stores.payments.get(paymentId)!);
        return harness.piPayouts.completePayment(paymentId, txid);
      },
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    const result = await workersWithSpy.payout(CLAIM_REQUEST, steps);

    expect(result).toEqual({
      outcome: "paid",
      paymentId: "payout-new",
      txid: "d".repeat(64),
    });

    const order = (method: string) =>
      payoutCalls(harness, method).map((call) => (call as { paymentId: string }).paymentId);
    expect(order("submitPayment")).toEqual(["payout-a", "payout-b", "payout-new"]);
    expect(order("completePayment")).toEqual([
      "payout-a",
      "payout-b",
      "payout-c",
      "payout-new",
    ]);

    // Item without a txid persists txId while still INITIALIZED, before completion.
    expect(dbAtComplete.find((row) => row.paymentId === "payout-a")).toMatchObject({
      status: "INITIALIZED",
      txId: txA,
    });
    expect(dbAtComplete.find((row) => row.paymentId === "payout-b")).toMatchObject({
      status: "INITIALIZED",
      txId: "c".repeat(64),
    });

    const payments = harness.stores.snapshot().payments;
    expect(payments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ paymentId: "payout-a", status: "COMPLETED", txId: txA }),
        expect.objectContaining({
          paymentId: "payout-b",
          status: "COMPLETED",
          txId: "c".repeat(64),
        }),
        expect.objectContaining({
          paymentId: "payout-c",
          status: "COMPLETED",
          txId: txB,
          amount: 1.5,
          purposeId: "reward-c",
        }),
        expect.objectContaining({
          paymentId: "payout-new",
          status: "COMPLETED",
          txId: "d".repeat(64),
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
        }),
      ]),
    );

    expect(steps.emitted).toEqual([
      {
        id: buildEventId.tgPayoutSent("payout-new"),
        name: "notifications/telegram.post",
        data: {
          message: formatPayoutSentNotice({ amount: 1.5, txid: "d".repeat(64) }, harness.config),
          type: "BROADCAST",
        },
      },
    ]);
  });

  it("pays via a matching incomplete payment instead of creating a duplicate", async () => {
    const txid = "e".repeat(64);
    const { harness, workers } = setupPayoutWorkers({
      incomplete: [
        makePayoutPayment({ paymentId: "payout-2", purposeId: "reward-9" }),
        makePayoutPayment({ paymentId: "payout-1", purposeId: "reward-1", transaction: { txid, verified: true, txUrl: `${EXPLORER}/tx/${txid}` } }),
      ],
      seedPayments: [
        makeStoredPayment({
          paymentId: "payout-1",
          amount: 1.5,
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
        }),
      ],
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
      outcome: "paid",
      paymentId: "payout-1",
      txid,
    });

    expect(payoutCalls(harness, "createPayment")).toEqual([]);
    expect(payoutCalls(harness, "submitPayment")).toEqual([
      { method: "submitPayment", paymentId: "payout-2" },
    ]);
    expect(
      payoutCalls(harness, "completePayment").map(
        (call) => (call as { paymentId: string }).paymentId,
      ),
    ).toEqual(["payout-1", "payout-2"]);
    expect(harness.stores.payments.get("payout-1")).toMatchObject({
      status: "COMPLETED",
      txId: txid,
    });
    expect(harness.stores.payments.get("payout-2")).toMatchObject({
      status: "COMPLETED",
      purposeId: "reward-9",
    });
    expect(steps.emitted.map((event) => event.id)).toEqual([buildEventId.tgPayoutSent("payout-1")]);
  });

  it("returns already_paid (no Pi calls) when a matching COMPLETED row exists even if Pi lists incomplete items", async () => {
    const { harness, workers } = setupPayoutWorkers({
      incomplete: [makePayoutPayment({ paymentId: "payout-1", purposeId: "reward-1" })],
      seedPayments: [
        makeStoredPayment({
          paymentId: "payout-done",
          amount: 1.5,
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
          status: "COMPLETED",
          txId: "aa11",
        }),
        makeStoredPayment({
          paymentId: "payout-1",
          amount: 1.5,
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
        }),
      ],
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
      outcome: "already_paid",
      paymentId: "payout-done",
      txid: "aa11",
    });
    expect(harness.piPayouts.calls).toEqual([]);
  });

});
