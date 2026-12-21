import { describe, expect, it, vi } from "vitest";

import {
  REWARD_COOLDOWN_DAYS,
  STARTER_POINTS,
  subscriptionConfig,
} from "@/config/rules";
import {
  buildEventId,
  floorToStroops,
} from "@/lib/payments/rules";
import {
  DEFAULT_TREE_REWARD_POT_NAME,
  SimulatedStepCrash,
  createRecordingPaymentEvents,
  createSimulatedStepPort,
  createTestPaymentHarness,
  type InMemoryBounty,
  type InMemoryClaim,
  type InMemoryExchange,
  type InMemoryPaymentStoreSeed,
  type InMemoryUser,
} from "@/lib/payments/testing";
import type {
  HorizonOperation,
  HorizonTransaction,
  PaymentCaller,
  PaymentEvent,
  PaymentFailure,
  PiPaymentSnapshot,
  StoredPayment,
} from "@/lib/payments/types";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const CALLER: PaymentCaller = { id: "user-1", uid: "uid-1" };
const APP_WALLET = "GAPPWALLET";
const HORIZON_URL = "https://api.mainnet.minepi.com/transactions/abc123";

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
}

type PiPaymentOverrides = Omit<
  Partial<PiPaymentSnapshot>,
  "status" | "transaction"
> & {
  status?: Partial<PiPaymentSnapshot["status"]>;
  transaction?: PiPaymentSnapshot["transaction"];
};

function makePiPayment(overrides: PiPaymentOverrides = {}): PiPaymentSnapshot {
  const { status, transaction, ...rest } = overrides;
  return {
    paymentId: "pay-1",
    uid: CALLER.uid,
    amount: 10,
    direction: "user_to_app",
    type: "DONATE",
    purposeId: CALLER.id,
    toAddress: APP_WALLET,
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
    purposeId: CALLER.id,
    status: "INITIALIZED",
    txId: null,
    isRefunded: false,
    ...overrides,
  };
}

type HorizonOverrides = Partial<Omit<HorizonTransaction, "operations">> & {
  amount?: string;
  to?: string;
  operations?: readonly HorizonOperation[];
};

function makeHorizonTx(overrides: HorizonOverrides = {}): HorizonTransaction {
  const { amount = "10.0000000", to = APP_WALLET, operations, ...rest } = overrides;
  return {
    hash: "abc123",
    successful: true,
    memoType: "text",
    memo: "pay-1",
    ...rest,
    operations: operations ?? [
      {
        type: "payment",
        assetType: "native",
        to,
        amount,
      },
    ],
  };
}

function makeUser(overrides: Partial<InMemoryUser> = {}): InMemoryUser {
  return {
    id: CALLER.id,
    uid: CALLER.uid,
    username: "alice",
    points: 10,
    createdAt: daysAgo(100),
    lastExchangeAt: null,
    eligibleAuthTrees: 1,
    ...overrides,
  };
}

function makeBounty(overrides: Partial<InMemoryBounty> = {}): InMemoryBounty {
  return {
    id: "bounty-1",
    title: "Bounty",
    totalBounty: 10,
    bountyClaimed: 0,
    paymentId: null,
    creatorId: CALLER.id,
    endDate: daysAgo(1),
    centerLatitude: 1.5,
    centerLongitude: 2.5,
    radius: 5,
    location: null,
    ...overrides,
  };
}

function makeClaim(overrides: Partial<InMemoryClaim> = {}): InMemoryClaim {
  return {
    id: "reward-1",
    localBountyId: "bounty-1",
    userId: CALLER.id,
    treesPlanted: 1,
    treesVerified: 0,
    isClaimed: false,
    ...overrides,
  };
}

function makeExchange(overrides: Partial<InMemoryExchange> = {}): InMemoryExchange {
  return {
    id: "exchange-1",
    userId: CALLER.id,
    amount: 20,
    pointsTraded: 200,
    status: "INITIATED",
    lastExchange: daysAgo(30),
    type: "PLANTER_VERIFIER",
    createdAt: daysAgo(1),
    updatedAt: daysAgo(1),
    ...overrides,
  };
}

