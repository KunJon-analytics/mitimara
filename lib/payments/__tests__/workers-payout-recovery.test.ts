import { describe, expect, it } from "vitest";

import { buildEventId } from "@/lib/payments/rules";
import {
  SimulatedStepCrash,
  createSimulatedStepPort,
  createTestPaymentHarness,
} from "@/lib/payments/testing";
import type { PaymentEventPort } from "@/lib/payments/types";
import {
  createPaymentWorkers,
  paymentStepId,
} from "@/lib/payments/workers";
import {
  CLAIM_REQUEST,
  EXPLORER,
  NOW,
  makePayoutPayment,
  makeStoredPayment,
  payoutCalls,
  setupPayoutWorkers,
  withPayoutPort,
} from "./fixtures";

describe("PaymentWorkers.payout", () => {

  it("syncs a Pi-cancelled incomplete item to CANCELLED instead of submitting or completing it", async () => {
    const { harness, workers } = setupPayoutWorkers({
      incomplete: [
        makePayoutPayment({
          paymentId: "payout-1",
          purposeId: "reward-1",
          status: { cancelled: true },
        }),
      ],
      paymentIds: ["payout-new"],
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toMatchObject({
      outcome: "paid",
      paymentId: "payout-new",
    });

    expect(
      payoutCalls(harness, "submitPayment").map(
        (call) => (call as { paymentId: string }).paymentId,
      ),
    ).toEqual(["payout-new"]);
    expect(payoutCalls(harness, "cancelPayment")).toEqual([]);
    expect(harness.stores.payments.get("payout-1")).toMatchObject({ status: "CANCELLED" });
  });

  it("cancels an unsubmitted incomplete item whose purpose is already COMPLETED (no double payout)", async () => {
    const { harness } = setupPayoutWorkers({
      incomplete: [makePayoutPayment({ paymentId: "payout-dup", purposeId: "reward-done" })],
      seedPayments: [
        makeStoredPayment({
          paymentId: "payout-done",
          amount: 1.5,
          type: "CLAIM_REWARD",
          purposeId: "reward-done",
          status: "COMPLETED",
          txId: "aa11",
        }),
      ],
      paymentIds: ["payout-new"],
    });
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toMatchObject({
      outcome: "paid",
      paymentId: "payout-new",
    });

    expect(payoutCalls(harness, "submitPayment").map((call) => (call as { paymentId: string }).paymentId)).toEqual([
      "payout-new",
    ]);
    expect(payoutCalls(harness, "cancelPayment")).toEqual([
      { method: "cancelPayment", paymentId: "payout-dup" },
    ]);
    expect(harness.stores.payments.get("payout-dup")).toMatchObject({ status: "CANCELLED" });
    expect(harness.stores.payments.get("payout-done")).toMatchObject({ status: "COMPLETED", txId: "aa11" });
  });

  it("completes (never re-submits) an already-submitted incomplete item whose purpose is already COMPLETED", async () => {
    const txid = "b".repeat(64);
    const { harness } = setupPayoutWorkers({
      incomplete: [
        makePayoutPayment({
          paymentId: "payout-dup",
          purposeId: "reward-done",
          transaction: { txid, verified: true, txUrl: `${EXPLORER}/tx/${txid}` },
        }),
      ],
      seedPayments: [
        makeStoredPayment({
          paymentId: "payout-done",
          amount: 1.5,
          type: "CLAIM_REWARD",
          purposeId: "reward-done",
          status: "COMPLETED",
          txId: "aa11",
        }),
      ],
      paymentIds: ["payout-new"],
    });
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort({ events: harness.events });

    await workers.payout(CLAIM_REQUEST, steps);

    expect(payoutCalls(harness, "submitPayment").map((call) => (call as { paymentId: string }).paymentId)).toEqual([
      "payout-new",
    ]);
    expect(payoutCalls(harness, "cancelPayment")).toEqual([]);
    expect(payoutCalls(harness, "completePayment")).toContainEqual({
      method: "completePayment",
      paymentId: "payout-dup",
      txid,
    });
    expect(harness.stores.payments.get("payout-dup")).toMatchObject({ status: "COMPLETED", txId: txid });
    expect(steps.emitted.map((event) => event.id)).toEqual([buildEventId.tgPayoutSent("payout-new")]);
  });

  it("throws a retryable error and leaves the row INITIALIZED when Pi returns no completed txid", async () => {
    const { harness } = setupPayoutWorkers({ paymentIds: ["payout-new"] });
    const workers = withPayoutPort(harness, {
      completePayment: async () => ({ txid: null }),
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(CLAIM_REQUEST, steps)).rejects.toThrow(/not completed/i);

    expect(harness.stores.payments.get("payout-new")).toMatchObject({
      status: "INITIALIZED",
    });
    expect(steps.emitted).toEqual([]);
  });

  it("retries a null completion txid on replay with the same step port instead of memoizing it", async () => {
    const txid = "9".repeat(64);
    const { harness } = setupPayoutWorkers({
      paymentIds: ["payout-new"],
      txids: [txid],
    });
    let completeAttempts = 0;
    const workers = withPayoutPort(harness, {
      async completePayment(paymentId, completeTxid) {
        completeAttempts += 1;
        if (completeAttempts === 1) {
          return { txid: null };
        }
        return harness.piPayouts.completePayment(paymentId, completeTxid);
      },
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(CLAIM_REQUEST, steps)).rejects.toThrow(/not completed/i);
    expect(completeAttempts).toBe(1);

    await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
      outcome: "paid",
      paymentId: "payout-new",
      txid,
    });

    expect(completeAttempts).toBe(2);
    expect(payoutCalls(harness, "completePayment")).toEqual([
      { method: "completePayment", paymentId: "payout-new", txid },
    ]);
    expect(harness.stores.payments.get("payout-new")).toMatchObject({
      status: "COMPLETED",
      txId: txid,
    });
  });

  describe("crash-replay", () => {
    const CRASH_POINTS = [
      "payout.create",
      "payout.submit",
      "payout.persist-submitted",
      "payout.complete",
    ] as const;

    function crashSetup() {
      const harness = createTestPaymentHarness({ now: NOW });
      harness.piPayouts.setIncomplete([]);
      harness.piPayouts.nextPaymentId("payout-new");
      harness.piPayouts.nextTxid("9".repeat(64));
      const workers = createPaymentWorkers(harness.deps);
      return { harness, workers };
    }

    function crashStepId(point: (typeof CRASH_POINTS)[number], paymentId = "payout-new") {
      switch (point) {
        case "payout.create":
          return paymentStepId.payout.create("CLAIM_REWARD", "reward-1");
        case "payout.submit":
          return paymentStepId.payout.submit(paymentId);
        case "payout.persist-submitted":
          return paymentStepId.payout.persistSubmitted(paymentId);
        default:
          return paymentStepId.payout.complete(paymentId);
      }
    }

    function crashingPort(point: (typeof CRASH_POINTS)[number], events: PaymentEventPort) {
      const steps = createSimulatedStepPort({ events });
      steps.setFailAt(crashStepId(point));
      return steps;
    }

    it.each(CRASH_POINTS)("resumes cleanly after a crash at %s", async (point) => {
      const { harness, workers } = crashSetup();
      const steps = crashingPort(point, harness.events);

      await expect(workers.payout(CLAIM_REQUEST, steps)).rejects.toBeInstanceOf(
        SimulatedStepCrash,
      );
      steps.resetFailures();

      await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
        outcome: "paid",
        paymentId: "payout-new",
        txid: "9".repeat(64),
      });

      expect(payoutCalls(harness, "createPayment")).toHaveLength(1);
      expect(payoutCalls(harness, "submitPayment")).toHaveLength(1);
      expect(payoutCalls(harness, "completePayment")).toHaveLength(1);
      expect(payoutCalls(harness, "cancelPayment")).toEqual([]);
      expect(harness.stores.snapshot().payments).toEqual([
        expect.objectContaining({
          paymentId: "payout-new",
          status: "COMPLETED",
          txId: "9".repeat(64),
        }),
      ]);
      expect(steps.emitted).toHaveLength(1);
    });

    it("crash after submit: the persisted txid is reused and submit is never retried", async () => {
      const { harness, workers } = crashSetup();
      const steps = createSimulatedStepPort({
        failAt: paymentStepId.payout.submit("payout-new"),
        events: harness.events,
      });

      await expect(workers.payout(CLAIM_REQUEST, steps)).rejects.toBeInstanceOf(SimulatedStepCrash);
      expect(payoutCalls(harness, "submitPayment")).toHaveLength(1);
      // A StepPort crash right after the submit step memoized must not be
      // mistaken for a submit failure: nothing is cancelled.
      expect(payoutCalls(harness, "cancelPayment")).toEqual([]);
      expect(harness.stores.payments.get("payout-new")).toMatchObject({ status: "INITIALIZED" });
      steps.resetFailures();

      await workers.payout(CLAIM_REQUEST, steps);

      expect(payoutCalls(harness, "submitPayment")).toHaveLength(1);
      expect(payoutCalls(harness, "cancelPayment")).toEqual([]);
      expect(steps.runCounts[paymentStepId.payout.persistSubmitted("payout-new")]).toBe(1);
      expect(steps.runCounts[paymentStepId.payout.complete("payout-new")]).toBe(1);
      expect(harness.stores.payments.get("payout-new")).toMatchObject({
        status: "COMPLETED",
        txId: "9".repeat(64),
      });
    });

    it("crash after complete: replay marks COMPLETED and emits the notice once", async () => {
      const { harness, workers } = crashSetup();
      const steps = crashingPort("payout.complete", harness.events);

      await expect(workers.payout(CLAIM_REQUEST, steps)).rejects.toBeInstanceOf(SimulatedStepCrash);
      expect(harness.stores.payments.get("payout-new")).toMatchObject({ status: "INITIALIZED" });
      steps.resetFailures();

      await workers.payout(CLAIM_REQUEST, steps);
      await workers.payout(CLAIM_REQUEST, steps);

      expect(harness.stores.payments.get("payout-new")).toMatchObject({
        status: "COMPLETED",
        txId: "9".repeat(64),
      });
      expect(payoutCalls(harness, "completePayment")).toHaveLength(1);
      expect(harness.events.sent).toHaveLength(1);
    });

    it("uses entity-keyed step ids only (no list index in any id)", async () => {
      const { harness, workers } = setupPayoutWorkers({
        incomplete: [
          makePayoutPayment({ paymentId: "payout-1", purposeId: "reward-x" }),
          makePayoutPayment({ paymentId: "payout-2", purposeId: "reward-y" }),
        ],
        paymentIds: ["payout-new"],
      });
      const steps = createSimulatedStepPort({ events: harness.events });

      await workers.payout(CLAIM_REQUEST, steps);

      const ids = Object.keys(steps.runCounts);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        expect(id).toMatch(/^(payout\.|.*payout-(1|2|new))/);
        expect(id).not.toMatch(/:\d$/);
      }
    });
  });

  it("reconciles a stale INITIALIZED row missing from the incomplete list without re-creating", async () => {
    const txid = "7".repeat(64);
    const { harness, workers } = setupPayoutWorkers({
      seedPayments: [
        makeStoredPayment({
          paymentId: "payout-stale",
          amount: 1.5,
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
          status: "INITIALIZED",
        }),
      ],
      payments: [
        makePayoutPayment({
          paymentId: "payout-stale",
          transaction: { txid, verified: true, txUrl: `${EXPLORER}/tx/${txid}` },
        }),
      ],
      paymentIds: ["payout-new"],
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
      outcome: "paid",
      paymentId: "payout-stale",
      txid,
    });

    expect(payoutCalls(harness, "getPayment")).toEqual([
      { method: "getPayment", paymentId: "payout-stale" },
    ]);
    expect(payoutCalls(harness, "createPayment")).toEqual([]);
    expect(harness.stores.payments.get("payout-stale")).toMatchObject({
      status: "COMPLETED",
      txId: txid,
    });
  });

  it("reconciles a stale INITIALIZED row with no txid by submitting it instead of re-creating", async () => {
    const txid = "8".repeat(64);
    const { harness, workers } = setupPayoutWorkers({
      seedPayments: [
        makeStoredPayment({
          paymentId: "payout-stale",
          amount: 1.5,
          type: "CLAIM_REWARD",
          purposeId: "reward-1",
        }),
      ],
      payments: [makePayoutPayment({ paymentId: "payout-stale" })],
      paymentIds: ["payout-new"],
      txids: [txid],
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
      outcome: "paid",
      paymentId: "payout-stale",
      txid,
    });
    expect(payoutCalls(harness, "createPayment")).toEqual([]);
    expect(payoutCalls(harness, "submitPayment")).toEqual([
      { method: "submitPayment", paymentId: "payout-stale" },
    ]);
  });
});
