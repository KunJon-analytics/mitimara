import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { addDays } from "date-fns";
import { describe, expect, it, vi } from "vitest";

import { epochEconomyConfig, epochShareWeights } from "@/config/rules";
import { planDueEpochClose } from "@/lib/epochs/core";
import {
  buildCurrentEpochRuleSnapshot,
  buildEpochEventId,
  planEpochPoolSettlement,
} from "@/lib/epochs/rules";
import {
  SimulatedEpochStepCrash,
  createEpochTestHarness,
  createRecordingEpochEvents,
  createSimulatedEpochStepPort,
  type InMemoryEpochStoreSeed,
} from "@/lib/epochs/testing";
import { epochStepId } from "@/lib/epochs/workers";

const NOW = new Date("2027-01-29T00:00:00.000Z");
const SUMMARY_NOW = new Date("2027-01-15T00:00:00.000Z");
const EPOCH_START = new Date("2027-01-01T00:00:00.000Z");
const EPOCH_END = new Date("2027-01-29T00:00:00.000Z");

function standardSettlementSeed(): InMemoryEpochStoreSeed {
  return {
    epochs: [
      {
        id: "epoch-1",
        epochNumber: 1,
        status: "OPEN",
        startsAt: EPOCH_START,
        endsAt: EPOCH_END,
        workBudgetPi: 25,
        policingBudgetPi: 12.5,
        referralBudgetPi: 5,
      },
    ],
    shares: [
      {
        epochId: "epoch-1",
        userId: "user-a",
        pool: "WORK",
        shares: 100,
        sourceId: "share-a-work",
      },
      {
        epochId: "epoch-1",
        userId: "user-b",
        pool: "WORK",
        shares: 40,
        sourceId: "share-b-work",
      },
      {
        epochId: "epoch-1",
        userId: "user-c",
        pool: "POLICING",
        shares: 20,
        sourceId: "share-c-policing",
      },
      {
        epochId: "epoch-1",
        userId: "user-d",
        pool: "REFERRAL",
        shares: 10,
        sourceId: "share-d-referral",
      },
    ],
    pots: { WORK: 100, POLICING: 50, REFERRAL: 20 },
  };
}

function buildSettlementHarness(
  seed: InMemoryEpochStoreSeed = standardSettlementSeed(),
  now: Date = NOW,
) {
  const harness = createEpochTestHarness({ seed, now });
  return harness;
}

describe("closeDueEpoch — no-op and full settlement", () => {
  it("is a no-op before endsAt", async () => {
    const harness = buildSettlementHarness();
    harness.setNow(new Date(EPOCH_END.getTime() - 1));
    const steps = createSimulatedEpochStepPort();

    const result = await harness.workers.closeDueEpoch(steps);

    expect(result).toEqual({ outcome: "noop" });
    expect(harness.store.getEpochByNumber(1)?.status).toBe("OPEN");
    expect(harness.store.claims.size).toBe(0);
    expect(harness.store.getPotBalance("WORK")).toBe(100);
    expect(harness.store.getPotBalance("POLICING")).toBe(50);
    expect(harness.store.getPotBalance("REFERRAL")).toBe(20);
    expect(harness.store.getEpochByNumber(2)).toBeUndefined();
    expect(steps.emitted).toEqual([]);
  });

  it("settles all three pools, deducts pots, creates claims and next epoch budgets from post-settlement pots", async () => {
    const harness = buildSettlementHarness();
    const steps = createSimulatedEpochStepPort();

    const result = await harness.workers.closeDueEpoch(steps);

    expect(result).toMatchObject({
      outcome: "settled",
      epochId: "epoch-1",
      epochNumber: 1,
      nextEpochNumber: 2,
      claimsCreated: 4,
      rolloversCreated: 0,
      totalAllocatedPi: { WORK: 0.7, POLICING: 0.4, REFERRAL: 0.1 },
      nextBudgets: {
        workBudgetPi: 24.825,
        policingBudgetPi: 12.4,
        referralBudgetPi: 4.975,
      },
    });
    if (result.outcome !== "settled") {
      throw new Error("Expected settled outcome");
    }

    expect(harness.store.getPotBalance("WORK")).toBe(99.3);
    expect(harness.store.getPotBalance("POLICING")).toBe(49.6);
    expect(harness.store.getPotBalance("REFERRAL")).toBe(19.9);

    const oldEpoch = harness.store.getEpochByNumber(1);
    expect(oldEpoch?.status).toBe("SETTLED");
    expect(oldEpoch?.settledAt?.getTime()).toBe(NOW.getTime());

    const nextEpoch = harness.store.getEpochByNumber(2);
    expect(nextEpoch).toMatchObject({
      epochNumber: 2,
      status: "OPEN",
      workBudgetPi: 24.825,
      policingBudgetPi: 12.4,
      referralBudgetPi: 4.975,
      settledAt: null,
    });
    expect(nextEpoch?.id).toBe(result.nextEpochId);
    expect(nextEpoch?.startsAt.getTime()).toBe(EPOCH_END.getTime());
    expect(nextEpoch?.endsAt.getTime()).toBe(
      addDays(EPOCH_END, epochEconomyConfig.epochDurationDays).getTime(),
    );

    const expectedExpiry = addDays(NOW, epochEconomyConfig.claimExpiryDays);
    const claims = harness.store.listClaims();
    expect(claims).toHaveLength(4);
    expect(
      claims
        .map((claim) => ({
          epochId: claim.epochId,
          userId: claim.userId,
          pool: claim.pool,
          shares: claim.shares,
          amountPi: claim.amountPi,
          status: claim.status,
          expiresAt: claim.expiresAt.getTime(),
        }))
        .sort((a, b) => a.userId.localeCompare(b.userId)),
    ).toEqual(
      [
        { userId: "user-a", pool: "WORK", shares: 100, amountPi: 0.5 },
        { userId: "user-b", pool: "WORK", shares: 40, amountPi: 0.2 },
        { userId: "user-c", pool: "POLICING", shares: 20, amountPi: 0.4 },
        { userId: "user-d", pool: "REFERRAL", shares: 10, amountPi: 0.1 },
      ]
        .map((claim) => ({
          ...claim,
          epochId: "epoch-1",
          status: "CLAIMABLE",
          expiresAt: expectedExpiry.getTime(),
        }))
        .sort((a, b) => a.userId.localeCompare(b.userId)),
    );

    expect(steps.emitted).toHaveLength(2);
    expect(steps.emitted[0]).toMatchObject({
      id: buildEpochEventId.tgEpochSettled(1),
      name: "notifications/telegram.post",
      data: { type: "BROADCAST" },
    });
    expect(steps.emitted[0]?.data).toMatchObject({
      message: expect.stringContaining("Epoch #1"),
    });
    expect(steps.emitted[1]).toMatchObject({
      name: "notifications/user.notify",
      data: { notifications: expect.arrayContaining([]) },
    });
  });

  it("settles due OPEN epochs oldest-first in one run", async () => {
    const seed: InMemoryEpochStoreSeed = {
      epochs: [
        {
          id: "epoch-2",
          epochNumber: 2,
          status: "OPEN",
          startsAt: new Date("2027-01-01T00:00:00.000Z"),
          endsAt: new Date("2027-01-10T00:00:00.000Z"),
          workBudgetPi: 0,
          policingBudgetPi: 0,
          referralBudgetPi: 0,
        },
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "OPEN",
          startsAt: new Date("2026-12-01T00:00:00.000Z"),
          endsAt: new Date("2026-12-29T00:00:00.000Z"),
          workBudgetPi: 0,
          policingBudgetPi: 0,
          referralBudgetPi: 0,
        },
      ],
      pots: { WORK: 0, POLICING: 0, REFERRAL: 0 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });
    const steps = createSimulatedEpochStepPort();

    const result = await harness.workers.closeDueEpoch(steps);

    // Both seeded epochs are due at NOW, so the backlog drain settles them
    // sequentially oldest-first and returns the last settled result.
    expect(result).toMatchObject({ outcome: "settled", epochNumber: 2 });
    expect(harness.store.getEpochByNumber(1)?.status).toBe("SETTLED");
    expect(harness.store.getEpochByNumber(2)?.status).toBe("SETTLED");
    expect(harness.store.getEpochByNumber(3)?.status).toBe("OPEN");
    expect(steps.emitted.map((event) => event.id)).toEqual([
      buildEpochEventId.tgEpochSettled(1),
      buildEpochEventId.tgEpochSettled(2),
    ]);
  });
});

