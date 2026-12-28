import { describe, expect, it, vi } from "vitest";

import { buildEventId } from "@/lib/payments/rules";
import {
  createTestPaymentHarness,
  type InMemoryPaymentStoreSeed,
} from "@/lib/payments/testing";
import {
  CALLER,
  NOW,
  daysAgo,
  makeBounty,
  makeClaim,
  makeStoredPayment,
  makeUser,
} from "./fixtures";

function claimSeed(): InMemoryPaymentStoreSeed {
  return {
    users: [makeUser({ id: CALLER.id, uid: CALLER.uid })],
    bounties: [
      makeBounty({
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 10,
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

describe("PaymentSettlement.claimReward emit failure rollback", () => {
  it("rolls back isClaimed, claimedAmount, and bountyClaimed when the event emit throws", async () => {
    const onEventError = vi.fn();
    const harness = createTestPaymentHarness({
      seed: claimSeed(),
      now: NOW,
      onEventError,
    });
    const sendError = new Error("inngest unavailable");
    harness.events.failNext(sendError);

    const result = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(result).toEqual({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      message:
        "Failed to emit bounty payout event; claim was restored and can be retried",
      retryable: true,
      committed: false,
    });
    expect(harness.stores.claims.get("reward-1")).toMatchObject({
      isClaimed: false,
      claimedAmount: null,
    });
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(10);
    expect(harness.events.attempted).toHaveLength(1);
    expect(harness.events.sent).toEqual([]);
    expect(harness.revalidatedCount).toBe(0);
    expect(onEventError).toHaveBeenCalledWith(
      sendError,
      "payments/app-to-user",
    );

    const retry = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(retry).toEqual({
      ok: true,
      rewardId: "reward-1",
      amount: 45,
    });
    expect(harness.stores.claims.get("reward-1")).toMatchObject({
      isClaimed: true,
      claimedAmount: 45,
    });
    expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(55);
    expect(harness.revalidatedCount).toBe(1);
    expect(harness.events.sent).toEqual([
      {
        id: buildEventId.appToUser("CLAIM_REWARD", "reward-1"),
        name: "payments/app-to-user",
        data: {
          amount: 45,
          memo: `Reward Payment for ${harness.config.siteName} Bounty Hunt Contest`,
          purpose: "reward-1",
          type: "CLAIM_REWARD",
          uid: CALLER.uid,
        },
      },
    ]);
  });

  it.each(["INITIALIZED", "COMPLETED"] as const)(
    "refuses rollback and reports committed=true when an active %s CLAIM_REWARD payment exists",
    async (status) => {
      const seed: InMemoryPaymentStoreSeed = {
        ...claimSeed(),
        payments: [
          makeStoredPayment({
            paymentId: "pay-existing",
            amount: 50,
            type: "CLAIM_REWARD",
            purposeId: "reward-1",
            status,
            txId: status === "COMPLETED" ? "tx-1" : null,
          }),
        ],
      };
      const harness = createTestPaymentHarness({
        seed,
        now: NOW,
        onEventError: vi.fn(),
      });
      harness.events.failNext(new Error("inngest unavailable"));

      const result = await harness.settlement.claimReward(CALLER, "reward-1");

      expect(result).toEqual({
        ok: false,
        failure: "provider_unavailable",
        status: 503,
        message: "Failed to emit bounty payout event after claim commit",
        retryable: true,
        committed: true,
      });
      expect(harness.stores.claims.get("reward-1")).toMatchObject({
        isClaimed: true,
        claimedAmount: 45,
      });
      expect(harness.stores.bounties.get("bounty-1")?.bountyClaimed).toBe(55);
      expect(harness.events.attempted).toHaveLength(1);
      expect(harness.revalidatedCount).toBe(0);

      const retry = await harness.settlement.claimReward(CALLER, "reward-1");
      expect(retry).toMatchObject({
        ok: false,
        failure: "not_claimable",
        status: 409,
      });
      expect(harness.events.attempted).toHaveLength(1);
    },
  );

  it("runs revalidateApp on a successful claimReward", async () => {
    const revalidateApp = vi.fn();
    const harness = createTestPaymentHarness({
      seed: claimSeed(),
      now: NOW,
      revalidateApp,
    });

    const result = await harness.settlement.claimReward(CALLER, "reward-1");

    expect(result).toEqual({
      ok: true,
      rewardId: "reward-1",
      amount: 45,
    });
    expect(revalidateApp).toHaveBeenCalledTimes(1);
    expect(harness.revalidatedCount).toBe(1);
    expect(harness.stores.claims.get("reward-1")?.claimedAmount).toBe(45);
  });
});