function completionHarness(input: {
  payment?: Partial<StoredPayment>;
  pi?: PiPaymentOverrides;
  horizon?: HorizonOverrides;
  seed?: InMemoryPaymentStoreSeed;
  showOnEventError?: boolean;
} = {}) {
  const onEventError = vi.fn();
  const harness = createTestPaymentHarness({
    seed: input.seed,
    onEventError: input.showOnEventError === false ? undefined : onEventError,
  });
  const payment = makeStoredPayment({
    paymentId: "pay-1",
    status: "INITIALIZED",
    ...input.payment,
  });
  harness.stores.payments.set(payment.paymentId, payment);

  const piOverrides: PiPaymentOverrides = {
    paymentId: payment.paymentId,
    type: payment.type,
    purposeId: payment.purposeId,
    amount: payment.amount,
    ...input.pi,
  };
  if (piOverrides.transaction === undefined) {
    piOverrides.transaction = {
      txid: "abc123",
      verified: true,
      txUrl: HORIZON_URL,
    };
  }
  harness.piPlatform.setPayment(makePiPayment(piOverrides));
  harness.horizon.setTransaction(
    makeHorizonTx({
      hash: "abc123",
      memo: payment.paymentId,
      amount: String(payment.amount),
      ...input.horizon,
    }),
  );
  return { harness, onEventError };
}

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

  it.each(["CLAIM_REWARD", "POINTS_EXCHANGE", "UNKNOWN"])(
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
});

