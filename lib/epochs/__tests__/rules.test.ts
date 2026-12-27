import { describe, expect, it } from "vitest";

import { epochEconomyConfig } from "@/config/rules";
import {
  buildEpochEventId,
  computePoolBudgetPi,
  planEpochPoolSettlement,
} from "@/lib/epochs/rules";
import type {
  EpochPool,
  EpochPoolSettlementInput,
  EpochPoolSettlementPlan,
} from "@/lib/epochs/types";

const EXPIRES_AT = new Date("2027-04-01T00:00:00.000Z");

function shareRows(
  entries: readonly (readonly [string, number])[],
): { userId: string; shares: number }[] {
  return entries.map(([userId, shares]) => ({ userId, shares }));
}

function plan(
  pool: EpochPool,
  budgetPi: number,
  entries: readonly (readonly [string, number])[],
): EpochPoolSettlementPlan {
  return planEpochPoolSettlement({
    pool,
    budgetPi,
    userShares: shareRows(entries),
    expiresAt: EXPIRES_AT,
  });
}

function claimFor(
  settlement: EpochPoolSettlementPlan,
  userId: string,
): EpochPoolSettlementPlan["claims"][number] | undefined {
  return settlement.claims.find((claim) => claim.userId === userId);
}

describe("computePoolBudgetPi", () => {
  it("releases 25% of the pot balance only when the min active threshold is met", () => {
    expect(epochEconomyConfig.potReleaseFraction).toBe(0.25);
    expect(epochEconomyConfig.minActivePotPi).toBe(0.4);

    expect(computePoolBudgetPi(0.3999)).toBe(0);
    expect(computePoolBudgetPi(0.4)).toBe(0.1);
    expect(computePoolBudgetPi(100)).toBe(25);
  });

  it("returns zero for inactive, negative, or non-finite pot balances", () => {
    expect(computePoolBudgetPi(0)).toBe(0);
    expect(computePoolBudgetPi(-5)).toBe(0);
    expect(computePoolBudgetPi(Number.NaN)).toBe(0);
    expect(computePoolBudgetPi(Number.POSITIVE_INFINITY)).toBe(0);
    expect(computePoolBudgetPi(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it("floors released budgets to stroops", () => {
    expect(computePoolBudgetPi(1.0000003)).toBe(0.25);
    expect(computePoolBudgetPi(1.14)).toBe(0.285);
  });
});

describe("planEpochPoolSettlement — WORK pool", () => {
  it("caps a quiet-epoch windfall at maxPiPerShare and leaves the rest unspent", () => {
    const result = plan("WORK", 250, [["solo-planter", 30]]);

    expect(result.claims).toHaveLength(1);
    expect(result.claims[0]).toEqual({
      userId: "solo-planter",
      shares: 30,
      amountPi: 0.15,
      expiresAt: EXPIRES_AT,
    });
    expect(result.rollovers).toEqual([]);
    expect(result.totalAllocatedPi).toBe(0.15);
    expect(result.unspentBudgetPi).toBe(249.85);
    expect(result.effectiveRate).toBe(0.005);
  });

  it("pays pro-rata below the ceiling in a busy epoch", () => {
    const rows: [string, number][] = Array.from({ length: 10 }, (_, i) => [
      `user-${i + 1}`,
      1_000,
    ]);
    const result = plan("WORK", 10, rows);

    expect(result.effectiveRate).toBe(0.001);
    expect(result.claims).toHaveLength(10);
    for (const claim of result.claims) {
      expect(claim.amountPi).toBe(1);
    }
    expect(result.totalAllocatedPi).toBe(10);
    expect(result.totalAllocatedPi).toBeLessThanOrEqual(10);
    expect(result.unspentBudgetPi).toBe(0);
  });

  it("caps a whale at 10% of budget when 10 earners exist and leaves excess unspent", () => {
    const rows: [string, number][] = [
      ["whale", 5_000],
      ...Array.from({ length: 9 }, (_, i): [string, number] => [
        `user-${i + 1}`,
        500,
      ]),
    ];
    const result = plan("WORK", 100, rows);

    expect(claimFor(result, "whale")?.amountPi).toBe(10);
    for (let i = 1; i <= 9; i += 1) {
      const claim = claimFor(result, `user-${i}`);
      expect(claim?.shares).toBe(500);
      expect(claim?.amountPi).toBe(2.5);
    }
    expect(result.totalAllocatedPi).toBe(32.5);
    expect(result.unspentBudgetPi).toBe(67.5);
    expect(result.effectiveRate).toBe(0.005);
    expect(result.claims.find((claim) => claim.userId === "whale")?.amountPi).toBeLessThanOrEqual(
      100 * epochEconomyConfig.workConcentrationCap,
    );
  });

  it("redistributes whale-capped excess proportionally under a tight budget", () => {
    const rows: [string, number][] = [
      ["whale", 50_000],
      ...Array.from({ length: 9 }, (_, i): [string, number] => [
        `user-${i + 1}`,
        5_000,
      ]),
    ];
    const result = plan("WORK", 100, rows);

    expect(claimFor(result, "whale")?.amountPi).toBe(10);
    for (let i = 1; i <= 9; i += 1) {
      const claim = claimFor(result, `user-${i}`);
      expect(claim?.amountPi).toBe(10);
      expect(claim?.amountPi).toBeLessThanOrEqual(5_000 * 0.005);
    }
    expect(result.totalAllocatedPi).toBe(100);
    expect(result.unspentBudgetPi).toBe(0);
    expect(result.effectiveRate).toBe(100 / 95_000);
  });

  it("cascades redistribution across multiple whales into the small-user ceiling", () => {
    const rows: [string, number][] = [
      ["whale-a", 40_000],
      ["whale-b", 40_000],
      ...Array.from({ length: 8 }, (_, i): [string, number] => [
        `user-${i + 1}`,
        1_000,
      ]),
    ];
    const result = plan("WORK", 100, rows);

    expect(claimFor(result, "whale-a")?.amountPi).toBe(10);
    expect(claimFor(result, "whale-b")?.amountPi).toBe(10);
    for (let i = 1; i <= 8; i += 1) {
      const claim = claimFor(result, `user-${i}`);
      expect(claim?.amountPi).toBe(5);
    }
    expect(result.totalAllocatedPi).toBe(60);
    expect(result.unspentBudgetPi).toBe(40);
    expect(result.claims.every((claim) => claim.amountPi <= claim.shares * 0.005)).toBe(
      true,
    );
  });

  it("does not apply the concentration cap below 10 distinct earners", () => {
    const rows: [string, number][] = [
      ["whale", 5_000],
      ...Array.from({ length: 8 }, (_, i): [string, number] => [
        `user-${i + 1}`,
        500,
      ]),
    ];
    const result = plan("WORK", 100, rows);

    expect(result.claims).toHaveLength(9);
    expect(claimFor(result, "whale")?.amountPi).toBe(25);
    for (let i = 1; i <= 8; i += 1) {
      expect(claimFor(result, `user-${i}`)?.amountPi).toBe(2.5);
    }
    expect(result.totalAllocatedPi).toBe(45);
    expect(result.unspentBudgetPi).toBe(55);
  });
});

describe("planEpochPoolSettlement — dust rollover", () => {
  it("routes sub-minClaim payouts to rollovers with original shares and zero allocation", () => {
    // 0.98 shares * 0.005 Pi/share = 0.0049 Pi (< 0.01 Pi min claim)
    const result = plan("WORK", 1, [["dusty", 0.98]]);

    expect(result.claims).toEqual([]);
    expect(result.rollovers).toEqual([{ userId: "dusty", shares: 0.98 }]);
    expect(result.totalAllocatedPi).toBe(0);
    expect(result.unspentBudgetPi).toBe(1);
    expect(result.effectiveRate).toBe(0.005);
  });

  it("excludes dust from totals while still paying other claimable earners", () => {
    const result = plan("WORK", 1, [
      ["dusty", 0.98],
      ["solid", 2],
    ]);

    expect(result.claims).toEqual([
      {
        userId: "solid",
        shares: 2,
        amountPi: 0.01,
        expiresAt: EXPIRES_AT,
      },
    ]);
    expect(result.rollovers).toEqual([{ userId: "dusty", shares: 0.98 }]);
    expect(result.totalAllocatedPi).toBe(0.01);
    expect(result.unspentBudgetPi).toBe(0.99);
  });

  it("creates a claim at the exact 0.01 Pi boundary", () => {
    // 2 shares * 0.005 Pi/share = 0.01 Pi (=== minClaimPi)
    const result = plan("WORK", 1, [["boundary", 2]]);

    expect(result.rollovers).toEqual([]);
    expect(result.claims).toEqual([
      {
        userId: "boundary",
        shares: 2,
        amountPi: 0.01,
        expiresAt: EXPIRES_AT,
      },
    ]);
    expect(result.totalAllocatedPi).toBe(0.01);
    expect(result.unspentBudgetPi).toBe(0.99);
  });
});

describe("planEpochPoolSettlement — POLICING and REFERRAL pools", () => {
  it("caps POLICING at 0.02 Pi per share", () => {
    const result = plan("POLICING", 100, [["cop", 100]]);

    expect(claimFor(result, "cop")?.amountPi).toBe(2);
    expect(result.totalAllocatedPi).toBe(2);
    expect(result.unspentBudgetPi).toBe(98);
    expect(result.effectiveRate).toBe(0.02);
  });

  it("caps REFERRAL at 0.01 Pi per share", () => {
    const result = plan("REFERRAL", 100, [["referrer", 100]]);

    expect(claimFor(result, "referrer")?.amountPi).toBe(1);
    expect(result.totalAllocatedPi).toBe(1);
    expect(result.unspentBudgetPi).toBe(99);
    expect(result.effectiveRate).toBe(0.01);
  });

  it.each(["POLICING", "REFERRAL"] as const)(
    "does not apply WORK's 10%% concentration cap to %s with >= 10 earners",
    (pool) => {
      // 99 Pi budget / 9,900 shares = 0.01 Pi/share exactly.
      const rows: [string, number][] = [
        ["whale", 9_000],
        ...Array.from({ length: 9 }, (_, i): [string, number] => [
          `user-${i + 1}`,
          100,
        ]),
      ];
      const result = plan(pool, 99, rows);

      expect(claimFor(result, "whale")?.amountPi).toBe(90);
      expect(claimFor(result, "whale")?.amountPi).toBeGreaterThan(99 * 0.1);
      for (let i = 1; i <= 9; i += 1) {
        expect(claimFor(result, `user-${i}`)?.amountPi).toBe(1);
      }
      expect(result.totalAllocatedPi).toBe(99);
      expect(result.unspentBudgetPi).toBe(0);
    },
  );
});

describe("planEpochPoolSettlement — aggregation and empty inputs", () => {
  it("aggregates duplicate userId rows, ignores invalid shares, and sorts deterministically", () => {
    const input: EpochPoolSettlementInput = {
      pool: "WORK",
      budgetPi: 1,
      userShares: [
        { userId: "b", shares: 10 },
        { userId: "a", shares: 20 },
        { userId: "a", shares: 10 },
        { userId: "b", shares: -5 },
        { userId: "c", shares: 0 },
        { userId: "d", shares: Number.NaN },
        { userId: "e", shares: Number.POSITIVE_INFINITY },
        { userId: "f", shares: Number.NEGATIVE_INFINITY },
      ],
      expiresAt: EXPIRES_AT,
    };
    const result = planEpochPoolSettlement(input);

    expect(result.claims.map((claim) => claim.userId)).toEqual(["a", "b"]);
    expect(result.claims).toEqual([
      { userId: "a", shares: 30, amountPi: 0.15, expiresAt: EXPIRES_AT },
      { userId: "b", shares: 10, amountPi: 0.05, expiresAt: EXPIRES_AT },
    ]);
    expect(result.rollovers).toEqual([]);
    expect(result.totalAllocatedPi).toBe(0.2);
    expect(result.unspentBudgetPi).toBe(0.8);
  });

  it("returns empty plans for no earners or only invalid shares", () => {
    for (const userShares of [
      [],
      [
        { userId: "zero", shares: 0 },
        { userId: "negative", shares: -10 },
        { userId: "nan", shares: Number.NaN },
        { userId: "inf", shares: Number.POSITIVE_INFINITY },
      ],
    ]) {
      const result = planEpochPoolSettlement({
        pool: "WORK",
        budgetPi: 1.23,
        userShares,
        expiresAt: EXPIRES_AT,
      });

      expect(result).toEqual({
        claims: [],
        rollovers: [],
        totalAllocatedPi: 0,
        unspentBudgetPi: 1.23,
        effectiveRate: 0,
      });
    }
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "returns an empty plan for invalid budget %p",
    (budgetPi) => {
      const result = plan("WORK", budgetPi, [["user", 100]]);

      expect(result).toEqual({
        claims: [],
        rollovers: [],
        totalAllocatedPi: 0,
        unspentBudgetPi: 0,
        effectiveRate: 0,
      });
    },
  );

  it("normalizes budget to floored stroops", () => {
    const result = planEpochPoolSettlement({
      pool: "WORK",
      budgetPi: 1.23456789,
      userShares: [],
      expiresAt: EXPIRES_AT,
    });

    expect(result.unspentBudgetPi).toBe(1.2345678);
  });
});

describe("planEpochPoolSettlement — invariants", () => {
  it("never allocates more than the floored budget across varied pools", () => {
    const cases: EpochPoolSettlementInput[] = [
      {
        pool: "WORK",
        budgetPi: 100,
        userShares: shareRows([
          ["w", 50_000],
          ["u1", 5_000],
          ["u2", 0.4],
        ]),
        expiresAt: EXPIRES_AT,
      },
      {
        pool: "POLICING",
        budgetPi: 13.37,
        userShares: shareRows([
          ["a", 12_345],
          ["b", 7],
        ]),
        expiresAt: EXPIRES_AT,
      },
      {
        pool: "REFERRAL",
        budgetPi: 0.00000001,
        userShares: shareRows([["a", 1]]),
        expiresAt: EXPIRES_AT,
      },
    ];

    for (const input of cases) {
      const result = planEpochPoolSettlement(input);
      expect(result.totalAllocatedPi).toBeLessThanOrEqual(input.budgetPi);
      expect(result.totalAllocatedPi + result.unspentBudgetPi).toBeCloseTo(
        input.budgetPi,
        7,
      );
      expect(
        result.claims.every(
          (claim) => claim.amountPi >= epochEconomyConfig.minClaimPi,
        ),
      ).toBe(true);
    }
  });
});

describe("buildEpochEventId", () => {
  it("builds deterministic event ids", () => {
    expect(buildEpochEventId.epochSettled(3)).toBe("epochs/epoch-settled:3");
    expect(buildEpochEventId.claimPayout("claim-1")).toBe(
      "epochs/claim-payout:claim-1",
    );
    expect(buildEpochEventId.tgEpochSettled(3)).toBe(
      "notifications/telegram.post:epoch-settled:3",
    );

    expect(buildEpochEventId.epochSettled(3)).toBe(
      buildEpochEventId.epochSettled(3),
    );
    expect(buildEpochEventId.claimPayout("claim-1")).toBe(
      buildEpochEventId.claimPayout("claim-1"),
    );
    expect(buildEpochEventId.tgEpochSettled(3)).toBe(
      buildEpochEventId.tgEpochSettled(3),
    );
    expect(buildEpochEventId.epochSettled(1)).not.toBe(
      buildEpochEventId.epochSettled(2),
    );
    expect(buildEpochEventId.claimPayout("a")).not.toBe(
      buildEpochEventId.claimPayout("b"),
    );
    expect(buildEpochEventId.epochSettled(1)).not.toBe(
      buildEpochEventId.tgEpochSettled(1),
    );
  });
});
