import { describe, expect, it, vi } from "vitest";

import { EDITABLE_TREE_STATUSES } from "@/lib/trees/rules";
import {
  BOUNTY_CARD_SELECT,
  queryActiveBountyContests,
  queryActiveContest,
  queryBountiesByCreator,
  queryBountyHuntById,
  queryOpenBountyContests,
} from "@/lib/queries/bounties";
import {
  queryReferralLeaderboard,
  queryReferrer,
  queryUserProfile,
  queryUserRewardsSummary,
} from "@/lib/queries/profile";
import { queryParticipantRewardDetail, queryCompletedTreeRecommendation, queryExchangeDetails } from "@/lib/queries/rewards";
import { queryReportDetails, queryUserForAdmin } from "@/lib/queries/reports";
import { PUBLIC_OPEN_POT_WHERE, PUBLIC_POT_SELECT, queryPublicOpenPots, querySiteStats } from "@/lib/queries/stats";
import {
  queryNearbyTree,
  queryTreeById,
  queryTreeCode,
  queryTreeForReport,
  queryTrees,
  queryTreesAwaitingVerification,
} from "@/lib/queries/trees";

function createFakeDb() {
  return {
    tree: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
    },
    treeVerification: {
      findFirst: vi.fn(),
      count: vi.fn(),
    },
    localBounty: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    pot: {
      findMany: vi.fn(),
    },
    pointsForPiExchange: {
      findUnique: vi.fn(),
    },
    payment: {
      findFirst: vi.fn(),
    },
    participantReward: {
      findUnique: vi.fn(),
    },
    treeRecommendation: {
      findUnique: vi.fn(),
    },
    treeReport: {
      findUnique: vi.fn(),
    },
  };
}

function lastArgs(mock: ReturnType<typeof vi.fn>) {
  return mock.mock.calls[mock.mock.calls.length - 1][0];
}

describe("queryTrees", () => {
  it("selects map fields without verifications and maps status filters", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([]);

    await queryTrees(db, { status: "VERIFYING", sortBy: "newest" });
    let args = lastArgs(db.tree.findMany);
    expect(args.where).toEqual({
      archivedAt: null,
      status: { in: ["LISTED", "VERIFYING"] },
    });
    expect(args.select).toMatchObject({
      id: true,
      latitude: true,
      longitude: true,
      status: true,
      isAuthentic: true,
      createdAt: true,
      planter: { select: { username: true } },
    });
    expect(args.select).not.toHaveProperty("verifications");
    expect(args.orderBy).toEqual({ createdAt: "desc" });

    await queryTrees(db, { status: "MATURED" });
    args = lastArgs(db.tree.findMany);
    expect(args.where).toEqual({
      archivedAt: null,
      status: "MATURED",
      isAuthentic: true,
    });
  });

  it("applies a bounding box at (0, 0) and sorts by distance", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([
      { id: "far", latitude: 1, longitude: 0 },
      { id: "near", latitude: 0.001, longitude: 0 },
    ]);

    const result = await queryTrees(db, {
      latitude: 0,
      longitude: 0,
      radius: 10,
      sortBy: "distance",
    });
    const args = lastArgs(db.tree.findMany);

    expect(args.where.latitude).toEqual({
      gte: expect.any(Number),
      lte: expect.any(Number),
    });
    expect(args.where.longitude).toEqual({
      gte: expect.any(Number),
      lte: expect.any(Number),
    });
    expect(args.orderBy).toBeUndefined();
    expect(result.map((tree) => tree.id)).toEqual(["near"]);
    expect(result[0].distance).toEqual(expect.any(Number));
  });

  it("returns [] without querying when valid coordinates have negative or NaN radius", async () => {
    const db = createFakeDb();

    await expect(
      queryTrees(db, { latitude: 0, longitude: 0, radius: -1 }),
    ).resolves.toEqual([]);
    await expect(
      queryTrees(db, { latitude: 0, longitude: 0, radius: NaN }),
    ).resolves.toEqual([]);
    expect(db.tree.findMany).not.toHaveBeenCalled();
  });
});

