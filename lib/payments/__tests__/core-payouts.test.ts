import { describe, expect, it } from "vitest";

import {
  REWARD_COOLDOWN_DAYS,
  STARTER_POINTS,
} from "@/config/rules";
import { buildEventId } from "@/lib/payments/rules";
import {
  DEFAULT_TREE_REWARD_POT_NAME,
  createTestPaymentHarness,
  type InMemoryPaymentStoreSeed,
} from "@/lib/payments/testing";
import {
  CALLER,
  NOW,
  daysAgo,
  makeBounty,
  makeClaim,
  makeExchange,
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