describe("PaymentSettlement.completeU2A and recoverIncomplete", () => {
  it("completes a SUBSCRIBE payment, credits points once, and emits once", async () => {
    const { harness } = completionHarness({
      payment: {
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee,
        purposeId: CALLER.id,
      },
      seed: { users: [makeUser({ points: 10 })] },
    });

    const first = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
      txid: "abc123",
    });

    expect(first).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCompleted: false,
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

    const second = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
      txid: "abc123",
    });

    expect(second).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCompleted: true,
    });
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(
      10 + subscriptionConfig.userPointsPerPi,
    );
    expect(harness.events.sent).toHaveLength(1);
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "complete"),
    ).toHaveLength(1);
  });

  it("activates a LOCAL_BOUNTY deposit exactly once", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      },
      seed: {
        users: [makeUser({ points: 10 })],
        bounties: [makeBounty({ totalBounty: 10, creatorId: CALLER.id })],
      },
    });

    const first = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(first).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCompleted: false,
    });
    expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
      paymentId: "pay-1",
      bountyClaimed: floorToStroops(10 * 0.1),
    });
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(10 + 5 * 3);
    expect(harness.events.sent).toHaveLength(1);

    const retry = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(retry).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCompleted: true,
    });
    expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
      paymentId: "pay-1",
      bountyClaimed: floorToStroops(10 * 0.1),
    });
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(10 + 5 * 3);
    expect(harness.events.sent).toHaveLength(1);
  });

  it.each([
    {
      label: "underpayment",
      horizon: { amount: "0.01" },
    },
    {
      label: "wrong recipient",
      horizon: { to: "GOTHERWALLET" },
    },
    {
      label: "failed transaction",
      horizon: { successful: false },
    },
    {
      label: "wrong memo",
      horizon: { memo: "pay-other" },
    },
    {
      label: "non-text memo",
      horizon: { memoType: "none" },
    },
  ])(
    "rejects $label without DB mutation or Pi /complete",
    async ({ horizon }) => {
      const { harness } = completionHarness({
        payment: { paymentId: "pay-1", amount: 10, type: "DONATE" },
        horizon,
      });
      const before = harness.stores.snapshot();

      const result = await harness.settlement.completeU2A(CALLER, {
        paymentId: "pay-1",
      });

      expect(result).toMatchObject({
        ok: false,
        failure: "unverified_transaction",
        status: 400,
      });
      expect(
        harness.piPlatform.calls.filter((call) => call.method === "complete"),
      ).toHaveLength(0);
      expect(harness.events.sent).toHaveLength(0);
      expect(harness.stores.snapshot()).toEqual(before);
    },
  );

  it("rejects an invalid Horizon URL/origin before fetching Horizon or mutating DB", async () => {
    const { harness } = completionHarness({
      payment: { paymentId: "pay-1", amount: 10, type: "DONATE" },
    });
    harness.piPlatform.setPayment(
      makePiPayment({
        paymentId: "pay-1",
        type: "DONATE",
        amount: 10,
        transaction: {
          txid: "abc123",
          verified: true,
          txUrl: "https://evil.example.com/transactions/abc123",
        },
      }),
    );
    const before = harness.stores.snapshot();

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "unverified_transaction",
      status: 400,
    });
    expect(harness.horizon.calls).toHaveLength(0);
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "complete"),
    ).toHaveLength(0);
    expect(harness.stores.snapshot()).toEqual(before);
  });

  it("rejects a completeU2A call from a different uid", async () => {
    const { harness } = completionHarness({
      payment: { paymentId: "pay-1", amount: 10, type: "DONATE" },
      pi: { uid: "other-uid" },
    });
    const before = harness.stores.snapshot();

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
    expect(harness.stores.snapshot()).toEqual(before);
  });

  it("rejects a completeU2A call whose expected txid does not match the Pi transaction", async () => {
    const { harness } = completionHarness({
      payment: { paymentId: "pay-1", amount: 10, type: "DONATE" },
    });
    const before = harness.stores.snapshot();

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
      txid: "different-txid",
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "unverified_transaction",
      status: 400,
    });
    expect(harness.stores.snapshot()).toEqual(before);
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "complete"),
    ).toHaveLength(0);
    expect(harness.events.sent).toHaveLength(0);
  });

  it("rejects a Pi payment whose toAddress is not the expected app wallet", async () => {
    const { harness } = completionHarness({
      payment: { paymentId: "pay-1", amount: 10, type: "DONATE" },
      pi: { toAddress: "GOTHERWALLET" },
    });
    const before = harness.stores.snapshot();

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "unverified_transaction",
      status: 400,
    });
    expect(harness.stores.snapshot()).toEqual(before);
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "complete"),
    ).toHaveLength(0);
  });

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

  it("rejects completing a CANCELLED row with 409", async () => {
    const { harness } = completionHarness({
      payment: { paymentId: "pay-1", amount: 10, type: "DONATE", status: "CANCELLED" },
    });
    const before = harness.stores.snapshot();

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "complete"),
    ).toHaveLength(0);
    expect(harness.stores.snapshot()).toEqual(before);
  });

  it("returns retryable 503 committed:true when Pi /complete fails after DB commit, and reconciles on retry without double fulfillment", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "SUBSCRIBE",
        amount: subscriptionConfig.fee,
        purposeId: CALLER.id,
      },
      seed: { users: [makeUser({ points: 10 })] },
    });
    harness.piPlatform.failNext("complete", "unavailable");

    const first = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
      txid: "abc123",
    });

    expect(first).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
      committed: true,
    });
    expect(harness.stores.payments.get("pay-1")).toMatchObject({
      status: "COMPLETED",
      txId: "abc123",
    });
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(
      10 + subscriptionConfig.userPointsPerPi,
    );
    expect(harness.events.sent).toEqual([
      {
        id: buildEventId.paymentCompleted("pay-1"),
        name: "payments/payment-completed",
        data: { paymentId: "pay-1" },
      },
    ]);
    expect(harness.revalidatedCount).toBe(1);

    const retry = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
      txid: "abc123",
    });

    expect(retry).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCompleted: true,
    });
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(
      10 + subscriptionConfig.userPointsPerPi,
    );
    const completeCalls = harness.piPlatform.calls.filter(
      (call) => call.method === "complete",
    );
    expect(completeCalls).toHaveLength(2);
    expect(completeCalls.map((call) => call.txid)).toEqual([
      "abc123",
      "abc123",
    ]);
    expect(harness.events.sent).toHaveLength(1);
    expect(harness.revalidatedCount).toBe(1);
  });

  it.each(["conflict", "not_found"] as const)(
    "normalizes post-commit Pi /complete %s errors to retryable 503 with committed:true",
    async (reason) => {
      const { harness } = completionHarness({
        payment: {
          paymentId: "pay-1",
          type: "DONATE",
          amount: 10,
        },
      });
      harness.piPlatform.failNext("complete", reason);

      const result = await harness.settlement.completeU2A(CALLER, {
        paymentId: "pay-1",
      });

      expect(result).toMatchObject({
        ok: false,
        failure: "provider_unavailable",
        status: 503,
        retryable: true,
        committed: true,
      });
      expect(harness.stores.payments.get("pay-1")?.status).toBe("COMPLETED");
      expect(harness.events.sent).toHaveLength(1);
    },
  );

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

  it("forwards an event send failure to onEventError and still returns ok:true", async () => {
    const { harness, onEventError } = completionHarness({
      payment: { paymentId: "pay-1", amount: 10, type: "DONATE" },
    });
    harness.events.failNext(new Error("event sink down"));

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCompleted: false,
    });
    expect(onEventError).toHaveBeenCalledTimes(1);
    const [error, eventName] = onEventError.mock.calls[0];
    expect((error as Error).message).toBe("event sink down");
    expect(eventName).toBe("payments/payment-completed");
    expect(harness.revalidatedCount).toBe(1);
  });
});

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