describe("queryNearbyTree", () => {
  it("returns null without querying for invalid coordinates", async () => {
    const db = createFakeDb();

    expect(await queryNearbyTree(db, "u1", NaN, 0)).toBeNull();
    expect(db.tree.findMany).not.toHaveBeenCalled();
  });

  it("filters nearby candidates and returns the first FIFO match", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([
      { id: "far", latitude: 1, longitude: 0 },
      { id: "near", latitude: 0, longitude: 0 },
    ]);

    const result = await queryNearbyTree(db, "u1", 0, 0);
    const args = lastArgs(db.tree.findMany);

    expect(result?.id).toBe("near");
    expect(args.where).toMatchObject({
      archivedAt: null,
      planterId: { not: "u1" },
      verifications: { none: { verifierId: "u1" } },
      status: { in: ["LISTED", "VERIFYING"] },
    });
    expect(args.where.latitude).toEqual({
      gte: expect.any(Number),
      lte: expect.any(Number),
    });
    expect(args.orderBy).toEqual({ createdAt: "asc" });
  });

  it("catches rejected queries and returns null", async () => {
    const db = createFakeDb();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.tree.findMany.mockRejectedValue(new Error("boom"));

    expect(await queryNearbyTree(db, "u1", 0, 0)).toBeNull();
    errorSpy.mockRestore();
  });
});

describe("tree single and list queries", () => {
  it("queryTreeById filters by id and archivedAt", async () => {
    const db = createFakeDb();
    db.tree.findUnique.mockResolvedValue({ id: "t1" });

    await expect(queryTreeById(db, "t1")).resolves.toEqual({ id: "t1" });
    expect(lastArgs(db.tree.findUnique).where).toEqual({
      id: "t1",
      archivedAt: null,
    });
  });

  it("queryTreesAwaitingVerification filters archived and editable statuses", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([]);

    await queryTreesAwaitingVerification(db, "u1");
    const args = lastArgs(db.tree.findMany);

    expect(args.where).toMatchObject({
      planterId: "u1",
      archivedAt: null,
    });
    expect(args.where.OR).toEqual(
      expect.arrayContaining([
        { status: { in: [...EDITABLE_TREE_STATUSES] } },
        { status: "MATURED", isAuthentic: false },
      ]),
    );
    expect(args.orderBy).toEqual({ updatedAt: "desc" });
  });

  it("queryTreeForReport filters matured trees and catches rejections", async () => {
    const db = createFakeDb();
    db.tree.findUnique.mockResolvedValue({ id: "t1" });

    await queryTreeForReport(db, "t1");
    expect(lastArgs(db.tree.findUnique).where).toEqual({
      id: "t1",
      status: "MATURED",
      archivedAt: null,
    });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.tree.findUnique.mockRejectedValue(new Error("boom"));
    expect(await queryTreeForReport(db, "t1")).toBeNull();
    errorSpy.mockRestore();
  });

  it("queryTreeCode returns null on empty input and filters by planter/archive", async () => {
    const db = createFakeDb();
    db.tree.findFirst.mockResolvedValue({ code: "abc" });

    expect(await queryTreeCode(db, "", "u1")).toBeNull();
    expect(db.tree.findFirst).not.toHaveBeenCalled();

    await expect(queryTreeCode(db, "t1", "u1")).resolves.toEqual({
      code: "abc",
    });
    expect(lastArgs(db.tree.findFirst)).toMatchObject({
      where: { id: "t1", planterId: "u1", archivedAt: null },
      select: { code: true },
    });

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.tree.findFirst.mockRejectedValue(new Error("boom"));
    expect(await queryTreeCode(db, "t1", "u1")).toBeNull();
    errorSpy.mockRestore();
  });
});

