import { addDays, subDays } from "date-fns";
import { describe, expect, it } from "vitest";

import {
  MIN_EXCHANGE_POINTS,
  REWARD_COOLDOWN_DAYS,
  STARTER_POINTS,
} from "@/config/rules";
import {
  AMOUNT_TOLERANCE,
  decideBountyClaim,
  decideExchangeReserve,
  decideExchangeSettle,
  floorToStroops,
} from "@/lib/payments/rules";
import type {
  BountyClaimSnapshot,
  ExchangeReserveSnapshot,
  ExchangeSettleSnapshot,
} from "@/lib/payments/types";
import { CALLER, NOW } from "./fixtures";

function makeBountyClaimSnapshot(): BountyClaimSnapshot {
  return {
    reward: {
      id: "reward-1",
      userId: CALLER.id,
      uid: CALLER.uid,
      isClaimed: false,
      treesPlanted: 1,
      treesVerified: 1,
      bounty: {
        id: "bounty-1",
        totalBounty: 100,
        bountyClaimed: 0,
        paymentId: "pay-1",
        endDate: new Date(NOW.getTime() - 1_000),
        unclaimed: [{ treesPlanted: 1, treesVerified: 2 }],
      },
    },
  };
}

function makeExchangeReserveSnapshot(): ExchangeReserveSnapshot {
  const lastExchangeAt = subDays(NOW, REWARD_COOLDOWN_DAYS);
  return {
    user: {
      points: 210,
      createdAt: subDays(NOW, 100),
      lastExchangeAt,
      eligibleAuthTrees: 1,
    },
    pendingExchangeCount: 0,
    potBalance: 100,
    totalUserPoints: 1_000,
  };
}

function makeExchangeSettleSnapshot(): ExchangeSettleSnapshot {
  return {
    exchange: {
      id: "exchange-1",
      status: "INITIATED",
      amount: 20,
      pointsTraded: 100,
      userId: CALLER.id,
      userPoints: 200,
      potBalance: 100,
      uid: CALLER.uid,
      username: "alice",
    },
  };
}

describe("decideBountyClaim", () => {
  it("accepts a valid bounty claim and computes the weighted share", () => {
    expect(
      decideBountyClaim(makeBountyClaimSnapshot(), CALLER.id, NOW),
    ).toEqual({
      action: "claim",
      amount: 80,
      uid: CALLER.uid,
    });
  });

  it("rejects a missing reward", () => {
    const result = decideBountyClaim({ reward: null }, CALLER.id, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "not_found",
      status: 404,
    });
  });

  it("rejects a claim by another user", () => {
    const result = decideBountyClaim(makeBountyClaimSnapshot(), "other-user", NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "forbidden",
      status: 403,
    });
  });

  it("rejects an already claimed reward", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      (snapshot.reward as { isClaimed: boolean }).isClaimed = true;
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "not_claimable",
      status: 409,
    });
  });

  it("rejects an unfunded bounty", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      (snapshot.reward.bounty as { paymentId: string | null }).paymentId = null;
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toMatchObject({ action: "reject", code: "no_reward", status: 409 });
  });

  it("rejects an active bounty whose end date is in the future", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      (snapshot.reward.bounty as { endDate: Date }).endDate = new Date(
        NOW.getTime() + 1_000,
      );
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "not_claimable",
      status: 409,
    });
  });

  it("rejects a zero share", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      (snapshot.reward as { treesPlanted: number }).treesPlanted = 0;
      (snapshot.reward as { treesVerified: number }).treesVerified = 0;
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toMatchObject({ action: "reject", code: "no_reward", status: 409 });
  });

  it("floors the payout to stroops", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      const reward = snapshot.reward as unknown as {
        treesPlanted: number;
        treesVerified: number;
        bounty: {
          totalBounty: number;
          bountyClaimed: number;
          unclaimed: { treesPlanted: number; treesVerified: number }[];
        };
      };
      reward.treesPlanted = 1;
      reward.treesVerified = 0;
      reward.bounty.totalBounty = 10;
      reward.bounty.bountyClaimed = 0;
      reward.bounty.unclaimed = [{ treesPlanted: 3, treesVerified: 0 }];
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result).toEqual({
      action: "claim",
      amount: 3.3333333,
      uid: CALLER.uid,
    });
  });

  it("clamps epsilon overshoot so bountyClaimed + amount <= totalBounty", () => {
    const snapshot = makeBountyClaimSnapshot();
    if (snapshot.reward) {
      const reward = snapshot.reward as unknown as {
        treesPlanted: number;
        treesVerified: number;
        bounty: {
          totalBounty: number;
          bountyClaimed: number;
          unclaimed: { treesPlanted: number; treesVerified: number }[];
        };
      };
      reward.treesPlanted = 1;
      reward.treesVerified = 0;
      reward.bounty.totalBounty = 0.3;
      reward.bounty.bountyClaimed = 0.1;
      reward.bounty.unclaimed = [{ treesPlanted: 1, treesVerified: 0 }];
    }
    const result = decideBountyClaim(snapshot, CALLER.id, NOW);
    expect(result.action).toBe("claim");
    if (result.action === "claim") {
      expect(result.amount).toBe(0.2);
      expect(0.1 + result.amount).toBeLessThanOrEqual(0.3 + AMOUNT_TOLERANCE);
      expect(result.amount).toBe(
        Math.min(result.amount, floorToStroops(0.3 - 0.1)),
      );
    }
  });
});