describe("PaymentSettlement.claimReward", () => {
  function claimSeed(): InMemoryPaymentStoreSeed {
    return {
      users: [makeUser({ id: CALLER.id, uid: CALLER.uid })],
      bounties: [
        makeBounty({
          id: "bounty-1",
          totalBounty: 100,
          paymentId: "pay-fund",
          endDate: daysAgo(1),
        }),
      ],
      claims: [
        makeClaim({
          id: "reward-1",
          localBountyId: "bounty-1",
          userId: CALLER.id,
          treesPlanted: 1,
          treesVerified: 0,
        }),
        makeClaim({
          id: "reward-2",
          localBountyId: "bounty-1",
          userId: "other-user",
          treesPlanted: 1,
          treesVerified: 0,
        }),
      ],
    };
  }

  it("claims a reward atomically and emits a deduplicated app-to-user event", async () => {
    const harness = createTestPaymentHarness({ seed: claimSeed() });

    const result = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(result).toEqual({
      ok: true,
      rewardId: "reward-1",
      amount: 50,
    });
    expect(harness.stores.claims.get("reward-1")?.isClaimed).toBe(true);
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(50);
    expect(harness.events.sent).toEqual([
      {
        id: buildEventId.appToUser("CLAIM_REWARD", "reward-1"),
        name: "payments/app-to-user",
        data: {
          amount: 50,
          memo: `Reward Payment for ${harness.config.siteName} Bounty Hunt Contest`,
          purpose: "reward-1",
          type: "CLAIM_REWARD",
          uid: CALLER.uid,
        },
      },
    ]);

    const second = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(second).toMatchObject({
      ok: false,
      failure: "not_claimable",
      status: 409,
    });
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(50);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("retries cleanly on an injected P2034 serialization failure", async () => {
    const harness = createTestPaymentHarness({ seed: claimSeed() });
    harness.stores.failNextWithP2034();

    const result = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(result).toEqual({
      ok: true,
      rewardId: "reward-1",
      amount: 50,
    });
    expect(harness.stores.stats.p2034Injected).toBeGreaterThanOrEqual(1);
    expect(harness.stores.stats.p2034Retries).toBeGreaterThanOrEqual(1);
    expect(harness.stores.claims.get("reward-1")?.isClaimed).toBe(true);
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(50);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("rejects an unfunded bounty", async () => {
    const seed = claimSeed();
    seed.bounties = [makeBounty({ id: "bounty-1", totalBounty: 100, paymentId: null, endDate: daysAgo(1) })];
    const harness = createTestPaymentHarness({ seed });

    const result = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "no_reward",
      status: 409,
    });
    expect(harness.stores.claims.get("reward-1")?.isClaimed).toBe(false);
  });

  it("rejects an active bounty", async () => {
    const seed = claimSeed();
    seed.bounties = [
      makeBounty({
        id: "bounty-1",
        totalBounty: 100,
        paymentId: "pay-fund",
        endDate: new Date(NOW.getTime() + 60_000),
      }),
    ];
    const harness = createTestPaymentHarness({ seed });

    const result = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "not_claimable",
      status: 409,
    });
    expect(harness.stores.claims.get("reward-1")?.isClaimed).toBe(false);
  });

  it("rejects a wrong owner", async () => {
    const harness = createTestPaymentHarness({ seed: claimSeed() });

    const result = await harness.settlement.claimReward(
      { id: "intruder", uid: "uid-intruder" },
      "reward-1",
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
    expect(harness.stores.claims.get("reward-1")?.isClaimed).toBe(false);
    expect(harness.events.sent).toHaveLength(0);
  });

  it("rejects a double claim", async () => {
    const seed = claimSeed();
    seed.claims = (seed.claims ?? []).map((claim) =>
      claim.id === "reward-1" ? { ...claim, isClaimed: true } : claim,
    );
    const harness = createTestPaymentHarness({ seed });

    const result = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "not_claimable",
      status: 409,
    });
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(0);
  });

  it("rejects a zero reward", async () => {
    const seed = claimSeed();
    seed.claims = [
      makeClaim({
        id: "reward-1",
        localBountyId: "bounty-1",
        userId: CALLER.id,
        treesPlanted: 0,
        treesVerified: 0,
      }),
    ];
    const harness = createTestPaymentHarness({ seed });

    const result = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(result).toMatchObject({
      ok: false,
      failure: "no_reward",
      status: 409,
    });
    expect(harness.stores.claims.get("reward-1")?.isClaimed).toBe(false);
  });

  it("rejects a missing reward with 404", async () => {
    const seed = claimSeed();
    seed.claims = [];
    const harness = createTestPaymentHarness({ seed });

    const result = await harness.settlement.claimReward(CALLER, "missing");

    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });
});

