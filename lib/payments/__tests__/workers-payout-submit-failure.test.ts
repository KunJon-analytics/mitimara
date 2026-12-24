import { describe, expect, it } from "vitest";

import { buildEventId } from "@/lib/payments/rules";
import {
  createSimulatedStepPort,
  type SimulatedStepPort,
} from "@/lib/payments/testing";
import type { StepPort } from "@/lib/payments/types";
import {
  createPaymentWorkers,
  paymentStepId,
} from "@/lib/payments/workers";
import {
  CLAIM_REQUEST,
  EXPLORER,
  makePayoutPayment,
  payoutCalls,
  setupPayoutWorkers,
  withPayoutPort,
} from "./fixtures";

describe("PaymentWorkers.payout", () => {

  describe("submit-failure cancel safety", () => {
    /** Records what each `run` step actually resolved to. */
    function recordingStepPort(inner: SimulatedStepPort) {
      const resolved: Record<string, unknown> = {};
      const steps: StepPort & { resolved: Record<string, unknown> } = {
        resolved,
        async run(id, fn) {
          const result = await inner.run(id, fn);
          resolved[id] = result;
          return result;
        },
        emit: (id, event) => inner.emit(id, event),
      };
      return { steps, inner };
    }

    it("a piPayouts.submitPayment failure resolves INSIDE the step as { ok: false, error }", async () => {
      const { harness } = setupPayoutWorkers({ paymentIds: ["payout-new"] });
      const workers = createPaymentWorkers(harness.deps);
      const { steps, inner } = recordingStepPort(
        createSimulatedStepPort({ events: harness.events }),
      );
      harness.piPayouts.failNext("submitPayment", new Error("Pi submit exploded"));

      await expect(workers.payout(CLAIM_REQUEST, steps)).rejects.toThrow(/Pi submit exploded/);

      const submitId = paymentStepId.payout.submit("payout-new");
      const cancelId = paymentStepId.payout.cancel("payout-new");
      expect(steps.resolved[submitId]).toEqual({ ok: false, error: "Pi submit exploded" });
      expect(inner.runCounts[submitId]).toBe(1);
      expect(inner.runCounts[cancelId]).toBe(1);
      expect(payoutCalls(harness, "cancelPayment")).toEqual([
        { method: "cancelPayment", paymentId: "payout-new" },
      ]);
      expect(harness.stores.payments.get("payout-new")).toMatchObject({ status: "CANCELLED" });

      // Replay: the failed submit and the cancel are both memoized, so Pi is
      // neither re-submitted nor re-cancelled, and the run still fails cleanly.
      await expect(workers.payout(CLAIM_REQUEST, steps)).rejects.toThrow(/Pi submit exploded/);
      expect(payoutCalls(harness, "submitPayment")).toHaveLength(1);
      expect(payoutCalls(harness, "cancelPayment")).toHaveLength(1);
      expect(inner.runCounts[submitId]).toBe(1);
      expect(inner.runCounts[cancelId]).toBe(1);
    });

    it("drain loop: a piPayouts.submitPayment failure resolves inside the step and is not re-called on replay", async () => {
      const { harness } = setupPayoutWorkers({
        incomplete: [makePayoutPayment({ paymentId: "payout-1", purposeId: "reward-x" })],
        paymentIds: ["payout-new"],
      });
      const workers = createPaymentWorkers(harness.deps);
      const steps = createSimulatedStepPort({ events: harness.events });
      harness.piPayouts.failNext("submitPayment", new Error("Pi submit exploded"));

      await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toMatchObject({
        outcome: "paid",
        paymentId: "payout-new",
      });
      await workers.payout(CLAIM_REQUEST, steps);

      expect(payoutCalls(harness, "submitPayment")).toHaveLength(2);
      expect(payoutCalls(harness, "submitPayment").map((call) => (call as { paymentId: string }).paymentId)).toEqual([
        "payout-1",
        "payout-new",
      ]);
      expect(payoutCalls(harness, "cancelPayment")).toHaveLength(1);
    });

    it("fresh payout: reconciles a linked-txid submit failure via completion without cancelling", async () => {
      const txid = "a".repeat(64);
      const { harness } = setupPayoutWorkers({
        paymentIds: ["payout-new"],
        txids: [txid],
      });
      harness.piPayouts.failNext(
        "submitPayment",
        new Error("This payment already has a linked txid"),
      );
      const workers = withPayoutPort(harness, {
        async getPayment(paymentId) {
          const snapshot = await harness.piPayouts.getPayment(paymentId);
          return {
            ...snapshot,
            status: { ...snapshot.status, transactionVerified: true },
            transaction: {
              txid,
              verified: true,
              txUrl: `${EXPLORER}/tx/${txid}`,
            },
          };
        },
      });
      const steps = createSimulatedStepPort({ events: harness.events });

      await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
        outcome: "paid",
        paymentId: "payout-new",
        txid,
      });

      expect(payoutCalls(harness, "cancelPayment")).toEqual([]);
      expect(payoutCalls(harness, "completePayment")).toEqual([
        { method: "completePayment", paymentId: "payout-new", txid },
      ]);
      expect(harness.stores.payments.get("payout-new")).toMatchObject({
        status: "COMPLETED",
        txId: txid,
      });
      expect(steps.emitted.map((event) => event.id)).toEqual([
        buildEventId.tgPayoutSent("payout-new"),
      ]);
    });

    it("drain loop: reconciles a linked-txid submit failure via completion without cancelling", async () => {
      const txid = "b".repeat(64);
      const newTxid = "c".repeat(64);
      const { harness } = setupPayoutWorkers({
        incomplete: [
          makePayoutPayment({ paymentId: "payout-1", purposeId: "reward-x" }),
        ],
        paymentIds: ["payout-new"],
        txids: [newTxid],
      });
      harness.piPayouts.failNext(
        "submitPayment",
        new Error("This payment already has a linked txid"),
      );
      const workers = withPayoutPort(harness, {
        async getPayment(paymentId) {
          const snapshot = await harness.piPayouts.getPayment(paymentId);
          if (paymentId === "payout-1") {
            return {
              ...snapshot,
              status: { ...snapshot.status, transactionVerified: true },
              transaction: {
                txid,
                verified: true,
                txUrl: `${EXPLORER}/tx/${txid}`,
              },
            };
          }
          return snapshot;
        },
      });
      const steps = createSimulatedStepPort({ events: harness.events });

      await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
        outcome: "paid",
        paymentId: "payout-new",
        txid: newTxid,
      });

      expect(payoutCalls(harness, "cancelPayment")).toEqual([]);
      expect(payoutCalls(harness, "submitPayment").map((call) => (call as { paymentId: string }).paymentId)).toEqual([
        "payout-1",
        "payout-new",
      ]);
      expect(payoutCalls(harness, "completePayment")).toEqual([
        { method: "completePayment", paymentId: "payout-1", txid },
        { method: "completePayment", paymentId: "payout-new", txid: newTxid },
      ]);
      expect(harness.stores.payments.get("payout-1")).toMatchObject({
        status: "COMPLETED",
        txId: txid,
      });
      expect(harness.stores.payments.get("payout-new")).toMatchObject({
        status: "COMPLETED",
        txId: newTxid,
      });
      expect(steps.emitted.map((event) => event.id)).toEqual([
        buildEventId.tgPayoutSent("payout-new"),
      ]);
    });

    it("submit failure reconciles to transaction: null and still runs the top-level awaited cancel step", async () => {
      const { harness } = setupPayoutWorkers({ paymentIds: ["payout-new"] });
      harness.piPayouts.failNext("submitPayment", new Error("Pi submit exploded"));
      let getPaymentCalls = 0;
      const workers = withPayoutPort(harness, {
        async getPayment(paymentId) {
          getPaymentCalls += 1;
          return harness.piPayouts.getPayment(paymentId);
        },
      });
      const steps = createSimulatedStepPort({ events: harness.events });

      await expect(workers.payout(CLAIM_REQUEST, steps)).rejects.toThrow(
        /Pi submit exploded/,
      );

      expect(getPaymentCalls).toBe(1);
      expect(
        steps.runCounts[paymentStepId.payout.reconcileSubmit("payout-new")],
      ).toBe(1);
      expect(steps.runCounts[paymentStepId.payout.cancel("payout-new")]).toBe(1);
      expect(payoutCalls(harness, "cancelPayment")).toEqual([
        { method: "cancelPayment", paymentId: "payout-new" },
      ]);
      expect(harness.stores.payments.get("payout-new")).toMatchObject({
        status: "CANCELLED",
      });
    });
    it("drain loop: returns failure as data, cancels in a top-level step, syncs CANCELLED, and continues", async () => {
      const { harness, workers } = setupPayoutWorkers({
        incomplete: [makePayoutPayment({ paymentId: "payout-1", purposeId: "reward-x" })],
        paymentIds: ["payout-new"],
        txids: ["f".repeat(64)],
      });
      const steps = createSimulatedStepPort({ events: harness.events });
      harness.piPayouts.failNext("submitPayment", new Error("Pi submit exploded"));

      await expect(workers.payout(CLAIM_REQUEST, steps)).resolves.toEqual({
        outcome: "paid",
        paymentId: "payout-new",
        txid: "f".repeat(64),
      });

      expect(payoutCalls(harness, "cancelPayment")).toEqual([
        { method: "cancelPayment", paymentId: "payout-1" },
      ]);
      expect(harness.stores.payments.get("payout-1")).toMatchObject({
        status: "CANCELLED",
        txId: null,
      });
      expect(steps.runCounts[paymentStepId.payout.cancel("payout-1")]).toBe(1);
      expect(steps.runCounts[paymentStepId.payout.submit("payout-1")]).toBe(1);
      expect(payoutCalls(harness, "completePayment")).toEqual([
        { method: "completePayment", paymentId: "payout-new", txid: "f".repeat(64) },
      ]);
    });

    it("fresh payout: returns failure as data, cancels Pi + DB in a top-level step, then throws for retry", async () => {
      const { harness, workers } = setupPayoutWorkers({ paymentIds: ["payout-new"] });
      const steps = createSimulatedStepPort({ events: harness.events });
      harness.piPayouts.failNext("submitPayment", new Error("Pi submit exploded"));

      await expect(workers.payout(CLAIM_REQUEST, steps)).rejects.toThrow(
        /Pi submit exploded/,
      );

      expect(payoutCalls(harness, "cancelPayment")).toEqual([
        { method: "cancelPayment", paymentId: "payout-new" },
      ]);
      expect(harness.stores.payments.get("payout-new")).toMatchObject({
        status: "CANCELLED",
      });
      expect(steps.runCounts[paymentStepId.payout.cancel("payout-new")]).toBe(1);
      expect(steps.emitted).toEqual([]);
    });

    it("a retry after a cancelled fresh payout creates a new payment and pays exactly once", async () => {
      const { harness, workers } = setupPayoutWorkers({
        paymentIds: ["payout-new", "payout-retry"],
        txids: ["2".repeat(64)],
      });
      harness.piPayouts.failNext("submitPayment", new Error("Pi submit exploded"));
      await expect(
        workers.payout(CLAIM_REQUEST, createSimulatedStepPort({ events: harness.events })),
      ).rejects.toThrow(/Pi submit exploded/);

      await expect(
        workers.payout(CLAIM_REQUEST, createSimulatedStepPort({ events: harness.events })),
      ).resolves.toEqual({
        outcome: "paid",
        paymentId: "payout-retry",
        txid: "2".repeat(64),
      });

      expect(payoutCalls(harness, "createPayment")).toHaveLength(2);
      expect(payoutCalls(harness, "submitPayment")).toHaveLength(2);
      expect(payoutCalls(harness, "completePayment")).toEqual([
        { method: "completePayment", paymentId: "payout-retry", txid: "2".repeat(64) },
      ]);
    });
  });

});
