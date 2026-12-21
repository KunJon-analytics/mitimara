import { describe, expect, it } from "vitest";

import { STARTER_POINTS } from "@/config/rules";
import {
  buildEventId,
  floorToStroops,
  formatBountyDepositNotice,
  formatCompletedPaymentNotice,
  formatExchangeCreatedNotice,
  formatPayoutSentNotice,
} from "@/lib/payments/rules";
import {
  SimulatedStepCrash,
  createSimulatedStepPort,
  createTestPaymentHarness,
  type InMemoryBounty,
  type InMemoryExchange,
  type InMemoryUser,
  type SimulatedStepPort,
} from "@/lib/payments/testing";
import type {
  PaymentEvent,
  PaymentEventPort,
  PaymentSettlementDeps,
  PiPaymentSnapshot,
  PayoutRequest,
  StepPort,
  StoredPayment,
} from "@/lib/payments/types";
import {
  PAYOUT_CONCURRENCY,
  createPaymentWorkers,
  paymentStepId,
} from "@/lib/payments/workers";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const EXPLORER = "https://explorer.testnet.minepi.com";

type PiPayoutOverrides = Omit<
  Partial<PiPaymentSnapshot>,
  "status" | "transaction"
> & {
  status?: Partial<PiPaymentSnapshot["status"]>;
  transaction?: PiPaymentSnapshot["transaction"];
};

function makePayoutPayment(overrides: PiPayoutOverrides = {}): PiPaymentSnapshot {
  const { status, transaction, ...rest } = overrides;
  return {
    paymentId: "payout-1",
    uid: "uid-1",
    amount: 1.5,
    direction: "app_to_user",
    type: "CLAIM_REWARD",
    purposeId: "reward-1",
    toAddress: "",
    ...rest,
    status: {
      developerApproved: false,
      transactionVerified: false,
      developerCompleted: false,
      cancelled: false,
      userCancelled: false,
      ...status,
    },
    transaction: transaction === undefined ? null : transaction,
  };
}

function makeStoredPayment(overrides: Partial<StoredPayment> = {}): StoredPayment {
  return {
    paymentId: "pay-1",
    amount: 10,
    type: "DONATE",
    purposeId: "user-1",
    status: "INITIALIZED",
    txId: null,
    isRefunded: false,
    ...overrides,
  };
}

function makeUser(overrides: Partial<InMemoryUser> = {}): InMemoryUser {
  return {
    id: "user-1",
    uid: "uid-1",
    username: "alice",
    points: 200,
    createdAt: new Date(NOW.getTime() - 100 * 24 * 60 * 60 * 1000),
    lastExchangeAt: null,
    eligibleAuthTrees: 1,
    ...overrides,
  };
}

