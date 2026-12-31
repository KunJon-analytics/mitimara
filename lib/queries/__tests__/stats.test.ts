import { describe, expect, it, vi } from "vitest";

import { buildPublicListingOrFilter } from "@/lib/queries/trees/shared";

import { querySiteStats } from "../stats";

function createStatsDb(overrides: Record<string, unknown> = {}) {
  return {
    user: { count: vi.fn().mockResolvedValue(12) },
    tree: {
      count: vi.fn().mockResolvedValue(0),
      groupBy: vi.fn().mockResolvedValue([]),
    },
    treeVerification: { count: vi.fn().mockResolvedValue(7) },
    milestoneVerification: { count: vi.fn().mockResolvedValue(5) },
    treeMilestone: { count: vi.fn().mockResolvedValue(0) },
    pot: { findMany: vi.fn().mockResolvedValue([]) },
    epochPayoutClaim: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { amountPi: 0 } }),
    },
    ...overrides,
  };
}

describe("querySiteStats", () => {
  it("combines legacy TreeVerification and v2 MilestoneVerification counts", async () => {
    const db = createStatsDb();

    const stats = await querySiteStats(db);

    expect(stats.totalVerifications).toBe(12);
    expect(db.treeVerification.count).toHaveBeenCalledTimes(1);
    expect(db.milestoneVerification.count).toHaveBeenCalledTimes(1);
  });

  it("computes treesSubmitted, treesPublicListed, and treesConfirmedPlanting with exact predicates", async () => {
    const treeCount = vi.fn((args?: unknown) => {
      const where = (
        args as { where?: Record<string, unknown> } | undefined
      )?.where;
      if (!where) return Promise.resolve(0);
      if (Array.isArray(where.OR)) return Promise.resolve(8);
      if (where.isAuthentic === true) return Promise.resolve(4);
      return Promise.resolve(15);
    });
    const db = createStatsDb({
      tree: {
        count: treeCount,
        groupBy: vi.fn().mockResolvedValue([]),
      },
    });

    const stats = await querySiteStats(db);

    expect(stats.treesSubmitted).toBe(15);
    expect(stats.treesPublicListed).toBe(8);
    expect(stats.treesConfirmedPlanting).toBe(4);
    expect(treeCount).toHaveBeenCalledWith({
      where: { archivedAt: null },
    });
    expect(treeCount).toHaveBeenCalledWith({
      where: { archivedAt: null, OR: buildPublicListingOrFilter() },
    });
    expect(treeCount).toHaveBeenCalledWith({
      where: {
        archivedAt: null,
        isAuthentic: true,
        status: { in: ["ESTABLISHED", "MATURED"] },
      },
    });
  });

  it("counts 90-day and 365-day survivors only when VERIFIED_AUTHENTIC on unarchived trees", async () => {
    const milestoneCount = vi.fn((args?: unknown) => {
      const stage = (
        args as { where?: { stage?: string } } | undefined
      )?.where?.stage;
      return Promise.resolve(stage === "SURVIVAL_90D" ? 3 : 1);
    });
    const db = createStatsDb({
      treeMilestone: { count: milestoneCount },
    });

    const stats = await querySiteStats(db);

    expect(stats.treesSurvived90d).toBe(3);
    expect(stats.treesSurvived365d).toBe(1);
    expect(milestoneCount).toHaveBeenCalledWith({
      where: {
        stage: "SURVIVAL_90D",
        status: "VERIFIED_AUTHENTIC",
        tree: { archivedAt: null },
      },
    });
    expect(milestoneCount).toHaveBeenCalledWith({
      where: {
        stage: "SURVIVAL_365D",
        status: "VERIFIED_AUTHENTIC",
        tree: { archivedAt: null },
      },
    });
  });

  it("counts distinct non-null countryCode values for active countries", async () => {
    const groupBy = vi
      .fn()
      .mockResolvedValue([{ countryCode: "NG" }, { countryCode: "KE" }]);
    const db = createStatsDb({
      tree: {
        count: vi.fn().mockResolvedValue(0),
        groupBy,
      },
    });

    const stats = await querySiteStats(db);

    expect(stats.activeCountries).toBe(2);
    expect(groupBy).toHaveBeenCalledWith({
      by: ["countryCode"],
      where: { archivedAt: null, countryCode: { not: null } },
    });
  });

  it("returns zero activeCountries when no tree has a country code", async () => {
    const db = createStatsDb({
      tree: {
        count: vi.fn().mockResolvedValue(0),
        groupBy: vi.fn().mockResolvedValue([]),
      },
    });

    const stats = await querySiteStats(db);

    expect(stats.activeCountries).toBe(0);
  });

  it("sums public open pots and folds reserved epoch claims into openPoolBalancePi and reservedClaimsPi", async () => {
    const pots = [
      { balance: 2, name: "Planter & Verifier", revenueFraction: 0.7 },
      { balance: 3.5, name: "Platform", revenueFraction: 0.2 },
    ];
    const aggregate = vi.fn().mockResolvedValue({ _sum: { amountPi: 1.75 } });
    const db = createStatsDb({
      pot: { findMany: vi.fn().mockResolvedValue(pots) },
      epochPayoutClaim: { aggregate },
    });

    const stats = await querySiteStats(db);

    expect(stats.openPoolBalancePi).toBeCloseTo(5.5);
    expect(stats.reservedClaimsPi).toBe(1.75);
    expect(stats.pots).toEqual(pots);
    expect(aggregate).toHaveBeenCalledWith({
      where: {
        status: "CLAIMABLE",
        expiresAt: { gt: expect.any(Date) },
      },
      _sum: { amountPi: true },
    });
  });

  it("tolerates minimal mocks that omit optional milestone, country, and claim delegates", async () => {
    const minimal = {
      user: { count: vi.fn().mockResolvedValue(1) },
      tree: { count: vi.fn().mockResolvedValue(2) },
      treeVerification: { count: vi.fn().mockResolvedValue(3) },
      pot: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const stats = await querySiteStats(minimal);

    expect(stats).toEqual({
      treesSubmitted: 2,
      treesPublicListed: 2,
      treesConfirmedPlanting: 2,
      treesSurvived90d: 0,
      treesSurvived365d: 0,
      totalVerifications: 3,
      registeredUsers: 1,
      openPoolBalancePi: 0,
      reservedClaimsPi: 0,
      activeCountries: 0,
      pots: [],
    });
  });

  it("returns a complete zero fallback when any database query rejects", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = createStatsDb({
      user: { count: vi.fn().mockRejectedValue(new Error("db down")) },
    });

    const stats = await querySiteStats(db);

    expect(stats).toEqual({
      treesSubmitted: 0,
      treesPublicListed: 0,
      treesConfirmedPlanting: 0,
      treesSurvived90d: 0,
      treesSurvived365d: 0,
      totalVerifications: 0,
      registeredUsers: 0,
      openPoolBalancePi: 0,
      reservedClaimsPi: 0,
      activeCountries: 0,
      pots: [],
    });
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