describe("bounty queries", () => {
  it("queryActiveContest uses findFirst with the active window predicate", async () => {
    const db = createFakeDb();
    const now = new Date("2026-12-21T00:00:00.000Z");
    db.localBounty.findFirst.mockResolvedValue({ id: "b1" });

    await queryActiveContest(db, "b1", now);
    expect(lastArgs(db.localBounty.findFirst).where).toEqual({
      id: "b1",
      startDate: { lte: now },
      endDate: { gte: now },
      paymentId: { not: null },
    });
  });

  it("queryActiveBountyContests, queryOpenBountyContests, and queryBountiesByCreator share the card select", async () => {
    const db = createFakeDb();
    const now = new Date("2026-12-21T00:00:00.000Z");
    db.localBounty.findMany.mockResolvedValue([]);

    await queryActiveBountyContests(db, now);
    let args = lastArgs(db.localBounty.findMany);
    expect(args.where).toEqual({
      startDate: { lte: now },
      endDate: { gte: now },
      paymentId: { not: null },
    });
    expect(args.orderBy).toEqual({ endDate: "asc" });
    expect(args.select).toEqual(BOUNTY_CARD_SELECT);

    await queryOpenBountyContests(db, now);
    args = lastArgs(db.localBounty.findMany);
    expect(args.where).toEqual({
      paymentId: { not: null },
      endDate: { gte: now },
    });
    expect(args.orderBy).toEqual({ endDate: "asc" });
    expect(args.select).toEqual(BOUNTY_CARD_SELECT);

    await queryBountiesByCreator(db, "c1");
    args = lastArgs(db.localBounty.findMany);
    expect(args.where).toEqual({ creatorId: "c1" });
    expect(args.orderBy).toEqual({ createdAt: "desc" });
    expect(args.select).toEqual(BOUNTY_CARD_SELECT);
  });

  it("queryBountyHuntById returns the detail projection", async () => {
    const db = createFakeDb();
    db.localBounty.findUnique.mockResolvedValue({ id: "b1" });

    await queryBountyHuntById(db, "b1");
    const args = lastArgs(db.localBounty.findUnique);
    expect(args.where).toEqual({ id: "b1" });
    expect(args.select).toMatchObject({
      creator: { select: { username: true, id: true } },
      trees: { select: { isAuthentic: true } },
      _count: { select: { participantRewards: true } },
    });
  });
});

describe("profile queries", () => {
  it("queryUserRewardsSummary uses O(1) existence checks with strict updatedAt cutoff", async () => {
    const db = createFakeDb();
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const lastExchange = new Date("2026-02-01T00:00:00.000Z");
    db.user.findFirst.mockResolvedValue({
      points: 12,
      createdAt,
      pointsExchanges: [
        { id: "e1", amount: 1, updatedAt: lastExchange, status: "INITIATED" },
      ],
    });
    db.tree.findFirst.mockResolvedValue(null);
    db.treeVerification.findFirst.mockResolvedValue({ id: "v1" });

    const summary = await queryUserRewardsSummary(db, "u1");

    expect(lastArgs(db.tree.findFirst)).toEqual({
      where: {
        planterId: "u1",
        isAuthentic: true,
        updatedAt: { gt: lastExchange },
      },
      select: { id: true },
    });
    expect(lastArgs(db.treeVerification.findFirst)).toEqual({
      where: {
        verifierId: "u1",
        tree: { isAuthentic: true },
        updatedAt: { gt: lastExchange },
      },
      select: { id: true },
    });
    expect(summary).toMatchObject({
      points: 12,
      verifiedOrPlantedAuthTrees: true,
      hasPendingExchange: true,
    });
  });

  it("queryUserRewardsSummary returns null when the user is missing", async () => {
    const db = createFakeDb();
    db.user.findFirst.mockResolvedValue(null);

    expect(await queryUserRewardsSummary(db, "u1")).toBeNull();
    expect(db.tree.findFirst).not.toHaveBeenCalled();
  });

  it("queryUserProfile returns null when missing and queryReferrer/leaderboard use minimal projections", async () => {
    const db = createFakeDb();
    db.user.findUnique.mockResolvedValue(null);
    db.user.findFirst.mockResolvedValue({ username: "alice" });
    db.user.findMany.mockResolvedValue([]);

    expect(await queryUserProfile(db, "u1")).toBeNull();
    expect(await queryReferrer(db, "alice")).toEqual({ username: "alice" });
    expect(lastArgs(db.user.findFirst)).toEqual({
      where: { username: "alice" },
      select: { username: true },
    });

    await queryReferralLeaderboard(db);
    expect(lastArgs(db.user.findMany)).toEqual({
      orderBy: { noOfReferrals: "desc" },
      take: 10,
      select: { username: true, noOfReferrals: true },
    });
  });
});