describe("decideExchangeReserve", () => {
  it("reserves a valid exchange with the floored amount", () => {
    const snapshot = makeExchangeReserveSnapshot();
    const lastExchange = snapshot.user!.lastExchangeAt;
    const result = decideExchangeReserve(snapshot, NOW);

    expect(result).toEqual({
      action: "reserve",
      amount: floorToStroops(
        (snapshot.user!.points - STARTER_POINTS) *
          (snapshot.potBalance / snapshot.totalUserPoints),
      ),
      pointsTraded: snapshot.user!.points - STARTER_POINTS,
      lastExchange,
      type: "PLANTER_VERIFIER",
    });
    if (result.action === "reserve") {
      expect(result.amount).toBe(20);
    }
  });

  it("uses createdAt as the last exchange when no exchange exists", () => {
    const snapshot = makeExchangeReserveSnapshot();
    const createdAt = subDays(NOW, 100);
    const user = snapshot.user as unknown as {
      createdAt: Date;
      lastExchangeAt: Date | null;
    };
    user.createdAt = createdAt;
    user.lastExchangeAt = null;

    const result = decideExchangeReserve(snapshot, NOW);
    expect(result.action).toBe("reserve");
    if (result.action === "reserve") {
      expect(result.lastExchange).toEqual(
        subDays(addDays(createdAt, REWARD_COOLDOWN_DAYS), REWARD_COOLDOWN_DAYS),
      );
    }
  });

  it("rejects a missing user", () => {
    const result = decideExchangeReserve(
      { ...makeExchangeReserveSnapshot(), user: null },
      NOW,
    );
    expect(result).toMatchObject({
      action: "reject",
      code: "not_found",
      status: 404,
    });
  });

  it("rejects insufficient points", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { points: number }).points = MIN_EXCHANGE_POINTS - 1;
    const result = decideExchangeReserve(snapshot, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "insufficient_points",
      status: 400,
    });
  });

  it("rejects a pending exchange", () => {
    const result = decideExchangeReserve(
      { ...makeExchangeReserveSnapshot(), pendingExchangeCount: 1 },
      NOW,
    );
    expect(result).toMatchObject({
      action: "reject",
      code: "pending_exchange",
      status: 409,
    });
  });

  it("rejects while in the reward cooldown", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { lastExchangeAt: Date | null }).lastExchangeAt = subDays(
      NOW,
      REWARD_COOLDOWN_DAYS - 1,
    );
    const result = decideExchangeReserve(snapshot, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "cooldown",
      status: 409,
    });
  });

  it("allows a request exactly at the end of the cooldown", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { lastExchangeAt: Date | null }).lastExchangeAt = subDays(
      NOW,
      REWARD_COOLDOWN_DAYS,
    );
    expect(decideExchangeReserve(snapshot, NOW).action).toBe("reserve");
  });

  it("rejects when there are no eligible authentic trees", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { eligibleAuthTrees: number }).eligibleAuthTrees = 0;
    const result = decideExchangeReserve(snapshot, NOW);
    expect(result).toMatchObject({
      action: "reject",
      code: "no_eligible_trees",
      status: 400,
    });
  });

  it("rejects when the pot is empty or below 1 Pi", () => {
    for (const potBalance of [0, 0.5]) {
      const result = decideExchangeReserve(
        { ...makeExchangeReserveSnapshot(), potBalance },
        NOW,
      );
      expect(result).toMatchObject({
        action: "reject",
        code: "invalid_amount",
        status: 400,
      });
    }
  });

  it("rejects when total user points are zero or missing", () => {
    for (const totalUserPoints of [0, Number.NaN]) {
      const result = decideExchangeReserve(
        { ...makeExchangeReserveSnapshot(), totalUserPoints },
        NOW,
      );
      expect(result).toMatchObject({
        action: "reject",
        code: "invalid_amount",
        status: 400,
      });
    }
  });

  it("rejects when the floored amount rounds down to zero", () => {
    const snapshot = makeExchangeReserveSnapshot();
    (snapshot.user as { points: number }).points = MIN_EXCHANGE_POINTS;
    const result = decideExchangeReserve(
      {
        ...snapshot,
        potBalance: 1,
        totalUserPoints: 1e12,
      },
      NOW,
    );
    expect(result).toMatchObject({
      action: "reject",
      code: "invalid_amount",
      status: 400,
    });
  });
});

