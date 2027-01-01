import { addDays } from "date-fns";
import { describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { epochEconomyConfig, epochShareWeights } from "@/config/rules";
import { createPrismaEpochStore } from "@/lib/epochs/adapters";
import { buildActiveEpochSummary, planDueEpochClose } from "@/lib/epochs/core";
import { buildEpochEventId, planEpochPoolSettlement } from "@/lib/epochs/rules";
import {
  createEpochTestHarness,
  createSimulatedEpochStepPort,
  type InMemoryEpochStoreSeed,
} from "@/lib/epochs/testing";
import { MAX_CLOSE_PER_RUN } from "@/lib/epochs/workers";

const NOW = new Date("2027-01-29T00:00:00.000Z");
const SUMMARY_NOW = new Date("2027-01-15T00:00:00.000Z");
const EPOCH_START = new Date("2027-01-01T00:00:00.000Z");
const EPOCH_END = new Date("2027-01-29T00:00:00.000Z");

function mockAsync<T>(fallback: T) {
  return vi.fn(async (...args: unknown[]): Promise<T> => {
    void args;
    return fallback;
  });
}

function createEpochFakePrisma() {
  const delegates = {
    rewardEpoch: {
      findFirst: mockAsync<unknown>(null),
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
      create: mockAsync<unknown>({ id: "next-epoch" }),
    },
    epochShare: {
      findMany: mockAsync<unknown[]>([]),
      groupBy: mockAsync<unknown[]>([]),
      createMany: mockAsync<{ count: number }>({ count: 0 }),
    },
    epochPayoutClaim: {
      findMany: mockAsync<unknown[]>([]),
      createMany: mockAsync<{ count: number }>({ count: 0 }),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    pot: {
      findMany: mockAsync<unknown[]>([]),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
  };
  const transactionCalls: unknown[] = [];
  const $transaction = vi.fn(
    async (fn: unknown, options?: unknown): Promise<unknown> => {
      transactionCalls.push(options);
      if (typeof fn !== "function") {
        throw new Error("Expected an interactive transaction");
      }
      return (fn as (tx: typeof delegates) => Promise<unknown>)(delegates);
    },
  );
  return { ...delegates, $transaction, transactionCalls };
}

describe("Prisma epoch adapter uses groupBy aggregation", () => {
  it("getActiveEpochSnapshot aggregates shares with groupBy, loads rolloverShares, and caps userClaims at 50", async () => {
    const prisma = createEpochFakePrisma();
    const epoch = {
      id: "epoch-1",
      epochNumber: 1,
      startsAt: EPOCH_START,
      endsAt: EPOCH_END,
      workBudgetPi: 25,
      policingBudgetPi: 12.5,
      referralBudgetPi: 5,
    };
    prisma.rewardEpoch.findFirst.mockResolvedValueOnce(epoch);
    prisma.epochShare.groupBy
      .mockResolvedValueOnce([
        { userId: "user-a", pool: "WORK", _sum: { shares: 100 } },
        { userId: "user-b", pool: "WORK", _sum: { shares: 40 } },
        { userId: "user-c", pool: "POLICING", _sum: { shares: null } },
      ])
      .mockResolvedValueOnce([
        { pool: "WORK", _sum: { shares: 30 } },
        { pool: "REFERRAL", _sum: { shares: 5 } },
      ]);
    prisma.epochPayoutClaim.findMany.mockResolvedValueOnce([]);

    const store = createPrismaEpochStore(
      prisma as unknown as PrismaClient,
    );
    const snapshot = await store.getActiveEpochSnapshot("user-a");

    expect(prisma.epochShare.findMany).not.toHaveBeenCalled();
    expect(prisma.epochShare.groupBy).toHaveBeenCalledTimes(2);
    expect(prisma.epochShare.groupBy).toHaveBeenNthCalledWith(1, {
      by: ["userId", "pool"],
      where: { epochId: "epoch-1", status: "ACTIVE" },
      _sum: { shares: true },
    });
    expect(prisma.epochShare.groupBy).toHaveBeenNthCalledWith(2, {
      by: ["pool"],
      where: {
        epochId: "epoch-1",
        userId: "user-a",
        status: "ACTIVE",
        sourceType: "ROLLOVER",
      },
      _sum: { shares: true },
    });
    expect(snapshot.shares).toEqual([
      { userId: "user-a", pool: "WORK", shares: 100 },
      { userId: "user-b", pool: "WORK", shares: 40 },
      { userId: "user-c", pool: "POLICING", shares: 0 },
    ]);
    expect(snapshot.rolloverShares).toEqual({
      WORK: 30,
      POLICING: 0,
      REFERRAL: 5,
    });
    expect(prisma.epochPayoutClaim.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-a" },
        take: 50,
      }),
    );
  });

  it("settleDueEpoch aggregates active shares with groupBy instead of findMany", async () => {
    const prisma = createEpochFakePrisma();
    const epoch = {
      id: "epoch-1",
      epochNumber: 1,
      status: "OPEN",
      startsAt: EPOCH_START,
      endsAt: new Date(NOW.getTime() - 1),
      workBudgetPi: 25,
      policingBudgetPi: 12.5,
      referralBudgetPi: 5,
    };
    prisma.rewardEpoch.findUnique
      .mockResolvedValueOnce(epoch)
      .mockResolvedValueOnce(null);
    prisma.rewardEpoch.create.mockResolvedValueOnce({ id: "epoch-2" });
    prisma.epochShare.groupBy.mockResolvedValueOnce([
      { userId: "user-a", pool: "WORK", _sum: { shares: 100 } },
    ]);
    prisma.pot.findMany.mockResolvedValueOnce([
      { name: "Planter / Verifier Rewards Pot", balance: 100 },
      { name: "Policing Rewards Pot", balance: 50 },
      { name: "Referral Rewards Pot", balance: 20 },
    ]);

    const store = createPrismaEpochStore(
      prisma as unknown as PrismaClient,
    );
    const result = await store.settleDueEpoch(1, NOW);

    expect(result).toMatchObject({
      outcome: "settled",
      epochNumber: 1,
      claimsCreated: 1,
    });
    expect(prisma.epochShare.findMany).not.toHaveBeenCalled();
    expect(prisma.epochShare.groupBy).toHaveBeenCalledWith({
      by: ["userId", "pool"],
      where: { epochId: "epoch-1", status: "ACTIVE" },
      _sum: { shares: true },
    });
  });

  it("settleDueEpoch loads all snapshot columns and persists a fresh live snapshot on the next epoch", async () => {
    const prisma = createEpochFakePrisma();
    const epoch = {
      id: "epoch-1",
      epochNumber: 1,
      status: "OPEN",
      startsAt: EPOCH_START,
      endsAt: new Date(NOW.getTime() - 1),
      workBudgetPi: 100,
      policingBudgetPi: 0,
      referralBudgetPi: 0,
      workCapPerSharePi: 0.002,
      policingCapPerSharePi: 0.01,
      referralCapPerSharePi: 0.005,
      minPotPi: 1,
      potReleaseFraction: 0.5,
      concentrationCap: 0.5,
      concentrationMinEarners: 2,
      minClaimPi: 0.05,
      claimExpiryDays: 30,
      epochDurationDays: 14,
      workWeightsJson: { planting: 20 },
    };
    prisma.rewardEpoch.findUnique
      .mockResolvedValueOnce(epoch)
      .mockResolvedValueOnce(null);
    prisma.rewardEpoch.create.mockResolvedValueOnce({ id: "epoch-2" });
    prisma.epochShare.groupBy.mockResolvedValueOnce([
      { userId: "solid", pool: "WORK", _sum: { shares: 100 } },
      { userId: "dusty", pool: "WORK", _sum: { shares: 20 } },
    ]);
    prisma.pot.findMany.mockResolvedValueOnce([
      { name: "Planter / Verifier Rewards Pot", balance: 100 },
      { name: "Policing Rewards Pot", balance: 0 },
      { name: "Referral Rewards Pot", balance: 0 },
    ]);

    const store = createPrismaEpochStore(
      prisma as unknown as PrismaClient,
    );
    const result = await store.settleDueEpoch(1, NOW);

    expect(result).toMatchObject({
      outcome: "settled",
      epochNumber: 1,
      claimsCreated: 1,
      rolloversCreated: 1,
      totalAllocatedPi: { WORK: 0.2, POLICING: 0, REFERRAL: 0 },
    });
    const findArgs = prisma.rewardEpoch.findUnique.mock.calls[0]?.[0] as {
      select?: Record<string, boolean>;
    };
    expect(findArgs.select).toMatchObject({
      workCapPerSharePi: true,
      policingCapPerSharePi: true,
      referralCapPerSharePi: true,
      minPotPi: true,
      potReleaseFraction: true,
      concentrationCap: true,
      concentrationMinEarners: true,
      minClaimPi: true,
      claimExpiryDays: true,
      epochDurationDays: true,
      workWeightsJson: true,
    });

    const claimArgs = prisma.epochPayoutClaim.createMany.mock.calls[0]?.[0] as {
      data?: Array<Record<string, unknown>>;
    };
    expect(claimArgs.data).toEqual([
      expect.objectContaining({
        userId: "solid",
        pool: "WORK",
        shares: 100,
        amountPi: 0.2,
        expiresAt: addDays(NOW, 30),
      }),
    ]);

    const createArgs = prisma.rewardEpoch.create.mock.calls[0]?.[0] as {
      data?: Record<string, unknown>;
    };
    expect(createArgs.data).toMatchObject({
      epochNumber: 2,
      startsAt: NOW,
      endsAt: addDays(NOW, epochEconomyConfig.epochDurationDays),
      workBudgetPi: 24.95,
      policingBudgetPi: 0,
      referralBudgetPi: 0,
      workCapPerSharePi: epochEconomyConfig.maxPiPerShare.WORK,
      policingCapPerSharePi: epochEconomyConfig.maxPiPerShare.POLICING,
      referralCapPerSharePi: epochEconomyConfig.maxPiPerShare.REFERRAL,
      minPotPi: epochEconomyConfig.minActivePotPi,
      potReleaseFraction: epochEconomyConfig.potReleaseFraction,
      concentrationCap: epochEconomyConfig.workConcentrationCap,
      concentrationMinEarners:
        epochEconomyConfig.workConcentrationMinEarners,
      minClaimPi: epochEconomyConfig.minClaimPi,
      claimExpiryDays: epochEconomyConfig.claimExpiryDays,
      epochDurationDays: epochEconomyConfig.epochDurationDays,
      workWeightsJson: { ...epochShareWeights },
    });
  });
});

describe("buildActiveEpochSummary — effectiveRatePi, rolloverShares, willRollOver", () => {
  function rolloverSeed(): InMemoryEpochStoreSeed {
    return {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "OPEN",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 0.1,
          policingBudgetPi: 10,
          referralBudgetPi: 5,
        },
      ],
      shares: [
        {
          epochId: "epoch-1",
          userId: "user-a",
          pool: "WORK",
          shares: 1,
          sourceType: "MILESTONE_PLANTING",
          sourceId: "work-a",
        },
        {
          epochId: "epoch-1",
          userId: "user-a",
          pool: "WORK",
          shares: 2,
          sourceType: "ROLLOVER",
          sourceId: "rollover-a",
        },
        {
          epochId: "epoch-1",
          userId: "user-b",
          pool: "WORK",
          shares: 1000,
          sourceType: "MILESTONE_PLANTING",
          sourceId: "work-b",
        },
        {
          epochId: "epoch-1",
          userId: "user-a",
          pool: "POLICING",
          shares: 10,
          sourceId: "policing-a",
        },
        {
          epochId: "epoch-1",
          userId: "user-b",
          pool: "POLICING",
          shares: 10,
          sourceId: "policing-b",
        },
        {
          epochId: "epoch-1",
          userId: "user-b",
          pool: "REFERRAL",
          shares: 10,
          sourceId: "referral-b",
        },
      ],
    };
  }

  it("reports effectiveRatePi for all pools even without userId and mirrors rollover state", async () => {
    const harness = createEpochTestHarness({
      seed: rolloverSeed(),
      now: SUMMARY_NOW,
    });

    const expectedWork = planEpochPoolSettlement({
      pool: "WORK",
      budgetPi: 0.1,
      userShares: [
        { userId: "user-a", shares: 3 },
        { userId: "user-b", shares: 1000 },
      ],
      expiresAt: EPOCH_END,
    });
    const expectedRates = {
      WORK: expectedWork.effectiveRate,
      POLICING: 0.02,
      REFERRAL: 0.01,
    };

    const publicSummary = await harness.service.getActiveEpochSummary();
    expect(publicSummary).not.toBeNull();
    expect(publicSummary?.effectiveRatePi).toEqual(expectedRates);
    expect(publicSummary?.user).toBeNull();

    const userSummary = await harness.service.getActiveEpochSummary("user-a");
    expect(userSummary).not.toBeNull();
    expect(userSummary?.effectiveRatePi).toEqual(expectedRates);
    expect(userSummary?.user?.shares).toEqual({
      WORK: 3,
      POLICING: 10,
      REFERRAL: 0,
    });
    expect(userSummary?.user?.rolloverShares).toEqual({
      WORK: 2,
      POLICING: 0,
      REFERRAL: 0,
    });
    expect(userSummary?.user?.willRollOver).toEqual({
      WORK: true,
      POLICING: false,
      REFERRAL: false,
    });
  });

  it("defaults missing snapshot rolloverShares to zero for older callers", () => {
    const summary = buildActiveEpochSummary(
      {
        epoch: {
          id: "epoch-1",
          epochNumber: 1,
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 10,
          policingBudgetPi: 0,
          referralBudgetPi: 0,
        },
        shares: [{ userId: "user-a", pool: "WORK", shares: 10 }],
        userClaims: [],
      },
      "user-a",
      SUMMARY_NOW,
    );

    expect(summary?.user?.rolloverShares).toEqual({
      WORK: 0,
      POLICING: 0,
      REFERRAL: 0,
    });
    expect(summary?.effectiveRatePi.WORK).toBe(0.005);
    expect(summary?.user?.willRollOver).toEqual({
      WORK: false,
      POLICING: false,
      REFERRAL: false,
    });
  });

  it("uses the open epoch's frozen snapshot for effectiveRatePi and estimated payouts", () => {
    const summary = buildActiveEpochSummary(
      {
        epoch: {
          id: "epoch-1",
          epochNumber: 1,
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 10,
          policingBudgetPi: 0,
          referralBudgetPi: 0,
          workCapPerSharePi: 0.001,
          minClaimPi: 0.05,
        },
        shares: [{ userId: "user-a", pool: "WORK", shares: 1000 }],
        userClaims: [],
      },
      "user-a",
      SUMMARY_NOW,
    );

    expect(summary?.effectiveRatePi.WORK).toBe(0.001);
    expect(summary?.user?.estimatedPayoutPi.WORK).toBe(1);
  });
});

