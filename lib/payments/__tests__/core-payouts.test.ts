import { describe, expect, it, vi } from "vitest";

import { REWARD_COOLDOWN_DAYS } from "@/config/rules";
import { buildEventId } from "@/lib/payments/rules";
import {
  DEFAULT_TREE_REWARD_POT_NAME,
  createInMemoryPaymentStores,
  createTestPaymentHarness,
  type InMemoryPaymentStoreSeed,
} from "@/lib/payments/testing";
import {
  CALLER,
  NOW,
  daysAgo,
  makeBounty,
  makeClaim,
  makeTranche,
  makeUser,
} from "./fixtures";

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

describe("in-memory payout port timestamps and guards", () => {
  it("stamps updatedAt on quick and tranche claims", async () => {
    const claimedAt = new Date(NOW.getTime() + 1000);
    const stores = createInMemoryPaymentStores(
      {
        users: [makeUser()],
        bounties: [
          makeBounty({
            id: "bounty-1",
            totalBounty: 100,
            paymentId: "pay-1",
            endDate: daysAgo(1),
          }),
        ],
        claims: [makeClaim({ id: "reward-1", localBountyId: "bounty-1" })],
        trancheRewards: [
          makeTranche({ id: "tranche-1", localBountyId: "bounty-1" }),
        ],
      },
      { now: () => NOW },
    );

    await stores.ports.claims.claim("reward-1", CALLER.id, NOW, () => ({
      action: "claim",
      amount: 5,
      uid: CALLER.uid,
    }));
    await stores.ports.claims.claimTranche(
      "tranche-1",
      CALLER.id,
      claimedAt,
      () => ({ action: "claim", amount: 5, uid: CALLER.uid }),
    );

    expect(stores.claims.get("reward-1")?.updatedAt).toEqual(NOW);
    expect(stores.trancheRewards.get("tranche-1")?.updatedAt).toEqual(
      claimedAt,
    );
  });

  it("rejects in-memory quick-claim rollback when claimedAmount is null", async () => {
    const stores = createInMemoryPaymentStores(
      {
        bounties: [
          makeBounty({
            id: "bounty-1",
            totalBounty: 100,
            bountyClaimed: 10,
            paymentId: "pay-1",
          }),
        ],
        claims: [
          makeClaim({
            id: "reward-1",
            localBountyId: "bounty-1",
            isClaimed: true,
            claimedAmount: null,
          }),
        ],
      },
      { now: () => NOW },
    );

    await expect(
      stores.ports.claims.rollbackQuickClaim({
        rewardId: "reward-1",
        callerId: CALLER.id,
        amount: 0,
      }),
    ).resolves.toEqual({ rolledBack: false });
    expect(stores.claims.get("reward-1")?.isClaimed).toBe(true);
  });
});

describe("PaymentSettlement.initiateExchange (sunset)", () => {
  const SUNSET_MESSAGE =
    "Legacy Points Exchange has ended. Visit /app/rewards to claim 28-day Reward Epoch payouts.";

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
      ],
      pots: [{ name: DEFAULT_TREE_REWARD_POT_NAME, balance: 100 }],
    };
  }

  it("returns the 410 sunset notice without touching the reserve port, creating exchanges, events, or revalidating", async () => {
    const harness = createTestPaymentHarness({ seed: exchangeSeed() });
    const reserveSpy = vi.spyOn(harness.stores.ports.exchanges, "reserve");

    const result = await harness.settlement.initiateExchange(CALLER);

    expect(result).toEqual({
      ok: false,
      failure: "exchange_sunset",
      status: 410,
      message: SUNSET_MESSAGE,
    });
    expect(reserveSpy).not.toHaveBeenCalled();
    expect(harness.stores.exchanges.size).toBe(0);
    expect(harness.events.sent).toHaveLength(0);
    expect(harness.revalidatedCount).toBe(0);
  });
});