function makeExchange(overrides: Partial<InMemoryExchange> = {}): InMemoryExchange {
  return {
    id: "ex-1",
    userId: "user-1",
    amount: 5,
    pointsTraded: 100,
    status: "INITIATED",
    lastExchange: NOW,
    type: "PLANTER_VERIFIER",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeBounty(overrides: Partial<InMemoryBounty> = {}): InMemoryBounty {
  return {
    id: "bounty-1",
    title: "Plant trees in Nairobi",
    totalBounty: 100,
    bountyClaimed: 10,
    paymentId: "pay-1",
    creatorId: "user-1",
    endDate: NOW,
    centerLatitude: -1.2921,
    centerLongitude: 36.8219,
    radius: 5,
    location: null,
    ...overrides,
  };
}

const CLAIM_REQUEST: PayoutRequest = {
  amount: 1.5,
  memo: "Reward Payment",
  purpose: "reward-1",
  uid: "uid-1",
  type: "CLAIM_REWARD",
};

function names(events: readonly PaymentEvent[]): string[] {
  return events.map((event) => event.name);
}

describe("PAYOUT_CONCURRENCY", () => {
  it("serializes app-to-user payouts", () => {
    expect(PAYOUT_CONCURRENCY).toEqual({ limit: 1 });
  });
});

describe("PaymentWorkers.settleExchange", () => {
  function setup(overrides: {
    user?: InMemoryUser;
    exchange?: InMemoryExchange;
    potBalance?: number;
  }) {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: [overrides.user ?? makeUser()],
        exchanges: [overrides.exchange ?? makeExchange()],
      },
    });
    harness.stores.setPotBalance(overrides.potBalance ?? 50);
    const workers = createPaymentWorkers(harness.deps);
    return { harness, workers };
  }

  it("debits mid-flight points, decrements the pot, and emits deduplicated payout + DEV_MODE notice", async () => {
    const { harness, workers } = setup({});
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
      outcome: "payment_created",
    });

    expect(harness.stores.users.get("user-1")?.points).toBe(100);
    expect(harness.stores.pots.get(harness.config.treeRewardPotName)?.balance).toBe(45);
    expect(harness.stores.exchanges.get("ex-1")?.status).toBe("PAYMENT_CREATED");

    expect(steps.emitted).toEqual([
      {
        id: buildEventId.appToUser("POINTS_EXCHANGE", "ex-1"),
        name: "payments/app-to-user",
        data: {
          amount: 5,
          memo: "Mitimara points exchange for Pi",
          purpose: "ex-1",
          type: "POINTS_EXCHANGE",
          uid: "uid-1",
        },
      },
      {
        id: buildEventId.tgExchangeCreated("ex-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatExchangeCreatedNotice(
            { id: "ex-1", username: "alice", pointsTraded: 100, amount: 5 },
            harness.config,
          ),
          type: "DEV_MODE",
        },
      },
    ]);

    // Replay: nothing re-emitted, nothing re-debited.
    await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
      outcome: "payment_created",
    });
    expect(steps.emitted).toHaveLength(2);
    expect(harness.stores.users.get("user-1")?.points).toBe(100);
  });

  it("denies with zero debits and zero events when points were spent mid-flight", async () => {
    const { harness, workers } = setup({
      user: makeUser({ points: STARTER_POINTS + 100 - 1 }),
    });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
      outcome: "denied",
    });

    expect(harness.stores.exchanges.get("ex-1")?.status).toBe("DENIED");
    expect(harness.stores.users.get("user-1")?.points).toBe(STARTER_POINTS + 99);
    expect(harness.stores.pots.get(harness.config.treeRewardPotName)?.balance).toBe(50);
    expect(steps.emitted).toEqual([]);
    expect(harness.events.sent).toEqual([]);
  });

  it("denies with zero debits and zero events when the pot is short", async () => {
    const { harness, workers } = setup({ potBalance: 4.99 });
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
      outcome: "denied",
    });

    expect(harness.stores.exchanges.get("ex-1")?.status).toBe("DENIED");
    expect(harness.stores.users.get("user-1")?.points).toBe(200);
    expect(harness.stores.pots.get(harness.config.treeRewardPotName)?.balance).toBe(4.99);
    expect(steps.emitted).toEqual([]);
  });

  it.each(["PAYMENT_CREATED", "DENIED"] as const)(
    "ignores an exchange already %s",
    async (status) => {
      const { harness, workers } = setup({ exchange: makeExchange({ status }) });
      const steps = createSimulatedStepPort({ events: harness.events });

      await expect(workers.settleExchange("ex-1", steps)).resolves.toEqual({
        outcome: "ignored",
      });

      expect(harness.stores.users.get("user-1")?.points).toBe(200);
      expect(steps.emitted).toEqual([]);
    },
  );

  it("ignores an unknown exchange", async () => {
    const harness = createTestPaymentHarness({ seed: {} });
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort();

    await expect(workers.settleExchange("missing", steps)).resolves.toEqual({
      outcome: "ignored",
    });
    expect(steps.emitted).toEqual([]);
  });
});