describe("planDueEpochClose — late-close anchor", () => {
  it("anchors the next epoch at now with a full 28-day duration when closed late", () => {
    const lateNow = addDays(EPOCH_END, 10);

    const plan = planDueEpochClose({
      epoch: {
        id: "epoch-1",
        epochNumber: 1,
        status: "OPEN",
        startsAt: EPOCH_START,
        endsAt: EPOCH_END,
        workBudgetPi: 0,
        policingBudgetPi: 0,
        referralBudgetPi: 0,
      },
      shares: [],
      potBalances: { WORK: 0, POLICING: 0, REFERRAL: 0 },
      now: lateNow,
    });

    expect(plan.nextEpoch.startsAt.getTime()).toBe(lateNow.getTime());
    expect(plan.nextEpoch.endsAt.getTime()).toBe(
      addDays(lateNow, epochEconomyConfig.epochDurationDays).getTime(),
    );
    expect(
      plan.nextEpoch.endsAt.getTime() - plan.nextEpoch.startsAt.getTime(),
    ).toBe(28 * 24 * 60 * 60 * 1000);
  });
});

describe("closeDueEpoch — multi-epoch backlog drain", () => {
  function dueEpochSeed(count: number): InMemoryEpochStoreSeed {
    const dayMs = 24 * 60 * 60 * 1000;
    return {
      epochs: Array.from({ length: count }, (_, index) => {
        const epochNumber = index + 1;
        const end = new Date(
          NOW.getTime() - (count - epochNumber + 1) * dayMs,
        );
        return {
          id: `epoch-${epochNumber}`,
          epochNumber,
          status: "OPEN" as const,
          startsAt: new Date(end.getTime() - 28 * dayMs),
          endsAt: end,
          workBudgetPi: 0,
          policingBudgetPi: 0,
          referralBudgetPi: 0,
        };
      }),
      pots: { WORK: 0, POLICING: 0, REFERRAL: 0 },
    };
  }

  it("drains a 3-epoch backlog sequentially in one run", async () => {
    const harness = createEpochTestHarness({
      seed: dueEpochSeed(3),
      now: NOW,
    });
    const steps = createSimulatedEpochStepPort();

    const result = await harness.workers.closeDueEpoch(steps);

    expect(result).toMatchObject({
      outcome: "settled",
      epochNumber: 3,
    });
    for (const epochNumber of [1, 2, 3]) {
      expect(harness.store.getEpochByNumber(epochNumber)?.status).toBe(
        "SETTLED",
      );
    }
    expect(harness.store.getEpochByNumber(4)?.status).toBe("OPEN");
    expect(steps.emitted.map((event) => event.id)).toEqual([
      buildEpochEventId.tgEpochSettled(1),
      buildEpochEventId.tgEpochSettled(2),
      buildEpochEventId.tgEpochSettled(3),
    ]);
    expect(steps.runCounts["find-due-epoch"]).toBe(1);
    expect(steps.runCounts["find-due-epoch-1"]).toBe(1);
    expect(steps.runCounts["find-due-epoch-2"]).toBe(1);
    expect(steps.runCounts["find-due-epoch-3"]).toBe(1);
    expect(steps.runCounts["find-due-epoch-4"]).toBeUndefined();
  });

  it("caps a close run at MAX_CLOSE_PER_RUN (5) epochs", async () => {
    expect(MAX_CLOSE_PER_RUN).toBe(5);
    const harness = createEpochTestHarness({
      seed: dueEpochSeed(7),
      now: NOW,
    });
    const steps = createSimulatedEpochStepPort();

    const result = await harness.workers.closeDueEpoch(steps);

    expect(result).toMatchObject({
      outcome: "settled",
      epochNumber: 5,
    });
    for (const epochNumber of [1, 2, 3, 4, 5]) {
      expect(harness.store.getEpochByNumber(epochNumber)?.status).toBe(
        "SETTLED",
      );
    }
    expect(harness.store.getEpochByNumber(6)?.status).toBe("OPEN");
    expect(harness.store.getEpochByNumber(7)?.status).toBe("OPEN");
    expect(steps.emitted).toHaveLength(5);
    expect(steps.runCounts["find-due-epoch-4"]).toBe(1);
    expect(steps.runCounts["find-due-epoch-5"]).toBeUndefined();
  });
});