describe("decideExchangeSettle", () => {
  it("debits only pointsTraded and preserves mid-flight points", () => {
    const result = decideExchangeSettle(makeExchangeSettleSnapshot());
    expect(result).toEqual({
      action: "debit",
      id: "exchange-1",
      amount: 20,
      pointsTraded: 100,
      userId: CALLER.id,
      uid: CALLER.uid,
      username: "alice",
    });
  });

  it("denies when the user lacks pointsTraded + starter points", () => {
    const snapshot = makeExchangeSettleSnapshot();
    (snapshot.exchange as { userPoints: number }).userPoints =
      snapshot.exchange!.pointsTraded + STARTER_POINTS - 1;
    expect(decideExchangeSettle(snapshot)).toEqual({
      action: "deny",
      id: "exchange-1",
      reason: "insufficient_points",
    });
  });

  it("allows when user points exactly equal pointsTraded + starter points", () => {
    const snapshot = makeExchangeSettleSnapshot();
    (snapshot.exchange as { userPoints: number }).userPoints =
      snapshot.exchange!.pointsTraded + STARTER_POINTS;
    expect(decideExchangeSettle(snapshot).action).toBe("debit");
  });

  it("denies when the pot balance is below the payout amount", () => {
    const snapshot = makeExchangeSettleSnapshot();
    (snapshot.exchange as { potBalance: number }).potBalance =
      snapshot.exchange!.amount - 0.01;
    expect(decideExchangeSettle(snapshot)).toEqual({
      action: "deny",
      id: "exchange-1",
      reason: "insufficient_pot",
    });
  });

  it.each(["VERIFIED", "PAYMENT_CREATED", "DENIED"] as const)(
    "ignores exchanges with status %s",
    (status) => {
      const snapshot = makeExchangeSettleSnapshot();
      (snapshot.exchange as { status: typeof status }).status = status;
      expect(decideExchangeSettle(snapshot)).toEqual({ action: "ignore" });
    },
  );

  it("ignores a missing exchange", () => {
    expect(decideExchangeSettle({ exchange: null })).toEqual({
      action: "ignore",
    });
  });

  it.each([
    ["amount 0", { amount: 0 }],
    ["negative amount", { amount: -20 }],
    ["NaN amount", { amount: Number.NaN }],
    ["infinite amount", { amount: Number.POSITIVE_INFINITY }],
    ["pointsTraded 0", { pointsTraded: 0 }],
    ["negative pointsTraded", { pointsTraded: -100 }],
    ["NaN pointsTraded", { pointsTraded: Number.NaN }],
  ])("ignores an exchange with %s", (_label, overrides) => {
    const snapshot = makeExchangeSettleSnapshot();
    Object.assign(snapshot.exchange as object, overrides);
    expect(decideExchangeSettle(snapshot)).toEqual({ action: "ignore" });
  });
});