describe("closeDueEpoch — dust rollover and zero-budget pools", () => {
  it("rolls dust shares into epochNumber + 1 with zero pot decrement", async () => {
    const seed: InMemoryEpochStoreSeed = {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "OPEN",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 1,
          policingBudgetPi: 0,
          referralBudgetPi: 0,
        },
      ],
      shares: [
        {
          epochId: "epoch-1",
          userId: "dusty",
          pool: "WORK",
          shares: 0.98,
          sourceId: "dusty-work",
        },
        {
          epochId: "epoch-1",
          userId: "solid",
          pool: "WORK",
          shares: 2,
          sourceId: "solid-work",
        },
      ],
      pots: { WORK: 10, POLICING: 0, REFERRAL: 0 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });
    const steps = createSimulatedEpochStepPort();

    const result = await harness.workers.closeDueEpoch(steps);

    expect(result).toMatchObject({
      outcome: "settled",
      claimsCreated: 1,
      rolloversCreated: 1,
      totalAllocatedPi: { WORK: 0.01, POLICING: 0, REFERRAL: 0 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(9.99);

    const claims = harness.store.listClaims();
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      userId: "solid",
      pool: "WORK",
      shares: 2,
      amountPi: 0.01,
    });
    expect(claims.find((claim) => claim.userId === "dusty")).toBeUndefined();

    const nextEpoch = harness.store.getEpochByNumber(2);
    expect(nextEpoch).toBeDefined();
    expect(nextEpoch?.workBudgetPi).toBe(
      epochEconomyConfig.minActivePotPi <= 9.99 ? 2.4975 : 0,
    );

    const rollovers = harness.store
      .listShares()
      .filter((share) => share.epochId === nextEpoch?.id);
    expect(rollovers).toHaveLength(1);
    expect(rollovers[0]).toMatchObject({
      userId: "dusty",
      pool: "WORK",
      sourceType: "ROLLOVER",
      sourceId: "epoch-1",
      shares: 0.98,
      status: "ACTIVE",
    });
  });

  it("reuses a pre-existing epochNumber N+1 instead of creating a duplicate", async () => {
    const seed: InMemoryEpochStoreSeed = {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "OPEN",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 1,
          policingBudgetPi: 0,
          referralBudgetPi: 0,
        },
        {
          id: "precreated-epoch-2",
          epochNumber: 2,
          status: "OPEN",
          startsAt: EPOCH_END,
          endsAt: addDays(EPOCH_END, 28),
          workBudgetPi: 99,
          policingBudgetPi: 88,
          referralBudgetPi: 77,
        },
      ],
      shares: [
        {
          epochId: "epoch-1",
          userId: "dusty",
          pool: "WORK",
          shares: 0.98,
          sourceId: "dusty-work",
        },
        {
          epochId: "epoch-1",
          userId: "solid",
          pool: "WORK",
          shares: 2,
          sourceId: "solid-work",
        },
      ],
      pots: { WORK: 10, POLICING: 0, REFERRAL: 0 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });

    const result = await harness.workers.closeDueEpoch(
      createSimulatedEpochStepPort(),
    );

    expect(result).toMatchObject({
      outcome: "settled",
      epochNumber: 1,
      nextEpochId: "precreated-epoch-2",
      nextEpochNumber: 2,
      claimsCreated: 1,
      rolloversCreated: 1,
    });
    expect(
      harness.store
        .listEpochs()
        .filter((epoch) => epoch.epochNumber === 2),
    ).toHaveLength(1);
    const existingNext = harness.store.getEpochByNumber(2);
    expect(existingNext?.id).toBe("precreated-epoch-2");
    expect(existingNext?.workBudgetPi).toBe(99);
    expect(existingNext?.policingBudgetPi).toBe(88);
    expect(existingNext?.referralBudgetPi).toBe(77);
    const rollovers = harness.store
      .listShares()
      .filter(
        (share) =>
          share.sourceType === "ROLLOVER" && share.sourceId === "epoch-1",
      );
    expect(rollovers).toHaveLength(1);
    expect(rollovers[0]).toMatchObject({
      epochId: "precreated-epoch-2",
      userId: "dusty",
      shares: 0.98,
      status: "ACTIVE",
    });
  });

  it("enforces unique epochNumber in the in-memory store", () => {
    expect(() =>
      createEpochTestHarness({
        seed: {
          epochs: [
            {
              id: "epoch-a",
              epochNumber: 1,
              status: "OPEN",
              startsAt: EPOCH_START,
              endsAt: EPOCH_END,
              workBudgetPi: 0,
              policingBudgetPi: 0,
              referralBudgetPi: 0,
            },
            {
              id: "epoch-b",
              epochNumber: 1,
              status: "OPEN",
              startsAt: EPOCH_START,
              endsAt: EPOCH_END,
              workBudgetPi: 0,
              policingBudgetPi: 0,
              referralBudgetPi: 0,
            },
          ],
        },
        now: NOW,
      }),
    ).toThrow(/Duplicate epochNumber/);
  });

  it("produces no claims and no rollovers for zero-budget pools", async () => {
    const seed: InMemoryEpochStoreSeed = {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "OPEN",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 0,
          policingBudgetPi: 0,
          referralBudgetPi: 0,
        },
      ],
      shares: [
        {
          epochId: "epoch-1",
          userId: "user-a",
          pool: "WORK",
          shares: 100,
          sourceId: "share-a",
        },
      ],
      pots: { WORK: 0.2, POLICING: 0, REFERRAL: 0 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });

    const result = await harness.workers.closeDueEpoch(
      createSimulatedEpochStepPort(),
    );

    expect(result).toMatchObject({
      outcome: "settled",
      claimsCreated: 0,
      rolloversCreated: 0,
      totalAllocatedPi: { WORK: 0, POLICING: 0, REFERRAL: 0 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(0.2);
    expect(harness.store.claims.size).toBe(0);
    expect(harness.store.getEpochByNumber(2)?.workBudgetPi).toBe(0);
  });
});

