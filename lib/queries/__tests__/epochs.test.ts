import { describe, expect, it, vi } from "vitest";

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
      account,
      pendingTrees: 0,
    });
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