describe("PaymentSettlement.initiateExchange", () => {
  function exchangeSeed(): InMemoryPaymentStoreSeed {
    return {
      users: [
        makeUser({
          id: CALLER.id,
          uid: CALLER.uid,
          points: 210,
          createdAt: daysAgo(100),
          lastExchangeAt: daysAgo(REWARD_COOLDOWN_DAYS + 2),
          eligibleAuthTrees: 1,
        }),
        makeUser({
          id: "user-2",
          uid: "uid-2",
          username: "bob",
          points: 790,
          createdAt: daysAgo(100),
          lastExchangeAt: daysAgo(REWARD_COOLDOWN_DAYS + 2),
          eligibleAuthTrees: 1,
        }),
      ],
      pots: [{ name: DEFAULT_TREE_REWARD_POT_NAME, balance: 100 }],
    };
  }

  it("creates an INITIATED exchange, emits points/exchange.added, and revalidates", async () => {
    const harness = createTestPaymentHarness({ seed: exchangeSeed() });

    const result = await harness.settlement.initiateExchange(CALLER);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const exchangeId = result.exchangeId;
    expect(exchangeId.length).toBeGreaterThan(0);
    expect(harness.stores.exchanges.get(exchangeId)).toMatchObject({
      id: exchangeId,
      userId: CALLER.id,
      status: "INITIATED",
      amount: 20,
      pointsTraded: 210 - STARTER_POINTS,
      type: "PLANTER_VERIFIER",
    });
    expect(harness.events.sent).toEqual([
      {
        id: buildEventId.exchangeAdded(exchangeId),
        name: "points/exchange.added",
        data: { id: exchangeId },
      },
    ]);
    expect(harness.revalidatedCount).toBe(1);
  });

  it("retries cleanly on an injected P2034 serialization failure", async () => {
    const harness = createTestPaymentHarness({ seed: exchangeSeed() });
    harness.stores.failNextWithP2034();

    const result = await harness.settlement.initiateExchange(CALLER);

    expect(result.ok).toBe(true);
    expect(harness.stores.stats.p2034Injected).toBeGreaterThanOrEqual(1);
    expect(harness.stores.stats.p2034Retries).toBeGreaterThanOrEqual(1);
    expect(harness.stores.exchanges.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
    expect(harness.revalidatedCount).toBe(1);
  });

  it("rejects insufficient points", async () => {
    const seed = exchangeSeed();
    seed.users = (seed.users ?? []).map((user) =>
      user.id === CALLER.id ? { ...user, points: 50 } : user,
    );
    const harness = createTestPaymentHarness({ seed });

    const result = await harness.settlement.initiateExchange(CALLER);

    expect(result).toMatchObject({
      ok: false,
      failure: "insufficient_points",
      status: 400,
    });
    expect(harness.stores.exchanges.size).toBe(0);
    expect(harness.events.sent).toHaveLength(0);
    expect(harness.revalidatedCount).toBe(0);
  });

  it("rejects when a pending exchange exists", async () => {
    const seed = exchangeSeed();
    seed.exchanges = [makeExchange({ id: "exchange-pending", userId: CALLER.id })];
    const harness = createTestPaymentHarness({ seed });

    const result = await harness.settlement.initiateExchange(CALLER);

    expect(result).toMatchObject({
      ok: false,
      failure: "pending_exchange",
      status: 409,
    });
    expect(harness.stores.exchanges.size).toBe(1);
  });

  it("rejects during cooldown", async () => {
    const seed = exchangeSeed();
    seed.users = (seed.users ?? []).map((user) =>
      user.id === CALLER.id ? { ...user, lastExchangeAt: daysAgo(5) } : user,
    );
    const harness = createTestPaymentHarness({ seed });

    const result = await harness.settlement.initiateExchange(CALLER);

    expect(result).toMatchObject({
      ok: false,
      failure: "cooldown",
      status: 409,
    });
    expect(harness.stores.exchanges.size).toBe(0);
  });

  it("rejects when the user has no authentic trees", async () => {
    const seed = exchangeSeed();
    seed.users = (seed.users ?? []).map((user) =>
      user.id === CALLER.id ? { ...user, eligibleAuthTrees: 0 } : user,
    );
    const harness = createTestPaymentHarness({ seed });

    const result = await harness.settlement.initiateExchange(CALLER);

    expect(result).toMatchObject({
      ok: false,
      failure: "no_eligible_trees",
      status: 400,
    });
    expect(harness.stores.exchanges.size).toBe(0);
  });

  it.each([0, 0.5])(
    "rejects an empty or zero-amount pot (balance %p)",
    async (balance) => {
      const seed = exchangeSeed();
      seed.pots = [{ name: DEFAULT_TREE_REWARD_POT_NAME, balance }];
      const harness = createTestPaymentHarness({ seed });

      const result = await harness.settlement.initiateExchange(CALLER);

      expect(result).toMatchObject({
        ok: false,
        failure: "invalid_amount",
        status: 400,
      });
      expect(harness.stores.exchanges.size).toBe(0);
      expect(harness.events.sent).toHaveLength(0);
    },
  );
});

describe("in-memory test harness helpers", () => {
  it("recording events dedup by event.id and support failNext", async () => {
    const events = createRecordingPaymentEvents();
    const event: PaymentEvent = {
      id: "payments/payment-completed:pay-1",
      name: "payments/payment-completed",
      data: { paymentId: "pay-1" },
    };

    await events.send(event);
    await events.send(event);

    expect(events.sent).toEqual([event]);
    expect(events.attempted).toHaveLength(2);

    events.failNext(new Error("boom"));
    await expect(events.send(event)).rejects.toThrow("boom");
    expect(events.sent).toHaveLength(1);
    expect(events.attempted).toHaveLength(3);
  });

  it("simulated step port memoizes runs, injects crashes after a step, and replays cleanly", async () => {
    const steps = createSimulatedStepPort({ failAt: "step-2" });
    const calls: string[] = [];

    await expect(
      steps.run("step-1", async () => {
        calls.push("step-1");
        return 1;
      }),
    ).resolves.toBe(1);
    await expect(
      steps.run("step-2", async () => {
        calls.push("step-2");
        return 2;
      }),
    ).rejects.toBeInstanceOf(SimulatedStepCrash);

    await expect(
      steps.run("step-1", async () => {
        calls.push("step-1-replay");
        return 99;
      }),
    ).resolves.toBe(1);
    await expect(
      steps.run("step-2", async () => {
        calls.push("step-2-replay");
        return 99;
      }),
    ).resolves.toBe(2);

    expect(calls).toEqual(["step-1", "step-2"]);
    expect(steps.runCounts).toEqual({ "step-1": 1, "step-2": 1 });
  });

  it("simulated step port memoizes emits and forwards to a recording event sink once", async () => {
    const events = createRecordingPaymentEvents();
    const steps = createSimulatedStepPort({ events });
    const event: PaymentEvent = {
      id: "points/exchange.added:exchange-1",
      name: "points/exchange.added",
      data: { id: "exchange-1" },
    };

    await steps.emit("emit-exchange", event);
    await steps.emit("emit-exchange", event);

    expect(steps.emitted).toEqual([event]);
    expect(events.sent).toEqual([event]);
    expect(events.attempted).toHaveLength(1);
  });

  it("snapshot returns cloned, deterministic state", async () => {
    const harness = createTestPaymentHarness({
      seed: {
        payments: [makeStoredPayment({ paymentId: "pay-b" }), makeStoredPayment({ paymentId: "pay-a" })],
      },
    });

    const snapshot = harness.stores.snapshot();
    expect(snapshot.payments.map((payment) => payment.paymentId)).toEqual([
      "pay-a",
      "pay-b",
    ]);

    snapshot.payments[0] = { ...snapshot.payments[0], status: "CANCELLED" };
    expect(harness.stores.payments.get("pay-a")?.status).toBe("INITIALIZED");
  });

  it("maps a PaymentPortError from a port into a typed failure", async () => {
    const harness = createTestPaymentHarness();
    harness.piPlatform.setPayment(makePiPayment({ paymentId: "pay-1" }));
    harness.piPlatform.failNext("approve", "unavailable");

    const raw = await harness.settlement.approveU2A(CALLER, "pay-1");
    const failure = raw as PaymentFailure;

    expect(failure).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
    });
  });
});