describe("closeDueEpoch — idempotency and crash replay", () => {
  it("is idempotent on repeat runs", async () => {
    const harness = buildSettlementHarness();
    await harness.workers.closeDueEpoch(createSimulatedEpochStepPort());

    const snapshotAfterFirst = harness.store.snapshot();
    const stepsAgain = createSimulatedEpochStepPort();
    const second = await harness.workers.closeDueEpoch(stepsAgain);

    expect(second).toEqual({ outcome: "noop" });
    expect(harness.store.snapshot()).toEqual(snapshotAfterFirst);
    expect(harness.store.listClaims()).toHaveLength(4);
    expect(harness.store.getPotBalance("WORK")).toBe(99.3);
    expect(stepsAgain.emitted).toEqual([]);
  });

  it("is idempotent when crashing before the settle step", async () => {
    const harness = buildSettlementHarness();
    const settleStepId = epochStepId.closeDueEpoch.settle(1);
    const steps = createSimulatedEpochStepPort({
      failBefore: settleStepId,
    });

    await expect(harness.workers.closeDueEpoch(steps)).rejects.toBeInstanceOf(
      SimulatedEpochStepCrash,
    );
    expect(harness.store.getEpochByNumber(1)?.status).toBe("OPEN");
    expect(harness.store.claims.size).toBe(0);
    expect(harness.store.getPotBalance("WORK")).toBe(100);
    expect(harness.store.getEpochByNumber(2)).toBeUndefined();

    const replayed = await harness.workers.closeDueEpoch(steps);
    expect(replayed).toMatchObject({ outcome: "settled", epochNumber: 1 });
    expect(steps.runCounts[settleStepId]).toBe(1);
    expect(steps.emitted).toHaveLength(2);
    expect(steps.emitted[1]?.name).toBe("notifications/user.notify");
    expect(harness.store.listClaims()).toHaveLength(4);
    expect(harness.store.getPotBalance("WORK")).toBe(99.3);
  });

  it("is idempotent when crashing after the settle step memoizes", async () => {
    const harness = buildSettlementHarness();
    const settleStepId = epochStepId.closeDueEpoch.settle(1);
    const steps = createSimulatedEpochStepPort({
      failAt: settleStepId,
    });

    await expect(harness.workers.closeDueEpoch(steps)).rejects.toBeInstanceOf(
      SimulatedEpochStepCrash,
    );
    expect(harness.store.getEpochByNumber(1)?.status).toBe("SETTLED");
    expect(harness.store.listClaims()).toHaveLength(4);
    expect(steps.emitted).toEqual([]);

    const replayed = await harness.workers.closeDueEpoch(steps);
    expect(replayed).toMatchObject({ outcome: "settled", epochNumber: 1 });
    expect(steps.runCounts[settleStepId]).toBe(1);
    expect(steps.runAttempts[settleStepId]).toBe(2);
    expect(steps.emitted).toHaveLength(2);
    expect(harness.store.listClaims()).toHaveLength(4);
    expect(harness.store.getPotBalance("WORK")).toBe(99.3);
    expect(
      harness.store
        .listEpochs()
        .filter((epoch) => epoch.epochNumber === 2),
    ).toHaveLength(1);
  });

  it("recovers when crashing right after the settle TX commits before step memoization", async () => {
    const baseSeed = standardSettlementSeed();
    const seed: InMemoryEpochStoreSeed = {
      ...baseSeed,
      shares: [
        ...(baseSeed.shares ?? []),
        {
          epochId: "epoch-1",
          userId: "dusty",
          pool: "WORK",
          shares: 0.1,
          sourceId: "dusty-share",
        },
      ],
    };
    const harness = createEpochTestHarness({ seed, now: NOW });
    const settleStepId = epochStepId.closeDueEpoch.settle(1);
    const steps = createSimulatedEpochStepPort({
      failAfterCommit: settleStepId,
    });

    await expect(harness.workers.closeDueEpoch(steps)).rejects.toBeInstanceOf(
      SimulatedEpochStepCrash,
    );
    expect(harness.store.getEpochByNumber(1)?.status).toBe("SETTLED");
    expect(harness.store.listClaims()).toHaveLength(4);
    expect(harness.store.getPotBalance("WORK")).toBe(99.3);
    expect(
      harness.store
        .listShares()
        .filter((share) => share.sourceType === "ROLLOVER"),
    ).toHaveLength(1);
    expect(steps.emitted).toEqual([]);
    const snapshotAfterCrash = harness.store.snapshot();

    const replayed = await harness.workers.closeDueEpoch(steps);

    expect(replayed).toMatchObject({
      outcome: "settled",
      epochNumber: 1,
      claimsCreated: 4,
      rolloversCreated: 1,
      totalAllocatedPi: { WORK: 0.7, POLICING: 0.4, REFERRAL: 0.1 },
    });
    expect(harness.store.snapshot()).toEqual(snapshotAfterCrash);
    expect(steps.runCounts[settleStepId]).toBe(2);
    expect(steps.emitted).toHaveLength(2);
    expect(steps.emitted[0]).toMatchObject({
      id: buildEpochEventId.tgEpochSettled(1),
      name: "notifications/telegram.post",
      data: { type: "BROADCAST" },
    });
    expect(steps.emitted[1]?.name).toBe("notifications/user.notify");
  });

  it("is idempotent when crashing before the telegram emit", async () => {
    const harness = buildSettlementHarness();
    const emitStepId = epochStepId.closeDueEpoch.emitTelegram(1);
    const steps = createSimulatedEpochStepPort({ failBefore: emitStepId });

    await expect(harness.workers.closeDueEpoch(steps)).rejects.toBeInstanceOf(
      SimulatedEpochStepCrash,
    );
    expect(harness.store.getEpochByNumber(1)?.status).toBe("SETTLED");
    expect(steps.emitted).toEqual([]);

    const replayed = await harness.workers.closeDueEpoch(steps);
    expect(replayed).toMatchObject({ outcome: "settled", epochNumber: 1 });
    expect(steps.emitted).toHaveLength(2);
    expect(steps.emitCounts[emitStepId]).toBe(1);
    expect(harness.store.getPotBalance("WORK")).toBe(99.3);
  });

  it("is idempotent when crashing after the telegram emit", async () => {
    const harness = buildSettlementHarness();
    const emitStepId = epochStepId.closeDueEpoch.emitTelegram(1);
    const steps = createSimulatedEpochStepPort({ failAt: emitStepId });

    await expect(harness.workers.closeDueEpoch(steps)).rejects.toBeInstanceOf(
      SimulatedEpochStepCrash,
    );
    expect(harness.store.getEpochByNumber(1)?.status).toBe("SETTLED");
    expect(steps.emitted).toHaveLength(1);

    const replayed = await harness.workers.closeDueEpoch(steps);
    expect(replayed).toMatchObject({ outcome: "settled", epochNumber: 1 });
    expect(steps.emitted).toHaveLength(2);
    expect(steps.emitCounts[emitStepId]).toBe(1);
    expect(harness.store.getPotBalance("WORK")).toBe(99.3);
  });
});

