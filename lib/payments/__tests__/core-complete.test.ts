import { describe, expect, it } from "vitest";

import { subscriptionConfig } from "@/config/rules";
import { buildEventId, floorToStroops } from "@/lib/payments/rules";
import {
  CALLER,
  NOW,
  completionHarness,
  makeBounty,
  makePiPayment,
  makeUser,
} from "./fixtures";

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
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(10 + 5);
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
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(10 + 5);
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

  it("approves a LOCAL_BOUNTY deposit before endDate and completes it after endDate", async () => {
    const endDate = new Date(NOW.getTime() + 60_000);
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      },
      seed: {
        users: [makeUser({ points: 10 })],
        bounties: [
          makeBounty({
            totalBounty: 10,
            creatorId: CALLER.id,
            endDate,
          }),
        ],
      },
    });

    harness.stores.payments.delete("pay-1");

    const approval = await harness.settlement.approveU2A(CALLER, "pay-1");
    expect(approval).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyApproved: false,
    });

    harness.setNow(new Date(endDate.getTime() + 60_000));

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(result).toEqual({
      ok: true,
      paymentId: "pay-1",
      alreadyCompleted: false,
    });
    expect(harness.stores.payments.get("pay-1")).toMatchObject({
      status: "COMPLETED",
      txId: "abc123",
    });
    expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
      paymentId: "pay-1",
      bountyClaimed: floorToStroops(10 * 0.1),
    });
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(10 + 5);
    expect(harness.events.sent).toEqual([
      {
        id: buildEventId.paymentCompleted("pay-1"),
        name: "payments/payment-completed",
        data: { paymentId: "pay-1" },
      },
    ]);
    expect(harness.piPlatform.calls).toContainEqual({
      method: "complete",
      paymentId: "pay-1",
      txid: "abc123",
    });
    expect(
      harness.piPlatform.getPaymentSnapshot("pay-1")?.status.developerCompleted,
    ).toBe(true);
  });

  it("rejects completing a LOCAL_BOUNTY deposit when totalBounty changed before completion", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      },
      seed: {
        users: [makeUser({ points: 10 })],
        bounties: [
          makeBounty({
            totalBounty: 12,
            creatorId: CALLER.id,
          }),
        ],
      },
    });
    const before = harness.stores.snapshot();

    const result = await harness.settlement.completeU2A(CALLER, {
      paymentId: "pay-1",
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "amount_mismatch",
      status: 400,
      message: "Payment amount does not match the local bounty total",
    });
    expect(harness.stores.snapshot()).toEqual(before);
    expect(harness.events.sent).toHaveLength(0);
    expect(
      harness.piPlatform.calls.filter((call) => call.method === "complete"),
    ).toHaveLength(0);
  });

  it("recovers a verified LOCAL_BOUNTY deposit whose endDate has since passed", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      },
      seed: {
        users: [makeUser({ points: 10 })],
        bounties: [
          makeBounty({
            totalBounty: 10,
            creatorId: CALLER.id,
            endDate: new Date(NOW.getTime() - 1_000),
          }),
        ],
      },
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
    expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
      paymentId: "pay-1",
      bountyClaimed: floorToStroops(10 * 0.1),
    });
    expect(harness.stores.users.get(CALLER.id)?.points).toBe(10 + 5);
    expect(harness.events.sent).toEqual([
      {
        id: buildEventId.paymentCompleted("pay-1"),
        name: "payments/payment-completed",
        data: { paymentId: "pay-1" },
      },
    ]);
    expect(harness.piPlatform.calls).toContainEqual({
      method: "complete",
      paymentId: "pay-1",
      txid: "abc123",
    });
    expect(
      harness.piPlatform.getPaymentSnapshot("pay-1")?.status.developerCompleted,
    ).toBe(true);
  });

  it("in-memory completeU2A completes a LOCAL_BOUNTY deposit whose endDate has passed and funds the bounty", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      },
      seed: {
        users: [makeUser({ points: 10 })],
        bounties: [
          makeBounty({
            totalBounty: 10,
            creatorId: CALLER.id,
            endDate: new Date(NOW.getTime() - 1_000),
          }),
        ],
      },
    });

    const result = await harness.stores.ports.payments.completeU2A({
      paymentId: "pay-1",
      txid: "tx-1",
    });

    expect(result).toEqual({
      transitioned: true,
      type: "LOCAL_BOUNTY",
      purposeId: "bounty-1",
      amount: 10,
    });
    expect(harness.stores.payments.get("pay-1")).toMatchObject({
      status: "COMPLETED",
      txId: "tx-1",
    });
    expect(harness.stores.bounties.get("bounty-1")).toMatchObject({
      paymentId: "pay-1",
      bountyClaimed: floorToStroops(10 * 0.1),
    });
  });

  it("in-memory completeU2A rejects changed totalBounty before mutating the payment", async () => {
    const { harness } = completionHarness({
      payment: {
        paymentId: "pay-1",
        type: "LOCAL_BOUNTY",
        amount: 10,
        purposeId: "bounty-1",
      },
      seed: {
        users: [makeUser({ points: 10 })],
        bounties: [
          makeBounty({
            totalBounty: 12,
            creatorId: CALLER.id,
          }),
        ],
      },
    });
    const before = harness.stores.snapshot();

    await expect(
      harness.stores.ports.payments.completeU2A({
        paymentId: "pay-1",
        txid: "tx-1",
      }),
    ).rejects.toMatchObject({
      name: "PaymentPortError",
      port: "store",
      reason: "conflict",
    });
    expect(harness.stores.snapshot()).toEqual(before);
  });
});
