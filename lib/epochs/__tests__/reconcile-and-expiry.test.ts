import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { localBountyLogicConfig } from "@/config/rules";
import { createPrismaEpochStore } from "@/lib/epochs/adapters";
import { EPOCH_POOL_POT_NAME } from "@/lib/epochs/core";
import {
  createEpochTestHarness,
  createSimulatedEpochStepPort,
  type InMemoryEpochStoreSeed,
} from "@/lib/epochs/testing";
import { epochStepId } from "@/lib/epochs/workers";
import { floorToStroops } from "@/lib/payments/rules";

const NOW = new Date("2027-02-15T12:00:00.000Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const EPOCH_START = new Date("2027-01-04T00:00:00.000Z");
const EPOCH_END = new Date("2027-02-01T00:00:00.000Z");

function settledEpochSeed(): InMemoryEpochStoreSeed["epochs"] {
  return [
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
  ];
}

describe("expireUnclaimedPayouts pagination and completed reconciliation", () => {
  it("paginates past more than 100 INITIALIZED-blocked claims and expires unblocked overdue claims behind them", async () => {
    const blockedCount = 130;
    const base = new Date(NOW.getTime() - 10 * DAY).getTime();
    const blockedClaims = Array.from({ length: blockedCount }, (_, index) => {
      const suffix = String(index + 1).padStart(3, "0");
      return {
        id: `blocked-${suffix}`,
        epochId: "epoch-1",
        userId: `blocked-user-${suffix}`,
        pool: "WORK" as const,
        amountPi: 0.01,
        status: "CLAIMABLE" as const,
        expiresAt: new Date(base + index),
      };
    });
    const seed: InMemoryEpochStoreSeed = {
      epochs: settledEpochSeed(),
      claims: [
        ...blockedClaims,
        {
          id: "open-work",
          epochId: "epoch-1",
          userId: "open-user-1",
          pool: "WORK",
          amountPi: 0.25,
          status: "CLAIMABLE",
          expiresAt: new Date(base + 10_000),
        },
        {
          id: "open-policing",
          epochId: "epoch-1",
          userId: "open-user-2",
          pool: "POLICING",
          amountPi: 0.5,
          status: "CLAIMABLE",
          expiresAt: new Date(base + 10_001),
        },
      ],
      payments: blockedClaims.map((claim, index) => ({
        id: `blocked-payment-${index + 1}`,
        type: "EPOCH_PAYOUT",
        purposeId: claim.id,
        status: "INITIALIZED" as const,
      })),
      pots: { WORK: 1, POLICING: 2, REFERRAL: 3 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });

    const result = await harness.workers.expireUnclaimedPayouts(
      createSimulatedEpochStepPort(),
    );

    expect(result).toEqual({
      expiredCount: 2,
      returnedPi: { WORK: 0.25, POLICING: 0.5, REFERRAL: 0 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(1.25);
    expect(harness.store.getPotBalance("POLICING")).toBe(2.5);
    expect(harness.store.getPotBalance("REFERRAL")).toBe(3);
    expect(harness.store.getClaim("open-work")?.status).toBe("EXPIRED");
    expect(harness.store.getClaim("open-policing")?.status).toBe("EXPIRED");
    for (const claim of blockedClaims) {
      expect(harness.store.getClaim(claim.id)?.status).toBe("CLAIMABLE");
    }
  });

  it("reconciles overdue CLAIMABLE rows with a COMPLETED payment to CLAIMED with zero Pi returned", async () => {
    const completedAt = new Date(NOW.getTime() - 2 * DAY);
    const seed: InMemoryEpochStoreSeed = {
      epochs: settledEpochSeed(),
      claims: [
        {
          id: "claim-completed",
          epochId: "epoch-1",
          userId: "user-1",
          pool: "WORK",
          amountPi: 0.75,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - DAY),
        },
        {
          id: "claim-initialized",
          epochId: "epoch-1",
          userId: "user-2",
          pool: "WORK",
          amountPi: 0.5,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - 2 * DAY),
        },
        {
          id: "claim-unblocked",
          epochId: "epoch-1",
          userId: "user-3",
          pool: "WORK",
          amountPi: 0.25,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - 3 * DAY),
        },
      ],
      payments: [
        {
          id: "completed-payment",
          type: "EPOCH_PAYOUT",
          purposeId: "claim-completed",
          status: "COMPLETED",
          updatedAt: completedAt,
        },
        {
          id: "initialized-payment",
          type: "EPOCH_PAYOUT",
          purposeId: "claim-initialized",
          status: "INITIALIZED",
        },
      ],
      pots: { WORK: 5, POLICING: 0, REFERRAL: 0 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });

    const result = await harness.workers.expireUnclaimedPayouts(
      createSimulatedEpochStepPort(),
    );

    expect(result).toEqual({
      expiredCount: 1,
      returnedPi: { WORK: 0.25, POLICING: 0, REFERRAL: 0 },
    });
    expect(harness.store.getPotBalance("WORK")).toBe(5.25);
    expect(harness.store.getClaim("claim-completed")).toMatchObject({
      status: "CLAIMED",
      claimedAt: completedAt,
    });
    expect(harness.store.getClaim("claim-initialized")?.status).toBe(
      "CLAIMABLE",
    );
    expect(harness.store.getClaim("claim-unblocked")?.status).toBe("EXPIRED");
  });
});

describe("reconcileStrandedClaims (in-memory)", () => {
  it("respects the 15m grace, reverts/expires stranded CLAIMED rows, reconciles completed CLAIMABLE rows, and ignores active payments", async () => {
    const completedPaymentAt = new Date(NOW.getTime() - 5 * MINUTE);
    const seed: InMemoryEpochStoreSeed = {
      epochs: settledEpochSeed(),
      claims: [
        {
          id: "within-grace",
          epochId: "epoch-1",
          userId: "user-1",
          pool: "WORK",
          amountPi: 1,
          status: "CLAIMED",
          expiresAt: new Date(NOW.getTime() + DAY),
          claimedAt: new Date(NOW.getTime() - 10 * MINUTE),
        },
        {
          id: "past-grace-unexpired",
          epochId: "epoch-1",
          userId: "user-2",
          pool: "WORK",
          amountPi: 1,
          status: "CLAIMED",
          expiresAt: new Date(NOW.getTime() + DAY),
          claimedAt: new Date(NOW.getTime() - 20 * MINUTE),
        },
        {
          id: "past-grace-expired",
          epochId: "epoch-1",
          userId: "user-3",
          pool: "WORK",
          amountPi: 1.5,
          status: "CLAIMED",
          expiresAt: new Date(NOW.getTime() - 5 * MINUTE),
          claimedAt: new Date(NOW.getTime() - 30 * MINUTE),
        },
        {
          id: "claimed-initialized",
          epochId: "epoch-1",
          userId: "user-4",
          pool: "POLICING",
          amountPi: 2,
          status: "CLAIMED",
          expiresAt: new Date(NOW.getTime() + DAY),
          claimedAt: new Date(NOW.getTime() - 30 * MINUTE),
        },
        {
          id: "claimed-completed",
          epochId: "epoch-1",
          userId: "user-5",
          pool: "POLICING",
          amountPi: 2,
          status: "CLAIMED",
          expiresAt: new Date(NOW.getTime() + DAY),
          claimedAt: new Date(NOW.getTime() - 30 * MINUTE),
        },
        {
          id: "claimable-completed",
          epochId: "epoch-1",
          userId: "user-6",
          pool: "POLICING",
          amountPi: 0.5,
          status: "CLAIMABLE",
          expiresAt: new Date(NOW.getTime() - DAY),
        },
      ],
      payments: [
        {
          id: "pay-initialized",
          type: "EPOCH_PAYOUT",
          purposeId: "claimed-initialized",
          status: "INITIALIZED",
        },
        {
          id: "pay-completed-claimed",
          type: "EPOCH_PAYOUT",
          purposeId: "claimed-completed",
          status: "COMPLETED",
        },
        {
          id: "pay-completed-claimable",
          type: "EPOCH_PAYOUT",
          purposeId: "claimable-completed",
          status: "COMPLETED",
          updatedAt: completedPaymentAt,
        },
      ],
      pots: { WORK: 10, POLICING: 20, REFERRAL: 30 },
    };
    const harness = createEpochTestHarness({ seed, now: NOW });
    const steps = createSimulatedEpochStepPort();

    const result = await harness.workers.reconcileStrandedClaims(steps);

    expect(result).toEqual({
      epochClaimsReconciledCompleted: 1,
      epochClaimsRevertedClaimable: 1,
      epochClaimsExpired: 1,
      returnedPi: { WORK: 1.5, POLICING: 0, REFERRAL: 0 },
      bountyTranchesRestored: 0,
      bountyQuickClaimsRestored: 0,
    });
    expect(steps.runCounts[epochStepId.reconcileStrandedClaims]).toBe(1);

    expect(harness.store.getClaim("within-grace")).toMatchObject({
      status: "CLAIMED",
      claimedAt: new Date(NOW.getTime() - 10 * MINUTE),
    });
    expect(harness.store.getClaim("past-grace-unexpired")).toMatchObject({
      status: "CLAIMABLE",
      claimedAt: null,
    });
    expect(harness.store.getClaim("past-grace-expired")?.status).toBe(
      "EXPIRED",
    );
    expect(harness.store.getClaim("claimed-initialized")?.status).toBe(
      "CLAIMED",
    );
    expect(harness.store.getClaim("claimed-completed")?.status).toBe(
      "CLAIMED",
    );
    expect(harness.store.getClaim("claimable-completed")).toMatchObject({
      status: "CLAIMED",
      claimedAt: completedPaymentAt,
    });
    expect(harness.store.getPotBalance("WORK")).toBe(11.5);
    expect(harness.store.getPotBalance("POLICING")).toBe(20);
    expect(harness.store.getPotBalance("REFERRAL")).toBe(30);

    const retry = await harness.workers.reconcileStrandedClaims(
      createSimulatedEpochStepPort(),
    );
    expect(retry).toEqual({
      epochClaimsReconciledCompleted: 0,
      epochClaimsRevertedClaimable: 0,
      epochClaimsExpired: 0,
      returnedPi: { WORK: 0, POLICING: 0, REFERRAL: 0 },
      bountyTranchesRestored: 0,
      bountyQuickClaimsRestored: 0,
    });
    expect(harness.store.getPotBalance("WORK")).toBe(11.5);
  });

  it("restores stranded BountyTrancheReward and ParticipantReward rows and clamps bountyClaimed at the tax floor", async () => {
    const cutoffPast = new Date(NOW.getTime() - 20 * MINUTE);
    const taxFloor = floorToStroops(
      100 * localBountyLogicConfig.tax,
    );
    const seed: InMemoryEpochStoreSeed = {
      epochs: settledEpochSeed(),
      claims: [],
      bounties: [
        { id: "bounty-1", totalBounty: 100, bountyClaimed: 25 },
        { id: "bounty-2", totalBounty: 100, bountyClaimed: 25 },
        { id: "bounty-3", totalBounty: 100, bountyClaimed: 25 },
      ],
      bountyTranches: [
        {
          id: "tranche-1",
          localBountyId: "bounty-1",
          isClaimed: true,
          claimedAmount: 20,
          updatedAt: cutoffPast,
        },
        {
          id: "tranche-paid",
          localBountyId: "bounty-3",
          isClaimed: true,
          claimedAmount: 20,
          updatedAt: cutoffPast,
        },
      ],
      bountyQuickClaims: [
        {
          id: "quick-1",
          localBountyId: "bounty-2",
          isClaimed: true,
          claimedAmount: 5,
          updatedAt: cutoffPast,
        },
        {
          id: "quick-paid",
          localBountyId: "bounty-3",
          isClaimed: true,
          claimedAmount: 4,
          updatedAt: cutoffPast,
        },
        {
          id: "quick-within-grace",
          localBountyId: "bounty-3",
          isClaimed: true,
          claimedAmount: 3,
          updatedAt: new Date(NOW.getTime() - 5 * MINUTE),
        },
      ],
      payments: [
        {
          id: "pay-tranche-paid",
          type: "CLAIM_REWARD",
          purposeId: "tranche-paid",
          status: "COMPLETED",
        },
        {
          id: "pay-quick-paid",
          type: "CLAIM_REWARD",
          purposeId: "quick-paid",
          status: "INITIALIZED",
        },
      ],
    };
    const harness = createEpochTestHarness({ seed, now: NOW });

    const result = await harness.workers.reconcileStrandedClaims(
      createSimulatedEpochStepPort(),
    );

    expect(result).toEqual({
      epochClaimsReconciledCompleted: 0,
      epochClaimsRevertedClaimable: 0,
      epochClaimsExpired: 0,
      returnedPi: { WORK: 0, POLICING: 0, REFERRAL: 0 },
      bountyTranchesRestored: 1,
      bountyQuickClaimsRestored: 1,
    });
    expect(harness.store.bountyTranches.get("tranche-1")).toMatchObject({
      isClaimed: false,
      claimedAmount: null,
    });
    expect(harness.store.bountyQuickClaims.get("quick-1")).toMatchObject({
      isClaimed: false,
      claimedAmount: null,
    });
    expect(harness.store.bountyTranches.get("tranche-paid")).toMatchObject({
      isClaimed: true,
      claimedAmount: 20,
    });
    expect(harness.store.bountyQuickClaims.get("quick-paid")).toMatchObject({
      isClaimed: true,
      claimedAmount: 4,
    });
    expect(
      harness.store.bountyQuickClaims.get("quick-within-grace"),
    ).toMatchObject({
      isClaimed: true,
      claimedAmount: 3,
    });
    expect(harness.store.bounties.get("bounty-1")?.bountyClaimed).toBe(
      taxFloor,
    );
    expect(harness.store.bounties.get("bounty-2")?.bountyClaimed).toBe(20);
    expect(harness.store.bounties.get("bounty-3")?.bountyClaimed).toBe(25);
  });
});

function mockAsync<T>(fallback: T) {
  return vi.fn(async (...args: unknown[]): Promise<T> => {
    void args;
    return fallback;
  });
}

function createEpochFakePrisma() {
  const delegates = {
    epochPayoutClaim: {
      findMany: mockAsync<unknown[]>([]),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    payment: {
      findMany: mockAsync<unknown[]>([]),
      findFirst: mockAsync<unknown>(null),
    },
    pot: {
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    localBounty: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    bountyTrancheReward: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    participantReward: {
      findUnique: mockAsync<unknown>(null),
      updateMany: mockAsync<{ count: number }>({ count: 1 }),
    },
    $queryRaw: mockAsync<unknown[]>([]),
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

describe("createPrismaEpochStore adapter queries", () => {
  it("expireUnclaimedPayouts paginates with a composite cursor, reconciles COMPLETED to CLAIMED, and skips INITIALIZED blockers", async () => {
    const prisma = createEpochFakePrisma();
    const blockedExpiry = new Date(NOW.getTime() - 2 * HOUR);
    const completedExpiry = new Date(NOW.getTime() - HOUR);
    const completedAt = new Date(NOW.getTime() - 30 * MINUTE);
    const thirdExpiry = new Date(NOW.getTime() - 10 * MINUTE);

    prisma.epochPayoutClaim.findMany
      .mockResolvedValueOnce([
        {
          id: "blocked-1",
          pool: "WORK",
          amountPi: 0.1,
          expiresAt: blockedExpiry,
        },
        {
          id: "completed-1",
          pool: "POLICING",
          amountPi: 0.2,
          expiresAt: completedExpiry,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "expire-1",
          pool: "REFERRAL",
          amountPi: 0.3,
          expiresAt: thirdExpiry,
        },
      ]);
    prisma.payment.findMany
      .mockResolvedValueOnce([
        {
          purposeId: "blocked-1",
          status: "INITIALIZED",
          updatedAt: completedAt,
        },
        {
          purposeId: "completed-1",
          status: "COMPLETED",
          updatedAt: completedAt,
        },
      ])
      .mockResolvedValueOnce([]);

    const stores = createPrismaEpochStore(
      prisma as unknown as PrismaClient,
    );
    const result = await stores.expireUnclaimedPayouts(NOW, 2);

    expect(result).toEqual({
      expiredCount: 1,
      returnedPi: { WORK: 0, POLICING: 0, REFERRAL: 0.3 },
    });
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.transactionCalls[0]).toEqual({
      isolationLevel: "Serializable",
    });
    expect(prisma.epochPayoutClaim.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.epochPayoutClaim.findMany.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        where: { status: "CLAIMABLE", expiresAt: { lte: NOW } },
        orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
        take: 2,
      }),
    );
    expect(prisma.epochPayoutClaim.findMany.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        where: {
          status: "CLAIMABLE",
          expiresAt: { lte: NOW },
          OR: [
            { expiresAt: { gt: completedExpiry } },
            { expiresAt: completedExpiry, id: { gt: "completed-1" } },
          ],
        },
        orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
        take: 2,
      }),
    );
    expect(prisma.payment.findMany.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        where: {
          type: "EPOCH_PAYOUT",
          purposeId: { in: ["blocked-1", "completed-1"] },
          status: { not: "CANCELLED" },
        },
        select: { purposeId: true, status: true, updatedAt: true },
      }),
    );

    const claimUpdates = prisma.epochPayoutClaim.updateMany.mock.calls.map(
      (call) => call[0],
    );
    expect(claimUpdates).toContainEqual({
      where: { id: "completed-1", status: "CLAIMABLE", expiresAt: { lte: NOW } },
      data: { status: "CLAIMED", claimedAt: completedAt },
    });
    expect(claimUpdates).toContainEqual({
      where: { id: "expire-1", status: "CLAIMABLE", expiresAt: { lte: NOW } },
      data: { status: "EXPIRED" },
    });
    expect(
      claimUpdates.some(
        (args) =>
          (args as { where?: { id?: string } })?.where?.id === "blocked-1",
      ),
    ).toBe(false);
    expect(prisma.pot.updateMany).toHaveBeenCalledWith({
      where: { name: EPOCH_POOL_POT_NAME.REFERRAL },
      data: { balance: { increment: 0.3 } },
    });
  });

  it("reconcileStrandedClaims re-checks payments inside Serializable transactions and applies all four guards", async () => {
    const prisma = createEpochFakePrisma();
    const old = new Date(NOW.getTime() - 20 * MINUTE);
    const cutoff = new Date(NOW.getTime() - 15 * MINUTE);
    const completedAt = new Date(NOW.getTime() - 25 * MINUTE);
    const futureExpiry = new Date(NOW.getTime() + DAY);
    const pastExpiry = new Date(NOW.getTime() - 10 * MINUTE);

    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: "claim-completed", paidAt: completedAt }])
      .mockResolvedValueOnce([
        { id: "claim-revert", expiresAt: futureExpiry, pool: "WORK", amountPi: 1.25 },
        { id: "claim-expire", expiresAt: pastExpiry, pool: "POLICING", amountPi: 2 },
        { id: "claim-active", expiresAt: futureExpiry, pool: "REFERRAL", amountPi: 0.5 },
      ])
      .mockResolvedValueOnce([{ id: "tranche-1" }])
      .mockResolvedValueOnce([{ id: "quick-1" }]);

    prisma.payment.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ paymentId: "pay-active" })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    prisma.bountyTrancheReward.findUnique.mockResolvedValueOnce({
      id: "tranche-1",
      localBountyId: "bounty-1",
      isClaimed: true,
      claimedAmount: 20,
      updatedAt: old,
    });
    prisma.participantReward.findUnique.mockResolvedValueOnce({
      id: "quick-1",
      localBountyId: "bounty-2",
      isClaimed: true,
      claimedAmount: 5,
      updatedAt: old,
    });
    prisma.localBounty.findUnique
      .mockResolvedValueOnce({ totalBounty: 100, bountyClaimed: 25 })
      .mockResolvedValueOnce({ totalBounty: 100, bountyClaimed: 25 });

    const stores = createPrismaEpochStore(
      prisma as unknown as PrismaClient,
    );
    const result = await stores.reconcileStrandedClaims(NOW, 15, 100);

    expect(result).toEqual({
      epochClaimsReconciledCompleted: 1,
      epochClaimsRevertedClaimable: 1,
      epochClaimsExpired: 1,
      returnedPi: { WORK: 0, POLICING: 2, REFERRAL: 0 },
      bountyTranchesRestored: 1,
      bountyQuickClaimsRestored: 1,
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(4);
    const rawSql = prisma.$queryRaw.mock.calls.map((call) =>
      (call[0] as readonly string[]).join(" "),
    );
    expect(rawSql[0]).toContain('"EpochPayoutClaim"');
    expect(rawSql[0]).toContain("'COMPLETED'");
    expect(rawSql[1]).toContain("NOT EXISTS");
    expect(rawSql[1]).toContain("'EPOCH_PAYOUT'");
    expect(rawSql[2]).toContain('"BountyTrancheReward"');
    expect(rawSql[2]).toContain("NOT EXISTS");
    expect(rawSql[3]).toContain('"ParticipantReward"');
    expect(rawSql[3]).toContain("NOT EXISTS");

    expect(prisma.$transaction).toHaveBeenCalledTimes(6);
    for (const options of prisma.transactionCalls) {
      expect(options).toEqual({ isolationLevel: "Serializable" });
    }

    expect(prisma.payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          type: "EPOCH_PAYOUT",
          purposeId: "claim-revert",
          status: { not: "CANCELLED" },
        },
        select: { paymentId: true },
      }),
    );
    expect(prisma.epochPayoutClaim.updateMany).toHaveBeenCalledWith({
      where: { id: "claim-completed", status: "CLAIMABLE" },
      data: { status: "CLAIMED", claimedAt: completedAt },
    });
    expect(prisma.epochPayoutClaim.updateMany).toHaveBeenCalledWith({
      where: {
        id: "claim-revert",
        status: "CLAIMED",
        claimedAt: { lte: cutoff },
      },
      data: { status: "CLAIMABLE", claimedAt: null },
    });
    expect(prisma.epochPayoutClaim.updateMany).toHaveBeenCalledWith({
      where: {
        id: "claim-expire",
        status: "CLAIMED",
        claimedAt: { lte: cutoff },
      },
      data: { status: "EXPIRED" },
    });
    expect(prisma.epochPayoutClaim.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: "claim-active" }) }),
    );
    expect(prisma.pot.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.pot.updateMany).toHaveBeenCalledWith({
      where: { name: EPOCH_POOL_POT_NAME.POLICING },
      data: { balance: { increment: 2 } },
    });

    expect(prisma.bountyTrancheReward.updateMany).toHaveBeenCalledWith({
      where: {
        id: "tranche-1",
        isClaimed: true,
        claimedAmount: { not: null },
        updatedAt: { lte: cutoff },
      },
      data: { isClaimed: false, claimedAmount: null },
    });
    expect(prisma.participantReward.updateMany).toHaveBeenCalledWith({
      where: {
        id: "quick-1",
        isClaimed: true,
        claimedAmount: { not: null },
        updatedAt: { lte: cutoff },
      },
      data: { isClaimed: false, claimedAmount: null },
    });
    expect(prisma.localBounty.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "bounty-1" },
      data: { bountyClaimed: 10 },
    });
    expect(prisma.localBounty.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: "bounty-2" },
      data: { bountyClaimed: 20 },
    });
  });
});

describe("stranded-claim reconciliation cron wiring", () => {
  it("registers the reconcile-stranded-claims Inngest function and route entry", () => {
    const read = (relativePath: string) =>
      readFileSync(join(process.cwd(), relativePath), "utf8");

    const reconcileSource = read(
      "inngest/functions/epochs/reconcile-stranded-claims.ts",
    );
    expect(reconcileSource).toContain('id: "epochs/stranded-claims.reconcile"');
    expect(reconcileSource).toContain('cron: "30 */2 * * *"');
    expect(reconcileSource).toMatch(
      /epochWorkers\.reconcileStrandedClaims\s*\(/,
    );
    expect(reconcileSource).toMatch(/createInngestEpochStepPort\s*\(/);

    const routeSource = read("app/api/inngest/route.ts");
    expect(routeSource).toMatch(
      /import\s*\{\s*reconcileStrandedClaims\s*\}\s*from\s*"@\/inngest\/functions\/epochs\/reconcile-stranded-claims"/,
    );
    expect(routeSource).toMatch(/reconcileStrandedClaims,/);
  });
});