describe("closeDueEpoch — budget clamping", () => {
  it("clamps each pool budget to the current pot balance so pots never go negative", async () => {
    const shares = Array.from({ length: 10 }, (_, index) => ({
      epochId: "epoch-1",
      userId: `work-${index + 1}`,
      pool: "WORK" as const,
      shares: 400,
      sourceId: `work-${index + 1}`,
    }));
    const seed: InMemoryEpochStoreSeed = {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "OPEN",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 25,
          policingBudgetPi: 10,
          referralBudgetPi: 5,
        },
      ],
      shares: [
        ...shares,
        {
          epochId: "epoch-1",
          userId: "cop",
          pool: "POLICING",
          shares: 10,
          sourceId: "cop-share",
        },
        {
          epochId: "epoch-1",
          userId: "referrer",
          pool: "REFERRAL",
          shares: 5,
          sourceId: "referrer-share",
        },
      ],
      pots: { WORK: 10, POLICING: 0.2, REFERRAL: 0.5 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });

    const result = await harness.workers.closeDueEpoch(
      createSimulatedEpochStepPort(),
    );

    expect(result).toMatchObject({
      outcome: "settled",
      claimsCreated: 12,
      totalAllocatedPi: { WORK: 10, POLICING: 0.2, REFERRAL: 0.05 },
      nextBudgets: {
        workBudgetPi: 0,
        policingBudgetPi: 0,
        referralBudgetPi: 0.1125,
      },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(0);
    expect(harness.store.getPotBalance("POLICING")).toBe(0);
    expect(harness.store.getPotBalance("REFERRAL")).toBe(0.45);

    const workClaims = harness.store
      .listClaims()
      .filter((claim) => claim.pool === "WORK");
    expect(workClaims).toHaveLength(10);
    for (const claim of workClaims) {
      expect(claim.amountPi).toBe(1);
    }
  });

  it("clamps a drifted IEEE-754 pot balance strictly below raw balance so the strict pot guard succeeds", () => {
    const driftedPot = 0.7 - 0.4;
    expect(driftedPot).toBeLessThan(0.3);
    const plan = planDueEpochClose({
      epoch: {
        id: "epoch-1",
        epochNumber: 1,
        status: "OPEN",
        startsAt: EPOCH_START,
        endsAt: EPOCH_END,
        workBudgetPi: 0.3,
        policingBudgetPi: 0,
        referralBudgetPi: 0,
      },
      shares: [{ userId: "solo", pool: "WORK", shares: 1000 }],
      potBalances: { WORK: driftedPot, POLICING: 0, REFERRAL: 0 },
      now: NOW,
    });
    const work = plan.pools.WORK;
    expect(work.totalAllocatedPi).toBeGreaterThan(0);
    expect(work.totalAllocatedPi).toBeLessThanOrEqual(driftedPot);
    // Mirrors Prisma's strict `balance: { gte: totalAllocatedPi }` pot guard.
    expect(driftedPot >= work.totalAllocatedPi).toBe(true);
  });
});

describe("claimEpochPayout", () => {
  function claimSeed(): InMemoryEpochStoreSeed {
    return {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "OPEN",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 25,
          policingBudgetPi: 12.5,
          referralBudgetPi: 5,
        },
      ],
      claims: [
        {
          id: "claim-ok",
          epochId: "epoch-1",
          userId: "user-1",
          pool: "WORK",
          shares: 100,
          amountPi: 1.25,
          status: "CLAIMABLE",
          expiresAt: addDays(NOW, 10),
        },
        {
          id: "claim-claimed",
          epochId: "epoch-1",
          userId: "user-1",
          pool: "POLICING",
          shares: 10,
          amountPi: 0.2,
          status: "CLAIMED",
          expiresAt: addDays(NOW, 10),
          claimedAt: addDays(NOW, -1),
        },
        {
          id: "claim-expired",
          epochId: "epoch-1",
          userId: "user-1",
          pool: "REFERRAL",
          shares: 10,
          amountPi: 0.1,
          status: "EXPIRED",
          expiresAt: addDays(NOW, -1),
        },
        {
          id: "claim-overdue",
          epochId: "epoch-1",
          userId: "user-1",
          pool: "WORK",
          shares: 10,
          amountPi: 0.05,
          status: "CLAIMABLE",
          expiresAt: NOW,
        },
      ],
      pots: { WORK: 100, POLICING: 50, REFERRAL: 20 },
    };
  }

  it("rejects missing claims with 404", async () => {
    const harness = createEpochTestHarness({
      seed: claimSeed(),
      now: NOW,
    });

    const result = await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "missing-claim",
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
    expect(harness.events.attempted).toEqual([]);
  });

  it("rejects another user's claim with 403", async () => {
    const harness = createEpochTestHarness({
      seed: claimSeed(),
      now: NOW,
    });

    const result = await harness.service.claimEpochPayout(
      { id: "user-2", uid: "uid-2" },
      "claim-ok",
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
    expect(harness.store.getClaim("claim-ok")?.status).toBe("CLAIMABLE");
    expect(harness.events.attempted).toEqual([]);
  });

  it("rejects already claimed, expired, and overdue claims with 409", async () => {
    for (const claimId of ["claim-claimed", "claim-expired", "claim-overdue"]) {
      const harness = createEpochTestHarness({
        seed: claimSeed(),
        now: NOW,
      });

      const result = await harness.service.claimEpochPayout(
        { id: "user-1", uid: "uid-1" },
        claimId,
      );

      expect(result).toMatchObject({
        ok: false,
        failure: "not_claimable",
        status: 409,
      });
      expect(harness.events.attempted).toEqual([]);
    }

    const harness = createEpochTestHarness({
      seed: claimSeed(),
      now: NOW,
    });
    await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "claim-overdue",
    );
    expect(harness.store.getClaim("claim-overdue")?.status).toBe("CLAIMABLE");
  });

  it("flips CLAIMABLE to CLAIMED and emits a deterministic deduplicated event", async () => {
    const harness = createEpochTestHarness({
      seed: claimSeed(),
      now: NOW,
    });

    const result = await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "claim-ok",
    );

    expect(result).toEqual({ ok: true, claimId: "claim-ok", amountPi: 1.25 });

    const claim = harness.store.getClaim("claim-ok");
    expect(claim?.status).toBe("CLAIMED");
    expect(claim?.claimedAt?.getTime()).toBe(NOW.getTime());

    expect(harness.events.sent).toEqual([
      {
        id: buildEpochEventId.claimPayout("claim-ok"),
        name: "payments/app-to-user",
        data: {
          type: "EPOCH_PAYOUT",
          purpose: "claim-ok",
          amount: 1.25,
          uid: "uid-1",
          memo: "MitiMara Reward Epoch Payout",
        },
      },
    ]);
    expect(harness.events.attempted).toHaveLength(1);

    const second = await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "claim-ok",
    );
    expect(second).toMatchObject({
      ok: false,
      failure: "not_claimable",
      status: 409,
    });
    expect(harness.events.attempted).toHaveLength(1);

    const recorded = harness.events.sent[0];
    expect(recorded).toBeDefined();
    if (recorded) {
      await harness.events.send(recorded);
    }
    expect(harness.events.sent).toHaveLength(1);
  });

  it("rolls back CLAIMED to CLAIMABLE on emit failure, returns retryable 503, and succeeds on retry", async () => {
    const onEventError = vi.fn();
    const harness = createEpochTestHarness({
      seed: claimSeed(),
      now: NOW,
      onEventError,
    });
    const sendError = new Error("inngest unavailable");
    harness.events.failNext(sendError);

    const result = await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "claim-ok",
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
      committed: false,
    });
    expect(harness.store.getClaim("claim-ok")).toMatchObject({
      status: "CLAIMABLE",
      claimedAt: null,
    });
    expect(harness.events.attempted).toHaveLength(1);
    expect(harness.events.sent).toEqual([]);
    expect(onEventError).toHaveBeenCalledTimes(1);
    expect(onEventError).toHaveBeenCalledWith(
      sendError,
      "payments/app-to-user",
    );

    const retry = await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "claim-ok",
    );

    expect(retry).toEqual({ ok: true, claimId: "claim-ok", amountPi: 1.25 });
    const claim = harness.store.getClaim("claim-ok");
    expect(claim?.status).toBe("CLAIMED");
    expect(claim?.claimedAt?.getTime()).toBe(NOW.getTime());
    expect(harness.events.attempted).toHaveLength(2);
    expect(harness.events.sent).toEqual([
      {
        id: buildEpochEventId.claimPayout("claim-ok"),
        name: "payments/app-to-user",
        data: {
          type: "EPOCH_PAYOUT",
          purpose: "claim-ok",
          amount: 1.25,
          uid: "uid-1",
          memo: "MitiMara Reward Epoch Payout",
        },
      },
    ]);
  });

  it("keeps the claim CLAIMED with committed=true when rollback is blocked by an active EPOCH_PAYOUT payment", async () => {
    const onEventError = vi.fn();
    const seed: InMemoryEpochStoreSeed = {
      ...claimSeed(),
      payments: [
        {
          id: "payment-active",
          type: "EPOCH_PAYOUT",
          purposeId: "claim-ok",
          status: "INITIALIZED",
        },
      ],
    };
    const harness = createEpochTestHarness({
      seed,
      now: NOW,
      onEventError,
    });
    harness.events.failNext(new Error("inngest unavailable"));

    const result = await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "claim-ok",
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
      committed: true,
    });
    expect(harness.store.getClaim("claim-ok")?.status).toBe("CLAIMED");
    expect(harness.store.getClaim("claim-ok")?.claimedAt?.getTime()).toBe(
      NOW.getTime(),
    );
    expect(onEventError).toHaveBeenCalledTimes(1);

    const retry = await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "claim-ok",
    );
    expect(retry).toMatchObject({
      ok: false,
      failure: "not_claimable",
      status: 409,
    });
    expect(harness.events.attempted).toHaveLength(1);
  });

  it("does not treat a cancelled EPOCH_PAYOUT payment as blocking rollback", async () => {
    const seed: InMemoryEpochStoreSeed = {
      ...claimSeed(),
      payments: [
        {
          id: "payment-cancelled",
          type: "EPOCH_PAYOUT",
          purposeId: "claim-ok",
          status: "CANCELLED",
        },
      ],
    };
    const harness = createEpochTestHarness({
      seed,
      now: NOW,
    });
    harness.events.failNext(new Error("inngest unavailable"));

    const result = await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "claim-ok",
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
      committed: false,
    });
    expect(harness.store.getClaim("claim-ok")?.status).toBe("CLAIMABLE");

    const retry = await harness.service.claimEpochPayout(
      { id: "user-1", uid: "uid-1" },
      "claim-ok",
    );
    expect(retry).toEqual({ ok: true, claimId: "claim-ok", amountPi: 1.25 });
  });
});

