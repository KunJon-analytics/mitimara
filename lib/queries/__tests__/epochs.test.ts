import { describe, expect, it, vi } from "vitest";

import { buildPendingBountyStageTreesWhere } from "@/lib/payments/rules";

import {
  queryActivePublicRewardEpoch,
  queryEpochRewardsSummaryData,
} from "../epochs";

describe("queryActivePublicRewardEpoch", () => {
  it("returns the active OPEN epoch or null when none exists", async () => {
    const epoch = {
      id: "epoch-1",
      epochNumber: 1,
      startsAt: new Date("2027-01-01T00:00:00.000Z"),
      endsAt: new Date("2027-01-29T00:00:00.000Z"),
      workBudgetPi: 25,
      policingBudgetPi: 5,
      referralBudgetPi: 1,
    };
    const findFirst = vi.fn().mockResolvedValue(epoch);
    const result = await queryActivePublicRewardEpoch({
      rewardEpoch: { findFirst },
    });
    expect(result).toEqual(epoch);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "OPEN" },
        orderBy: { epochNumber: "desc" },
      }),
    );

    const none = await queryActivePublicRewardEpoch({
      rewardEpoch: { findFirst: vi.fn().mockResolvedValue(null) },
    });
    expect(none).toBeNull();
  });

  it("returns null safely when the database query fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await queryActivePublicRewardEpoch({
      rewardEpoch: {
        findFirst: vi.fn().mockRejectedValue(new Error("db offline")),
      },
    });
    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("treats a missing RewardEpoch table as pre-Genesis null without logging", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const missingTable = Object.assign(new Error("table missing"), {
      code: "P2021",
    });
    const result = await queryActivePublicRewardEpoch({
      rewardEpoch: { findFirst: vi.fn().mockRejectedValue(missingTable) },
    });
    expect(result).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe("queryEpochRewardsSummaryData", () => {
  const account = {
    trustScore: 40,
    trustTier: "SEEDLING",
    points: 3,
    supporterUntil: null,
    freeAiRecsRemaining: 0,
    lastOperationalRefillAt: null,
  };

  it("loads caller epoch payout claims independently with epochNumber and newest-first ordering", async () => {
    const rawClaim = {
      id: "claim-1",
      epochId: "epoch-1",
      pool: "WORK",
      shares: 100,
      amountPi: 0.5,
      status: "CLAIMABLE",
      expiresAt: new Date("2027-03-01T00:00:00.000Z"),
      claimedAt: null,
      createdAt: new Date("2027-01-29T00:00:00.000Z"),
      epoch: { epochNumber: 1 },
    };
    const findClaims = vi.fn().mockResolvedValue([rawClaim]);
    const findTranches = vi.fn().mockResolvedValue([]);
    const result = await queryEpochRewardsSummaryData(
      {
        bountyTrancheReward: { findMany: findTranches },
        epochPayoutClaim: { findMany: findClaims },
        user: { findUnique: vi.fn().mockResolvedValue(account) },
        tree: { count: vi.fn().mockResolvedValue(2) },
      },
      "user-1",
    );

    expect(findClaims).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-1" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: expect.objectContaining({
          epoch: { select: { epochNumber: true } },
        }),
      }),
    );
    expect(findTranches).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "user-1" } }),
    );
    expect(result.epochClaims).toEqual([
      {
        id: "claim-1",
        epochId: "epoch-1",
        epochNumber: 1,
        pool: "WORK",
        shares: 100,
        amountPi: 0.5,
        status: "CLAIMABLE",
        expiresAt: new Date("2027-03-01T00:00:00.000Z"),
        claimedAt: null,
        createdAt: new Date("2027-01-29T00:00:00.000Z"),
      },
    ]);
    expect(result.account).toEqual(account);
    expect(result.pendingTrees).toBe(2);
  });

  it("attaches the best EPOCH_PAYOUT payment status and explorer link per claim", async () => {
    const expiredAt = new Date("2027-03-01T00:00:00.000Z");
    const createdAt = new Date("2027-01-29T00:00:00.000Z");
    const makeClaim = (id: string) => ({
      id,
      epochId: "epoch-1",
      pool: "WORK",
      shares: 100,
      amountPi: 0.5,
      status: "CLAIMED",
      expiresAt: expiredAt,
      claimedAt: createdAt,
      createdAt,
      epoch: { epochNumber: 1 },
    });
    const findPayments = vi.fn().mockResolvedValue([
      {
        purposeId: "claim-1",
        status: "CANCELLED",
        txId: "tx-cancelled",
      },
      { purposeId: "claim-1", status: "COMPLETED", txId: "tx-1" },
      {
        purposeId: "claim-1",
        status: "INITIALIZED",
        txId: "tx-initialized",
      },
      { purposeId: "claim-2", status: "CANCELLED", txId: null },
      { purposeId: "claim-2", status: "INITIALIZED", txId: "tx-2" },
      { purposeId: "claim-3", status: "CANCELLED", txId: null },
    ]);

    const result = await queryEpochRewardsSummaryData(
      {
        bountyTrancheReward: { findMany: vi.fn().mockResolvedValue([]) },
        epochPayoutClaim: {
          findMany: vi
            .fn()
            .mockResolvedValue([
              makeClaim("claim-1"),
              makeClaim("claim-2"),
              makeClaim("claim-3"),
              makeClaim("claim-4"),
            ]),
        },
        user: { findUnique: vi.fn().mockResolvedValue(account) },
        tree: { count: vi.fn().mockResolvedValue(0) },
        payment: { findMany: findPayments },
      },
      "user-1",
      "https://explorer.example/",
    );

    expect(findPayments).toHaveBeenCalledWith({
      where: {
        purposeId: {
          in: ["claim-1", "claim-2", "claim-3", "claim-4"],
        },
        type: "EPOCH_PAYOUT",
      },
      orderBy: [{ createdAt: "desc" }],
      select: { purposeId: true, status: true, txId: true },
    });
    expect(
      result.epochClaims.map((claim) => ({
        id: claim.id,
        paymentStatus: claim.paymentStatus,
        piTransactionLink: claim.piTransactionLink,
      })),
    ).toEqual([
      {
        id: "claim-1",
        paymentStatus: "COMPLETED",
        piTransactionLink: "https://explorer.example/tx/tx-1",
      },
      {
        id: "claim-2",
        paymentStatus: "INITIALIZED",
        piTransactionLink: null,
      },
      {
        id: "claim-3",
        paymentStatus: "CANCELLED",
        piTransactionLink: null,
      },
      {
        id: "claim-4",
        paymentStatus: null,
        piTransactionLink: null,
      },
    ]);
  });

  it("skips payment enrichment when no claim rows explain the payment query result", async () => {
    const findPayments = vi.fn();
    const result = await queryEpochRewardsSummaryData(
      {
        bountyTrancheReward: { findMany: vi.fn().mockResolvedValue([]) },
        epochPayoutClaim: { findMany: vi.fn().mockResolvedValue([]) },
        user: { findUnique: vi.fn().mockResolvedValue(account) },
        tree: { count: vi.fn().mockResolvedValue(0) },
        payment: { findMany: findPayments },
      },
      "user-1",
      "https://explorer.example/",
    );
    expect(findPayments).not.toHaveBeenCalled();
    expect(result.epochClaims).toEqual([]);
  });

  it("attaches pendingStageTrees only to distinct unlocked, unclaimed, unswept tranche pairs", async () => {
    const now = new Date("2027-02-01T12:00:00.000Z");
    const makeTranche = (
      overrides: Record<string, unknown> = {},
    ) => ({
      id: "tr-1",
      localBountyId: "bounty-1",
      userId: "user-1",
      stage: "PLANTING",
      treesPlanted: 2,
      treesVerified: 1,
      isClaimed: false,
      claimedAmount: null,
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      localBounty: {
        id: "bounty-1",
        title: "Riverside",
        endDate: new Date("2026-01-01T00:00:00.000Z"),
        totalBounty: 100,
        bountyClaimed: 10,
        mode: "SURVIVAL_ESCROW",
        paymentId: "payment-1",
        survival90SweptAt: null,
        survival365SweptAt: null,
        trancheRewards: [],
      },
      ...overrides,
    });
    const findTranches = vi.fn().mockResolvedValue([
      makeTranche({ id: "tr-1" }),
      makeTranche({ id: "tr-2" }),
      makeTranche({
        id: "tr-locked",
        stage: "SURVIVAL_365D",
      }),
      makeTranche({ id: "tr-claimed", isClaimed: true }),
      makeTranche({
        id: "tr-swept",
        stage: "SURVIVAL_90D",
        localBounty: {
          ...makeTranche().localBounty,
          survival90SweptAt: new Date("2027-01-15T00:00:00.000Z"),
        },
      }),
    ]);
    const groupBy = vi.fn().mockImplementation((args: unknown) => {
      const where = (
        args as { where?: { localBountyId?: { in?: string[] } } }
      ).where;
      const ids = where?.localBountyId?.in ?? [];
      return Promise.resolve(
        ids.map((localBountyId) => ({
          localBountyId,
          _count: { _all: localBountyId === "bounty-1" ? 2 : 4 },
        })),
      );
    });
    const count = vi.fn().mockResolvedValue(4);

    const result = await queryEpochRewardsSummaryData(
      {
        bountyTrancheReward: { findMany: findTranches },
        epochPayoutClaim: { findMany: vi.fn().mockResolvedValue([]) },
        user: { findUnique: vi.fn().mockResolvedValue(account) },
        tree: { count, groupBy },
      },
      "user-1",
      "",
      now,
    );

    expect(groupBy).toHaveBeenCalledTimes(1);
    const expectedWhere = {
      ...buildPendingBountyStageTreesWhere("bounty-1", "PLANTING", now),
    };
    delete (expectedWhere as Record<string, unknown>).localBountyId;
    expect(groupBy).toHaveBeenCalledWith({
      by: ["localBountyId"],
      where: {
        ...expectedWhere,
        localBountyId: { in: ["bounty-1"] },
      },
      _count: { _all: true },
    });
    expect(count).toHaveBeenCalledTimes(1);
    expect(result.pendingTrees).toBe(4);
    expect(
      result.trancheRewards.map((row) => ({
        id: row.id,
        pendingStageTrees: row.pendingStageTrees,
      })),
    ).toEqual([
      { id: "tr-1", pendingStageTrees: 2 },
      { id: "tr-2", pendingStageTrees: 2 },
      { id: "tr-locked", pendingStageTrees: 0 },
      { id: "tr-claimed", pendingStageTrees: 0 },
      { id: "tr-swept", pendingStageTrees: 0 },
    ]);
  });

  it("batches pendingStageTrees into one groupBy per stage across multiple bounties and falls back to count when groupBy is unavailable", async () => {
    const now = new Date("2027-02-01T12:00:00.000Z");
    const makeTranche = (id: string, localBountyId: string) => ({
      id,
      localBountyId,
      userId: "user-1",
      stage: "PLANTING",
      treesPlanted: 1,
      treesVerified: 1,
      isClaimed: false,
      claimedAmount: null,
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      localBounty: {
        id: localBountyId,
        title: localBountyId,
        endDate: new Date("2026-01-01T00:00:00.000Z"),
        totalBounty: 100,
        bountyClaimed: 10,
        mode: "SURVIVAL_ESCROW",
        paymentId: `pay-${localBountyId}`,
        survival90SweptAt: null,
        survival365SweptAt: null,
        trancheRewards: [],
      },
    });
    const tranches = [makeTranche("t1", "bounty-1"), makeTranche("t2", "bounty-2")];
    const groupBy = vi.fn().mockResolvedValue([
      { localBountyId: "bounty-1", _count: { _all: 3 } },
      { localBountyId: "bounty-2", _count: { _all: 5 } },
    ]);
    const count = vi.fn().mockResolvedValue(0);

    const batched = await queryEpochRewardsSummaryData(
      {
        bountyTrancheReward: { findMany: vi.fn().mockResolvedValue(tranches) },
        epochPayoutClaim: { findMany: vi.fn().mockResolvedValue([]) },
        user: { findUnique: vi.fn().mockResolvedValue(account) },
        tree: { count, groupBy },
      },
      "user-1",
      "",
      now,
    );

    expect(groupBy).toHaveBeenCalledTimes(1);
    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ["localBountyId"],
        where: expect.objectContaining({
          localBountyId: { in: ["bounty-1", "bounty-2"] },
        }),
        _count: { _all: true },
      }),
    );
    expect(
      batched.trancheRewards.map((row) => [row.id, row.pendingStageTrees]),
    ).toEqual([
      ["t1", 3],
      ["t2", 5],
    ]);

    count.mockImplementation((args: unknown) => {
      const where = (args as { where?: { localBountyId?: string } }).where;
      return Promise.resolve(where?.localBountyId === "bounty-1" ? 3 : 5);
    });
    const fallback = await queryEpochRewardsSummaryData(
      {
        bountyTrancheReward: { findMany: vi.fn().mockResolvedValue(tranches) },
        epochPayoutClaim: { findMany: vi.fn().mockResolvedValue([]) },
        user: { findUnique: vi.fn().mockResolvedValue(account) },
        tree: { count },
      },
      "user-1",
      "",
      now,
    );
    expect(fallback.trancheRewards.map((row) => row.pendingStageTrees)).toEqual([
      3, 5,
    ]);
  });

  it("returns empty epochClaims and trancheRewards on P2021 missing tables while keeping account", async () => {
    const missingTable = Object.assign(new Error("table missing"), {
      code: "P2021",
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await queryEpochRewardsSummaryData(
      {
        bountyTrancheReward: {
          findMany: vi.fn().mockRejectedValue(missingTable),
        },
        epochPayoutClaim: {
          findMany: vi.fn().mockRejectedValue(missingTable),
        },
        user: { findUnique: vi.fn().mockResolvedValue(account) },
        tree: { count: vi.fn().mockResolvedValue(0) },
      },
      "user-1",
    );

    expect(result).toEqual({
      trancheRewards: [],
      epochClaims: [],
      adoptionRewards: [],
      account,
      pendingTrees: 0,
    });
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