describe("stats queries", () => {
  it("querySiteStats returns the consistent shape on success", async () => {
    const db = createFakeDb();
    const pots = [
      { balance: 2, name: "A", revenueFraction: 0.5 },
      { balance: 3, name: "B", revenueFraction: 0.5 },
    ];
    db.user.count.mockResolvedValue(5);
    db.tree.count.mockResolvedValue(10);
    db.treeVerification.count.mockResolvedValue(20);
    db.pot.findMany.mockResolvedValue(pots);

    await expect(querySiteStats(db)).resolves.toEqual({
      users: 5,
      trees: 10,
      treeVerifications: 20,
      totalBalance: 5,
      pots,
    });
    expect(lastArgs(db.pot.findMany)).toEqual({
      where: PUBLIC_OPEN_POT_WHERE,
      select: PUBLIC_POT_SELECT,
    });
  });

  it("querySiteStats returns a complete zero fallback on rejection", async () => {
    const db = createFakeDb();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.user.count.mockRejectedValue(new Error("db down"));

    await expect(querySiteStats(db)).resolves.toEqual({
      users: 0,
      trees: 0,
      treeVerifications: 0,
      totalBalance: 0,
      pots: [],
    });
    expect(lastArgs(db.pot.findMany)).toEqual({
      where: PUBLIC_OPEN_POT_WHERE,
      select: PUBLIC_POT_SELECT,
    });
    errorSpy.mockRestore();
  });

  it("queryPublicOpenPots uses the shared where and select", async () => {
    const db = createFakeDb();
    db.pot.findMany.mockResolvedValue([]);

    await queryPublicOpenPots(db);
    expect(lastArgs(db.pot.findMany)).toEqual({
      where: PUBLIC_OPEN_POT_WHERE,
      select: PUBLIC_POT_SELECT,
    });
  });
});

describe("rewards queries", () => {
  it("queryExchangeDetails filters POINTS_EXCHANGE payments and formats the explorer link", async () => {
    const db = createFakeDb();
    db.pointsForPiExchange.findUnique.mockResolvedValue({
      id: "ex1",
      amount: 2,
      pointsTraded: 200,
      status: "VERIFIED",
      type: "PLANTER_VERIFIER",
      lastExchange: new Date("2026-01-01T00:00:00.000Z"),
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });
    db.payment.findFirst.mockResolvedValue({ txId: "tx-1" });

    const result = await queryExchangeDetails(
      db,
      "ex1",
      "https://explorer.example/",
    );

    expect(lastArgs(db.pointsForPiExchange.findUnique)).toEqual({
      where: { id: "ex1" },
      select: {
        id: true,
        amount: true,
        pointsTraded: true,
        status: true,
        type: true,
        lastExchange: true,
        createdAt: true,
      },
    });
    expect(lastArgs(db.payment.findFirst)).toEqual({
      where: {
        purposeId: "ex1",
        type: "POINTS_EXCHANGE",
        txId: { not: null },
      },
      orderBy: { createdAt: "desc" },
      select: { txId: true },
    });
    expect(result?.piTransactionLink).toBe("https://explorer.example/tx/tx-1");
  });

  it("queryCompletedTreeRecommendation uses 22 explicit fields and requires COMPLETED", async () => {
    const db = createFakeDb();
    db.treeRecommendation.findUnique.mockResolvedValue({
      id: "r1",
      status: "COMPLETED",
      localNurseries: [],
    });

    const result = await queryCompletedTreeRecommendation(db, "r1");
    const args = lastArgs(db.treeRecommendation.findUnique);

    expect(result?.id).toBe("r1");
    expect(Object.keys(args.select)).toHaveLength(22);
    expect(args.select).not.toHaveProperty("userId");
    expect(args.select).not.toHaveProperty("error");
    expect(args.select).not.toHaveProperty("requestId");
    expect(args.select).not.toHaveProperty("latitude");
    expect(args.select).not.toHaveProperty("longitude");

    db.treeRecommendation.findUnique.mockResolvedValue({
      id: "r2",
      status: "PENDING",
    });
    expect(await queryCompletedTreeRecommendation(db, "r2")).toBeNull();
    db.treeRecommendation.findUnique.mockResolvedValue(null);
    expect(await queryCompletedTreeRecommendation(db, "r3")).toBeNull();
  });

  it("queryParticipantRewardDetail queries by id", async () => {
    const db = createFakeDb();
    db.participantReward.findUnique.mockResolvedValue({ userId: "u1" });

    await expect(queryParticipantRewardDetail(db, "r1")).resolves.toEqual({
      userId: "u1",
    });
    expect(lastArgs(db.participantReward.findUnique).where).toEqual({
      id: "r1",
    });
  });
});

describe("report and admin queries", () => {
  it("queryReportDetails and queryUserForAdmin catch rejected promises", async () => {
    const db = createFakeDb();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.treeReport.findUnique.mockRejectedValue(new Error("boom"));
    db.user.findUnique.mockRejectedValue(new Error("boom"));

    expect(await queryReportDetails(db, "rep1")).toBeNull();
    expect(await queryUserForAdmin(db, "u1")).toBeNull();
    errorSpy.mockRestore();
  });
});