describe("expireUnclaimedPayouts", () => {
  it("returns expired CLAIMABLE amounts to the exact originating pot without double-crediting on retry", async () => {
    const seed: InMemoryEpochStoreSeed = {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "SETTLED",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 25,
          policingBudgetPi: 12.5,
          referralBudgetPi: 5,
          settledAt: EPOCH_END,
        },
      ],
      claims: [
        {
          id: "w1",
          epochId: "epoch-1",
          userId: "user-a",
          pool: "WORK",
          amountPi: 0.1,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
        },
        {
          id: "w2",
          epochId: "epoch-1",
          userId: "user-b",
          pool: "WORK",
          amountPi: 0.2,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000),
        },
        {
          id: "p1",
          epochId: "epoch-1",
          userId: "user-c",
          pool: "POLICING",
          amountPi: 2.5,
          status: "CLAIMABLE",
          expiresAt: NOW,
        },
        {
          id: "r1",
          epochId: "epoch-1",
          userId: "user-d",
          pool: "REFERRAL",
          amountPi: 0.1,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - 60 * 60 * 1000),
        },
        {
          id: "future-work",
          epochId: "epoch-1",
          userId: "user-e",
          pool: "WORK",
          amountPi: 5,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() + 1),
        },
        {
          id: "already-expired",
          epochId: "epoch-1",
          userId: "user-f",
          pool: "WORK",
          amountPi: 3,
          status: "EXPIRED",
          expiresAt: new Date(NOW.getTime() - 5 * 24 * 60 * 60 * 1000),
        },
        {
          id: "claimed-due",
          epochId: "epoch-1",
          userId: "user-g",
          pool: "POLICING",
          amountPi: 4,
          status: "CLAIMED",
          expiresAt: new Date(NOW.getTime() - 10 * 24 * 60 * 60 * 1000),
          claimedAt: new Date(NOW.getTime() - 9 * 24 * 60 * 60 * 1000),
        },
      ],
      pots: { WORK: 10, POLICING: 20, REFERRAL: 30 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });
    const steps = createSimulatedEpochStepPort();

    const result = await harness.workers.expireUnclaimedPayouts(steps);

    expect(result).toEqual({
      expiredCount: 4,
      returnedPi: { WORK: 0.3, POLICING: 2.5, REFERRAL: 0.1 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(10.3);
    expect(harness.store.getPotBalance("POLICING")).toBe(22.5);
    expect(harness.store.getPotBalance("REFERRAL")).toBe(30.1);
    expect(harness.store.getClaim("w1")?.status).toBe("EXPIRED");
    expect(harness.store.getClaim("w2")?.status).toBe("EXPIRED");
    expect(harness.store.getClaim("p1")?.status).toBe("EXPIRED");
    expect(harness.store.getClaim("r1")?.status).toBe("EXPIRED");
    expect(harness.store.getClaim("future-work")?.status).toBe("CLAIMABLE");
    expect(harness.store.getClaim("already-expired")?.status).toBe("EXPIRED");
    expect(harness.store.getClaim("claimed-due")?.status).toBe("CLAIMED");
    expect(steps.emitted).toEqual([]);

    const retrySteps = createSimulatedEpochStepPort();
    const retry = await harness.workers.expireUnclaimedPayouts(retrySteps);

    expect(retry).toEqual({
      expiredCount: 0,
      returnedPi: { WORK: 0, POLICING: 0, REFERRAL: 0 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(10.3);
    expect(harness.store.getPotBalance("POLICING")).toBe(22.5);
    expect(harness.store.getPotBalance("REFERRAL")).toBe(30.1);
  });

  it("reconciles a COMPLETED EPOCH_PAYOUT payment to CLAIMED without returning Pi and expires only unblocked claims", async () => {
    const seed: InMemoryEpochStoreSeed = {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "SETTLED",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 25,
          policingBudgetPi: 12.5,
          referralBudgetPi: 5,
          settledAt: EPOCH_END,
        },
      ],
      claims: [
        {
          id: "blocked",
          epochId: "epoch-1",
          userId: "user-a",
          pool: "WORK",
          amountPi: 1,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - 1000),
        },
        {
          id: "cancelled-payment-claim",
          epochId: "epoch-1",
          userId: "user-b",
          pool: "WORK",
          amountPi: 0.5,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - 2000),
        },
        {
          id: "normal",
          epochId: "epoch-1",
          userId: "user-c",
          pool: "POLICING",
          amountPi: 0.2,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - 3000),
        },
      ],
      payments: [
        {
          id: "active-payout",
          type: "EPOCH_PAYOUT",
          purposeId: "blocked",
          status: "COMPLETED",
        },
        {
          id: "cancelled-payout",
          type: "EPOCH_PAYOUT",
          purposeId: "cancelled-payment-claim",
          status: "CANCELLED",
        },
      ],
      pots: { WORK: 10, POLICING: 20, REFERRAL: 30 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });

    const result = await harness.workers.expireUnclaimedPayouts(
      createSimulatedEpochStepPort(),
    );

    expect(result).toEqual({
      expiredCount: 2,
      returnedPi: { WORK: 0.5, POLICING: 0.2, REFERRAL: 0 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(10.5);
    expect(harness.store.getPotBalance("POLICING")).toBe(20.2);
    expect(harness.store.getClaim("blocked")).toMatchObject({
      status: "CLAIMED",
      claimedAt: NOW,
    });
    expect(
      harness.store.getClaim("cancelled-payment-claim")?.status,
    ).toBe("EXPIRED");
    expect(harness.store.getClaim("normal")?.status).toBe("EXPIRED");

    const retry = await harness.workers.expireUnclaimedPayouts(
      createSimulatedEpochStepPort(),
    );
    expect(retry).toEqual({
      expiredCount: 0,
      returnedPi: { WORK: 0, POLICING: 0, REFERRAL: 0 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(10.5);
    expect(harness.store.getClaim("blocked")?.status).toBe("CLAIMED");
  });

  it("expires at most 100 claims per run, oldest expiry and id first", async () => {
    const claims = Array.from({ length: 105 }, (_, index) => {
      const suffix = String(index + 1).padStart(3, "0");
      return {
        id: `claim-${suffix}`,
        epochId: "epoch-1",
        userId: `user-${suffix}`,
        pool: "WORK" as const,
        amountPi: 0.01,
        status: "CLAIMABLE" as const,
        expiresAt: new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
      };
    });
    const seed: InMemoryEpochStoreSeed = {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "SETTLED",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 25,
          policingBudgetPi: 12.5,
          referralBudgetPi: 5,
          settledAt: EPOCH_END,
        },
      ],
      claims,
      pots: { WORK: 0, POLICING: 0, REFERRAL: 0 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });

    const first = await harness.workers.expireUnclaimedPayouts(
      createSimulatedEpochStepPort(),
    );

    expect(first).toEqual({
      expiredCount: 100,
      returnedPi: { WORK: 1, POLICING: 0, REFERRAL: 0 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(1);
    const remaining = harness.store
      .listClaims()
      .filter((claim) => claim.status === "CLAIMABLE")
      .map((claim) => claim.id)
      .sort();
    expect(remaining).toEqual([
      "claim-101",
      "claim-102",
      "claim-103",
      "claim-104",
      "claim-105",
    ]);

    const second = await harness.workers.expireUnclaimedPayouts(
      createSimulatedEpochStepPort(),
    );

    expect(second).toEqual({
      expiredCount: 5,
      returnedPi: { WORK: 0.05, POLICING: 0, REFERRAL: 0 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(1.05);
    expect(
      harness.store.listClaims().filter((claim) => claim.status === "CLAIMABLE"),
    ).toHaveLength(0);
  });
});

describe("getActiveEpochSummary", () => {
  function summarySeed(): InMemoryEpochStoreSeed {
    return {
      epochs: [
        {
          id: "epoch-1",
          epochNumber: 1,
          status: "SETTLED",
          startsAt: new Date("2026-12-04T00:00:00.000Z"),
          endsAt: new Date("2027-01-01T00:00:00.000Z"),
          workBudgetPi: 10,
          policingBudgetPi: 5,
          referralBudgetPi: 2,
          settledAt: new Date("2027-01-01T00:00:00.000Z"),
        },
        {
          id: "epoch-2",
          epochNumber: 2,
          status: "OPEN",
          startsAt: EPOCH_START,
          endsAt: EPOCH_END,
          workBudgetPi: 25,
          policingBudgetPi: 10,
          referralBudgetPi: 5,
        },
      ],
      shares: [
        {
          epochId: "epoch-2",
          userId: "user-a",
          pool: "WORK",
          shares: 100,
          sourceId: "a-work",
        },
        {
          epochId: "epoch-2",
          userId: "user-b",
          pool: "WORK",
          shares: 900,
          sourceId: "b-work",
        },
        {
          epochId: "epoch-2",
          userId: "user-a",
          pool: "POLICING",
          shares: 10,
          sourceId: "a-policing",
        },
        {
          epochId: "epoch-2",
          userId: "user-b",
          pool: "POLICING",
          shares: 10,
          sourceId: "b-policing",
        },
        {
          epochId: "epoch-2",
          userId: "user-b",
          pool: "REFERRAL",
          shares: 10,
          sourceId: "b-referral",
        },
        {
          epochId: "epoch-2",
          userId: "user-a",
          pool: "WORK",
          shares: 50,
          sourceId: "a-revoked",
          status: "REVOKED",
        },
        {
          epochId: "epoch-1",
          userId: "user-a",
          pool: "WORK",
          shares: 80,
          sourceId: "a-old",
        },
      ],
      claims: [
        {
          id: "claim-old",
          epochId: "epoch-1",
          userId: "user-a",
          pool: "WORK",
          shares: 80,
          amountPi: 0.2,
          status: "CLAIMED",
          expiresAt: new Date("2027-04-01T00:00:00.000Z"),
          claimedAt: new Date("2027-01-10T00:00:00.000Z"),
          createdAt: new Date("2027-01-02T00:00:00.000Z"),
        },
        {
          id: "claim-work",
          epochId: "epoch-2",
          userId: "user-a",
          pool: "WORK",
          shares: 100,
          amountPi: 0.5,
          status: "CLAIMABLE",
          expiresAt: new Date("2027-04-29T00:00:00.000Z"),
          createdAt: new Date("2027-02-02T00:00:00.000Z"),
        },
        {
          id: "claim-policing",
          epochId: "epoch-2",
          userId: "user-a",
          pool: "POLICING",
          shares: 10,
          amountPi: 0.2,
          status: "CLAIMABLE",
          expiresAt: new Date("2027-04-29T00:00:00.000Z"),
          createdAt: new Date("2027-02-01T00:00:00.000Z"),
        },
        {
          id: "claim-other",
          epochId: "epoch-2",
          userId: "user-b",
          pool: "WORK",
          shares: 900,
          amountPi: 4.5,
          status: "CLAIMABLE",
          expiresAt: new Date("2027-04-29T00:00:00.000Z"),
          createdAt: new Date("2027-02-03T00:00:00.000Z"),
        },
      ],
      pots: { WORK: 100, POLICING: 50, REFERRAL: 20 },
    };
  }

  it("returns null when there is no active OPEN epoch", async () => {
    const harness = createEpochTestHarness({
      seed: {
        epochs: [
          {
            id: "epoch-1",
            epochNumber: 1,
            status: "SETTLED",
            startsAt: EPOCH_START,
            endsAt: EPOCH_END,
            workBudgetPi: 0,
            policingBudgetPi: 0,
            referralBudgetPi: 0,
            settledAt: EPOCH_END,
          },
        ],
      },
      now: NOW,
    });

    expect(await harness.service.getActiveEpochSummary()).toBeNull();
    expect(await harness.service.getActiveEpochSummary("user-a")).toBeNull();
  });

  it("returns the active epoch budgets, total active shares, and msRemaining without userId", async () => {
    const harness = createEpochTestHarness({
      seed: summarySeed(),
      now: SUMMARY_NOW,
    });

    const summary = await harness.service.getActiveEpochSummary();

    expect(summary).not.toBeNull();
    expect(summary).toMatchObject({
      epochId: "epoch-2",
      epochNumber: 2,
      startsAt: EPOCH_START,
      endsAt: EPOCH_END,
      msRemaining: EPOCH_END.getTime() - SUMMARY_NOW.getTime(),
      workBudgetPi: 25,
      policingBudgetPi: 10,
      referralBudgetPi: 5,
      totalShares: { WORK: 1000, POLICING: 20, REFERRAL: 10 },
      user: null,
    });
    expect(summary?.msRemaining).toBe(14 * 24 * 60 * 60 * 1000);
  });

  it("clamps msRemaining to zero when now is past endsAt", async () => {
    const harness = createEpochTestHarness({
      seed: summarySeed(),
      now: addDays(EPOCH_END, 1),
    });

    const summary = await harness.service.getActiveEpochSummary();

    expect(summary?.msRemaining).toBe(0);
  });

  it("includes user shares, plan-derived estimated payouts, and newest-first claims", async () => {
    const harness = createEpochTestHarness({
      seed: summarySeed(),
      now: SUMMARY_NOW,
    });

    const summary = await harness.service.getActiveEpochSummary("user-a");

    expect(summary?.user).not.toBeNull();
    const user = summary?.user;
    if (!summary || !user) {
      throw new Error("Expected summary with user");
    }

    expect(user.shares).toEqual({ WORK: 100, POLICING: 10, REFERRAL: 0 });

    const expectedWork = planEpochPoolSettlement({
      pool: "WORK",
      budgetPi: 25,
      userShares: [
        { userId: "user-a", shares: 100 },
        { userId: "user-b", shares: 900 },
      ],
      expiresAt: summary.endsAt,
    });
    const expectedPolicing = planEpochPoolSettlement({
      pool: "POLICING",
      budgetPi: 10,
      userShares: [
        { userId: "user-a", shares: 10 },
        { userId: "user-b", shares: 10 },
      ],
      expiresAt: summary.endsAt,
    });
    expect(user.estimatedPayoutPi).toEqual({
      WORK: expectedWork.claims.find((claim) => claim.userId === "user-a")
        ?.amountPi,
      POLICING: expectedPolicing.claims.find(
        (claim) => claim.userId === "user-a",
      )?.amountPi,
      REFERRAL: 0,
    });
    expect(user.estimatedPayoutPi).toEqual({
      WORK: 0.5,
      POLICING: 0.2,
      REFERRAL: 0,
    });

    expect(user.claims.map((claim) => claim.id)).toEqual([
      "claim-work",
      "claim-policing",
      "claim-old",
    ]);
    expect(user.claims.find((claim) => claim.id === "claim-other")).toBeUndefined();
    expect(user.claims[0]).toMatchObject({
      id: "claim-work",
      epochId: "epoch-2",
      pool: "WORK",
      shares: 100,
      amountPi: 0.5,
      status: "CLAIMABLE",
      expiresAt: new Date("2027-04-29T00:00:00.000Z"),
      claimedAt: null,
      createdAt: new Date("2027-02-02T00:00:00.000Z"),
    });

    // The estimate is computed from the live share snapshot.
    harness.store.shares.set("extra-share", {
      id: "extra-share",
      epochId: "epoch-2",
      userId: "user-a",
      pool: "POLICING",
      sourceType: "MILESTONE_PLANTING",
      sourceId: "a-extra",
      shares: 10,
      status: "ACTIVE",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const updated = await harness.service.getActiveEpochSummary("user-a");
    expect(updated?.totalShares.POLICING).toBe(30);
    expect(updated?.user?.shares.POLICING).toBe(20);
    expect(updated?.user?.estimatedPayoutPi.POLICING).toBe(0.4);
  });
});

describe("epoch rule snapshot immutability", () => {
  const frozenSnapshot = {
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
    workWeightsJson: null,
  };

  const baseEpoch = {
    id: "epoch-1",
    epochNumber: 1,
    status: "OPEN" as const,
    startsAt: EPOCH_START,
    endsAt: EPOCH_END,
    workBudgetPi: 100,
    policingBudgetPi: 0,
    referralBudgetPi: 0,
  };

  it("planDueEpochClose uses the closing epoch's frozen snapshot even when live config differs", () => {
    const plan = planDueEpochClose({
      epoch: { ...baseEpoch, ...frozenSnapshot },
      shares: [
        { userId: "solid", pool: "WORK", shares: 100 },
        { userId: "dusty", pool: "WORK", shares: 20 },
      ],
      potBalances: { WORK: 100, POLICING: 0, REFERRAL: 0 },
      now: NOW,
    });

    expect(plan.expiresAt.getTime()).toBe(addDays(NOW, 30).getTime());
    expect(plan.pools.WORK.claims).toEqual([
      {
        userId: "solid",
        shares: 100,
        amountPi: 0.2,
        expiresAt: addDays(NOW, 30),
      },
    ]);
    expect(plan.pools.WORK.rollovers).toEqual([
      { userId: "dusty", shares: 20 },
    ]);
    expect(plan.pools.WORK.totalAllocatedPi).toBe(0.2);
    expect(plan.pools.WORK.potBalanceAfterPi).toBe(99.8);
    // The new epoch derives duration and budgets from the live rules, not the
    // closing epoch's frozen 14-day / 0.5-release snapshot.
    expect(plan.nextEpoch.endsAt.getTime()).toBe(
      addDays(EPOCH_END, epochEconomyConfig.epochDurationDays).getTime(),
    );
    expect(plan.nextEpoch.workBudgetPi).toBe(24.95);
    expect(plan.nextEpoch.policingBudgetPi).toBe(0);
    expect(plan.nextEpoch.referralBudgetPi).toBe(0);
  });

  it("planDueEpochClose derives nextEpoch from explicit nextEpochRules while closing uses the frozen snapshot", () => {
    const nextEpochRules = {
      ...buildCurrentEpochRuleSnapshot(),
      epochDurationDays: 7,
      potReleaseFraction: 0.5,
      minPotPi: 1,
    };
    const plan = planDueEpochClose({
      epoch: { ...baseEpoch, ...frozenSnapshot },
      shares: [{ userId: "solid", pool: "WORK", shares: 100 }],
      potBalances: { WORK: 100, POLICING: 0, REFERRAL: 0 },
      now: NOW,
      nextEpochRules,
    });

    expect(plan.expiresAt.getTime()).toBe(addDays(NOW, 30).getTime());
    expect(plan.pools.WORK.totalAllocatedPi).toBe(0.2);
    expect(plan.pools.WORK.potBalanceAfterPi).toBe(99.8);
    expect(plan.nextEpoch.endsAt.getTime()).toBe(
      addDays(EPOCH_END, 7).getTime(),
    );
    expect(plan.nextEpoch.workBudgetPi).toBe(49.9);
    expect(plan.nextEpoch.policingBudgetPi).toBe(0);
    expect(plan.nextEpoch.referralBudgetPi).toBe(0);
  });

  it("planDueEpochClose applies the frozen concentration cap and min earners", () => {
    const plan = planDueEpochClose({
      epoch: {
        ...baseEpoch,
        ...frozenSnapshot,
        workCapPerSharePi: 1,
        concentrationCap: 0.05,
        concentrationMinEarners: 2,
        minClaimPi: 0.01,
      },
      shares: [
        { userId: "whale", pool: "WORK", shares: 900 },
        { userId: "small", pool: "WORK", shares: 100 },
      ],
      potBalances: { WORK: 100, POLICING: 0, REFERRAL: 0 },
      now: NOW,
    });

    const claimsByUser = Object.fromEntries(
      plan.pools.WORK.claims.map((claim) => [claim.userId, claim.amountPi]),
    );
    expect(claimsByUser).toEqual({ whale: 5, small: 5 });
    expect(plan.pools.WORK.totalAllocatedPi).toBe(10);
    expect(plan.pools.WORK.potBalanceAfterPi).toBe(90);
  });

  it("falls back cleanly to live epochEconomyConfig for legacy all-null snapshot epochs", () => {
    const allNull = {
      workCapPerSharePi: null,
      policingCapPerSharePi: null,
      referralCapPerSharePi: null,
      minPotPi: null,
      potReleaseFraction: null,
      concentrationCap: null,
      concentrationMinEarners: null,
      minClaimPi: null,
      claimExpiryDays: null,
      epochDurationDays: null,
      workWeightsJson: null,
    };
    const shares = [{ userId: "solo", pool: "WORK" as const, shares: 100 }];
    const potBalances = { WORK: 100, POLICING: 0, REFERRAL: 0 };

    const legacyPlan = planDueEpochClose({
      epoch: { ...baseEpoch, ...allNull },
      shares,
      potBalances,
      now: NOW,
    });
    const livePlan = planDueEpochClose({
      epoch: baseEpoch,
      shares,
      potBalances,
      now: NOW,
    });

    expect(legacyPlan).toEqual(livePlan);
    expect(legacyPlan.expiresAt.getTime()).toBe(
      addDays(NOW, epochEconomyConfig.claimExpiryDays).getTime(),
    );
    expect(legacyPlan.nextEpoch.endsAt.getTime()).toBe(
      addDays(EPOCH_END, epochEconomyConfig.epochDurationDays).getTime(),
    );
    expect(legacyPlan.nextEpoch.workBudgetPi).toBe(24.875);
  });

  it("in-memory settleDueEpoch honors a seeded frozen snapshot", async () => {
    const harness = createEpochTestHarness({
      seed: {
        epochs: [{ ...baseEpoch, ...frozenSnapshot }],
        shares: [
          {
            epochId: "epoch-1",
            userId: "solid",
            pool: "WORK",
            shares: 100,
            sourceId: "solid-work",
          },
          {
            epochId: "epoch-1",
            userId: "dusty",
            pool: "WORK",
            shares: 20,
            sourceId: "dusty-work",
          },
        ],
        pots: { WORK: 100, POLICING: 0, REFERRAL: 0 },
      },
      now: NOW,
    });

    const result = await harness.workers.closeDueEpoch(
      createSimulatedEpochStepPort(),
    );

    expect(result).toMatchObject({
      outcome: "settled",
      claimsCreated: 1,
      rolloversCreated: 1,
      totalAllocatedPi: { WORK: 0.2, POLICING: 0, REFERRAL: 0 },
    });
    const claims = harness.store.listClaims();
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      userId: "solid",
      amountPi: 0.2,
      expiresAt: addDays(NOW, 30),
    });
    const nextEpoch = harness.store.getEpochByNumber(2);
    expect(nextEpoch?.workBudgetPi).toBe(24.95);
    expect(nextEpoch?.endsAt.getTime()).toBe(
      addDays(EPOCH_END, epochEconomyConfig.epochDurationDays).getTime(),
    );
  });

  it("persists a fresh live rule snapshot on newly created nextEpoch rows", async () => {
    const harness = createEpochTestHarness({
      seed: {
        epochs: [{ ...baseEpoch, ...frozenSnapshot }],
        shares: [
          {
            epochId: "epoch-1",
            userId: "solid",
            pool: "WORK",
            shares: 100,
            sourceId: "solid-work",
          },
        ],
        pots: { WORK: 100, POLICING: 0, REFERRAL: 0 },
      },
      now: NOW,
    });

    await harness.workers.closeDueEpoch(createSimulatedEpochStepPort());

    const nextEpoch = harness.store.getEpochByNumber(2);
    expect(nextEpoch).toMatchObject({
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
    });
    expect(nextEpoch?.endsAt.getTime()).toBe(
      addDays(EPOCH_END, epochEconomyConfig.epochDurationDays).getTime(),
    );
    expect(nextEpoch?.workWeightsJson).toEqual({ ...epochShareWeights });
  });
});

describe("env-free seam isolation", () => {
  const envFreeFiles: readonly string[] = [
    "lib/epochs/types.ts",
    "lib/epochs/rules.ts",
    "lib/epochs/core.ts",
    ...readdirSync(join(process.cwd(), "lib/epochs/adapters"))
      .filter((file) => file.endsWith(".ts"))
      .map((file) => `lib/epochs/adapters/${file}`),
    "lib/epochs/workers.ts",
    "lib/epochs/testing.ts",
  ];

  it.each(envFreeFiles)(
    "%s does not import env, prisma singleton, inngest client, or next modules",
    (relativePath) => {
      const source = readFileSync(
        join(process.cwd(), relativePath),
        "utf8",
      );

      expect(source).not.toMatch(/from\s+["']@\/env\.mjs["']/);
      expect(source).not.toMatch(/from\s+["']@\/lib\/prisma["']/);
      expect(source).not.toMatch(/from\s+["']@\/inngest\/client["']/);
      expect(source).not.toMatch(/from\s+["']next(?:\/[^"']*)?["']/);
      expect(source).not.toMatch(/import\s*\(\s*["']@\/env\.mjs["']\s*\)/);
      expect(source).not.toMatch(/import\s*\(\s*["']@\/lib\/prisma["']\s*\)/);
      expect(source).not.toMatch(
        /import\s*\(\s*["']@\/inngest\/client["']\s*\)/,
      );
      expect(source).not.toMatch(/import\s*\(\s*["']next(?:\/[^"']*)?["']\s*\)/);
    },
  );
});

describe("recording epoch events", () => {
  it("deduplicates events by deterministic id", async () => {
    const events = createRecordingEpochEvents();
    const event = {
      id: "epochs/claim-payout:x",
      name: "payments/app-to-user" as const,
      data: {
        type: "EPOCH_PAYOUT" as const,
        purpose: "x",
        amount: 1,
        uid: "uid",
        memo: "memo",
      },
    };

    await events.send(event);
    await events.send(event);

    expect(events.attempted).toHaveLength(2);
    expect(events.sent).toEqual([event]);
  });
});

describe("epoch inngest cron wiring", () => {
  it("registers daily close and expiry crons delegating to epochWorkers", () => {
    const read = (relativePath: string) =>
      readFileSync(join(process.cwd(), relativePath), "utf8");

    const closeSource = read(
      "inngest/functions/epochs/close-reward-epoch.ts",
    );
    expect(closeSource).toMatch(/triggers:\s*\[\s*\{\s*cron:\s*["'][^"']+["']/);
    expect(closeSource).toMatch(/epochWorkers\.closeDueEpoch\s*\(/);
    expect(closeSource).toMatch(/createInngestEpochStepPort\s*\(/);

    const expireSource = read(
      "inngest/functions/epochs/expire-unclaimed-payouts.ts",
    );
    expect(expireSource).toMatch(
      /triggers:\s*\[\s*\{\s*cron:\s*["'][^"']+["']/,
    );
    expect(expireSource).toMatch(/epochWorkers\.expireUnclaimedPayouts\s*\(/);
    expect(expireSource).toMatch(/createInngestEpochStepPort\s*\(/);

    const routeSource = read("app/api/inngest/route.ts");
    expect(routeSource).toMatch(
      /functions:\s*\[[\s\S]*closeRewardEpoch[\s\S]*expireUnclaimedPayouts[\s\S]*\]/,
    );
  });
});