describe("PaymentWorkers.payout", () => {
  function setup(options: {
    seedPayments?: readonly StoredPayment[];
    incomplete?: readonly PiPaymentSnapshot[];
    payments?: readonly PiPaymentSnapshot[];
    paymentIds?: readonly string[];
    txids?: readonly string[];
  } = {}) {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { payments: options.seedPayments ?? [] },
    });
    harness.piPayouts.setIncomplete(options.incomplete ?? []);
    for (const payment of options.payments ?? []) {
      harness.piPayouts.setPayment(payment);
    }
    for (const paymentId of options.paymentIds ?? []) {
      harness.piPayouts.nextPaymentId(paymentId);
    }
    for (const txid of options.txids ?? []) {
      harness.piPayouts.nextTxid(txid);
    }
    const workers = createPaymentWorkers(harness.deps);
    return { harness, workers };
  }

  function withPayoutPort(
    harness: ReturnType<typeof setup>["harness"],
    overrides: Partial<PaymentSettlementDeps["piPayouts"]>,
  ) {
    harness.deps.piPayouts = { ...harness.deps.piPayouts, ...overrides };
    return createPaymentWorkers(harness.deps);
  }

  function payoutCalls(harness: ReturnType<typeof setup>["harness"], method: string) {
    return harness.piPayouts.calls.filter((call) => call.method === method);
  }

  it("exports limit-1 concurrency", () => {
    expect(PAYOUT_CONCURRENCY).toEqual({ limit: 1 });
  });

  it("rejects non-A2U types and non-positive amounts before running any step", async () => {
    const { workers } = setup({});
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
    const { harness, workers } = setup({ paymentIds: ["payout-new"] });
    const steps = createSimulatedStepPort({ events: harness.events });

    await workers.payout({ ...CLAIM_REQUEST, amount: 1.14 }, steps);

    expect(payoutCalls(harness, "createPayment")[0]).toMatchObject({
      request: { ...CLAIM_REQUEST, amount: floorToStroops(1.14) },
    });
  });

  it("returns already_paid for an existing COMPLETED row without calling Pi", async () => {
    const { harness, workers } = setup({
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
    const { harness } = setup({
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
    const { harness, workers } = setup({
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
    const { harness, workers } = setup({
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
      const { harness } = setup({ paymentIds: ["payout-new"] });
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
      const { harness } = setup({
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
      const { harness } = setup({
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
      const { harness } = setup({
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
      const { harness } = setup({ paymentIds: ["payout-new"] });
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
      const { harness, workers } = setup({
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
      const { harness, workers } = setup({ paymentIds: ["payout-new"] });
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
      const { harness, workers } = setup({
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

  it("syncs a Pi-cancelled incomplete item to CANCELLED instead of submitting or completing it", async () => {
    const { harness, workers } = setup({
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
    const { harness } = setup({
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
    const { harness } = setup({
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
    const { harness } = setup({ paymentIds: ["payout-new"] });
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
    const { harness } = setup({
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
      const { harness, workers } = setup({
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
    const { harness, workers } = setup({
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
    const { harness, workers } = setup({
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

describe("PaymentWorkers.afterCompletion", () => {
  function setup(payment: StoredPayment) {
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: { payments: [payment] },
    });
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort({ events: harness.events });
    return { harness, workers, steps };
  }

  it.each(["DONATE", "SUBSCRIBE"])(
    "emits deduplicated pots/balance-updated + TG broadcast for %s",
    async (type) => {
      const { harness, workers, steps } = setup(
        makeStoredPayment({ type, status: "COMPLETED", txId: "aa11", amount: 12.5 }),
      );

      await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: true });

      expect(steps.emitted).toEqual([
        {
          id: buildEventId.potsUpdatedForPayment("pay-1"),
          name: "pots/balance-updated",
          data: { amount: 12.5 },
        },
        {
          id: buildEventId.tgPaymentCompleted("pay-1"),
          name: "notifications/telegram.post",
          data: {
            message: formatCompletedPaymentNotice(
              { amount: 12.5, type, txId: "aa11" },
              harness.config,
            ),
            type: "BROADCAST",
          },
        },
      ]);

      await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: true });
      expect(steps.emitted).toHaveLength(2);
      expect(harness.events.sent).toHaveLength(2);
    },
  );

  it("emits payments/bounty-deposited + TG broadcast for LOCAL_BOUNTY", async () => {
    const { workers, steps } = setup(
      makeStoredPayment({ type: "LOCAL_BOUNTY", purposeId: "bounty-1", status: "COMPLETED", txId: "aa11" }),
    );

    await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: true });

    expect(steps.emitted).toEqual([
      {
        id: buildEventId.bountyDeposited("pay-1"),
        name: "payments/bounty-deposited",
        data: { localHuntId: "bounty-1", paymentId: "pay-1" },
      },
      {
        id: buildEventId.tgPaymentCompleted("pay-1"),
        name: "notifications/telegram.post",
        data: { message: expect.stringContaining("Local Bounty Hunt Deposit"), type: "BROADCAST" },
      },
    ]);
  });

  it("ignores CLAIM_REWARD / POINTS_EXCHANGE app-to-user rows beyond the TG notice", async () => {
    const { workers, steps } = setup(
      makeStoredPayment({ type: "CLAIM_REWARD", status: "COMPLETED", txId: "aa11" }),
    );
    await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: true });
    expect(names(steps.emitted)).toEqual(["notifications/telegram.post"]);
  });

  it.each([
    ["missing", null],
    ["uncompleted", makeStoredPayment({ status: "INITIALIZED", txId: "aa11" })],
    ["cancelled", makeStoredPayment({ status: "CANCELLED", txId: "aa11" })],
    ["refunded", makeStoredPayment({ status: "COMPLETED", txId: "aa11", isRefunded: true })],
  ] as const)("ignores a %s row", async (_label, payment) => {
    const harness = createTestPaymentHarness({ seed: { payments: payment ? [payment] : [] } });
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort({ events: harness.events });

    await expect(workers.afterCompletion("pay-1", steps)).resolves.toEqual({ handled: false });
    expect(steps.emitted).toEqual([]);
    expect(steps.runCounts).toEqual({ [paymentStepId.afterCompletion.load("pay-1")]: 1 });
  });
});

describe("PaymentWorkers.finishDeposit", () => {
  function setup(options: { bounty?: InMemoryBounty | null; geocoder?: "ok" | "null" | "throw" } = {}) {
    const bounty = options.bounty === null ? undefined : (options.bounty ?? makeBounty());
    const harness = createTestPaymentHarness({
      now: NOW,
      seed: bounty ? { bounties: [bounty] } : {},
    });
    harness.geocoder.setLocation("Nairobi, Kenya");
    if (options.geocoder === "null") harness.geocoder.setLocation(null);
    if (options.geocoder === "throw") harness.geocoder.failNext(new Error("locationiq down"));
    const workers = createPaymentWorkers(harness.deps);
    const steps = createSimulatedStepPort({ events: harness.events });
    return { harness, workers, steps, bounty };
  }

  it("never increments bountyClaimed, updates location, and emits deduplicated tax pot + broadcast", async () => {
    const { harness, workers, steps, bounty } = setup();
    const tax = floorToStroops(bounty!.totalBounty * harness.config.localBountyTax);

    await expect(
      workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
    ).resolves.toEqual({ handled: true, location: "Nairobi, Kenya" });

    expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
      bountyClaimed: 10,
      location: "Nairobi, Kenya",
    });
    expect(harness.geocoder.calls).toEqual([{ latitude: -1.2921, longitude: 36.8219 }]);

    expect(steps.emitted).toEqual([
      {
        id: buildEventId.potsUpdatedForBountyTax("pay-1"),
        name: "pots/balance-updated",
        data: { amount: tax },
      },
      {
        id: buildEventId.tgBountyDeposited("pay-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatBountyDepositNotice(
            { ...bounty!, location: null },
            "Nairobi, Kenya",
            harness.config,
          ),
          type: "BROADCAST",
        },
      },
    ]);
    expect(tax).toBeGreaterThan(0);

    await workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps);
    expect(steps.emitted).toHaveLength(2);
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(10);
  });

  it.each(["null", "throw"] as const)(
    "keeps location null and still emits tax pot + broadcast when the geocoder yields %s",
    async (mode) => {
      const { harness, workers, steps, bounty } = setup({ geocoder: mode });
      const tax = floorToStroops(bounty!.totalBounty * harness.config.localBountyTax);

      await expect(
        workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
      ).resolves.toEqual({ handled: true, location: null });

      expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
        bountyClaimed: 10,
        location: null,
      });
      expect(steps.emitted).toEqual([
        {
          id: buildEventId.potsUpdatedForBountyTax("pay-1"),
          name: "pots/balance-updated",
          data: { amount: tax },
        },
        {
          id: buildEventId.tgBountyDeposited("pay-1"),
          name: "notifications/telegram.post",
          data: { message: expect.stringContaining("Unknown"), type: "BROADCAST" },
        },
      ]);
    },
  );

  it("keeps an existing stored location when the geocoder returns null", async () => {
    const { harness, workers, steps } = setup({
      bounty: makeBounty({ location: "Kiambu" }),
      geocoder: "null",
    });

    await expect(
      workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
    ).resolves.toEqual({ handled: true, location: null });
    expect(harness.stores.bounties.get("bounty-1")?.location).toBe("Kiambu");
    expect(steps.emitted[1]?.data).toMatchObject({ message: expect.stringContaining("Kiambu") });
  });

  it("ignores a mismatched (localBountyId, paymentId) pair without geocoding or emitting", async () => {
    const { harness, workers, steps } = setup({ bounty: makeBounty({ paymentId: "pay-other" }) });

    await expect(
      workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
    ).resolves.toEqual({ handled: false, location: null });

    expect(harness.geocoder.calls).toEqual([]);
    expect(steps.emitted).toEqual([]);
    expect(harness.stores.bounties.get("bounty-1")?.location).toBeNull();
  });

  it("ignores an unknown bounty", async () => {
    const { workers, steps } = setup({ bounty: null });

    await expect(
      workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps),
    ).resolves.toEqual({ handled: false, location: null });
    expect(steps.emitted).toEqual([]);
  });

  it("floors the bounty tax to stroops", async () => {
    const { harness, workers, steps } = setup({ bounty: makeBounty({ totalBounty: 29.99 }) });

    await workers.finishDeposit({ paymentId: "pay-1", localBountyId: "bounty-1" }, steps);

    const [taxEvent] = steps.emitted;
    expect(taxEvent).toEqual({
      id: buildEventId.potsUpdatedForBountyTax("pay-1"),
      name: "pots/balance-updated",
      data: {
        amount: floorToStroops(29.99 * harness.config.localBountyTax),
      },
    });
    expect(taxEvent?.name === "pots/balance-updated" && taxEvent.data.amount).toBe(2.999);
  });
});

describe("workers module hygiene", () => {
  it("does not import env-bound modules at runtime", async () => {
    const source = (await import("node:fs")).readFileSync("lib/payments/workers.ts", "utf8");
    expect(source).not.toMatch(/from\s+"@(\/env\.mjs|\/lib\/prisma|\/inngest\/client|\/lib\/auth\/index)"/);
    expect(source).not.toMatch(/from\s+"next\//);
    expect(source).not.toMatch(/\.catch\(/);
  });
});
