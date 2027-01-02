import { describe, expect, it, vi } from "vitest";

import {
  MAX_PROFILE_TREE_RECOMMENDATIONS,
  queryReferralLeaderboard,
  queryReferrer,
  queryUserProfile,
  queryUserRewardsSummary,
} from "@/lib/queries/profile";
import { buildPendingBountyStageTreesWhere } from "@/lib/payments/rules";
import { queryParticipantRewardDetail, queryCompletedTreeRecommendation, queryExchangeDetails } from "@/lib/queries/rewards";
import { queryReportDetails, queryUserForAdmin } from "@/lib/queries/reports";
import {
  PUBLIC_OPEN_POT_WHERE,
  PUBLIC_POT_SELECT,
  queryPublicOpenPots,
  queryReservedEpochClaimsPi,
  querySiteStats,
} from "@/lib/queries/stats";
import { createFakeDb, lastArgs } from "./fixtures";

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

  it("queryUserProfile selects supporter fields, recommendation recommendedAt, and bounty reward endDate/mode", async () => {
    const db = createFakeDb();
    const supporterUntil = new Date("2027-01-15T00:00:00.000Z");
    db.user.findUnique.mockResolvedValue({
      points: 12,
      supporterUntil,
      freeAiRecsRemaining: 3,
      _count: { plantedTrees: 1, treeVerifications: 2 },
      bountyRewards: [],
      treeRecommendations: [],
    });

    const result = await queryUserProfile(db, "u1");
    const args = lastArgs(db.user.findUnique);

    expect(MAX_PROFILE_TREE_RECOMMENDATIONS).toBe(50);
    expect(args.select).toMatchObject({
      supporterUntil: true,
      freeAiRecsRemaining: true,
      bountyRewards: {
        select: {
          localBounty: {
            select: { title: true, endDate: true, mode: true },
          },
        },
      },
      treeRecommendations: {
        select: {
          recommendedAt: true,
          debitKind: true,
          pointsDebited: true,
        },
        take: 50,
      },
    });
    expect(result?.supporterUntil).toBe(supporterUntil);
    expect(result?.freeAiRecsRemaining).toBe(3);
  });

  it("queryUserProfile computes verifiedReferrals from activated referrals and strips username", async () => {
    const db = createFakeDb();
    db.user.findUnique.mockResolvedValue({
      username: "alice",
      points: 12,
      noOfReferrals: 5,
      _count: { plantedTrees: 1, treeVerifications: 2 },
      bountyRewards: [],
      treeRecommendations: [],
    });
    db.user.count.mockResolvedValue(3);

    const result = await queryUserProfile(db, "u1");

    expect(lastArgs(db.user.findUnique).select).toMatchObject({
      username: true,
    });
    expect(lastArgs(db.user.count)).toEqual({
      where: { referrer: "alice", referralActivatedAt: { not: null } },
    });
    expect(result?.verifiedReferrals).toBe(3);
    expect(result).not.toHaveProperty("username");
  });

  it("queryUserProfile falls back to 0 verifiedReferrals when user.count is unavailable", async () => {
    const db = createFakeDb();
    db.user.findUnique.mockResolvedValue({
      username: "alice",
      points: 12,
    });
    const partialDb = {
      ...db,
      user: { ...db.user, count: undefined },
    };

    const result = await queryUserProfile(partialDb, "u1");

    expect(result?.verifiedReferrals).toBe(0);
  });

  it("queryUserProfile normalizes onboarding state and engagement counts", async () => {
    const db = createFakeDb();
    db.user.findUnique.mockResolvedValue({
      username: "alice",
      points: 12,
      policingPoints: 1,
      noOfReferrals: 0,
      trustScore: 40,
      trustTier: "SEEDLING",
      accurateVerifications: 0,
      totalVerifications: 0,
      stewardSuspendedUntil: null,
      supporterUntil: null,
      freeAiRecsRemaining: 0,
      piNotificationsEnabled: true,
      onboardingState: {
        role: "PLANTER",
        exploredAt: "2027-01-01T00:00:00.000Z",
      },
      starterChecklistDismissedAt: new Date("2027-01-02T00:00:00.000Z"),
      _count: {
        plantedTrees: 2,
        treeVerifications: 1,
        milestoneVerifications: 3,
        createdBounties: 1,
      },
      bountyRewards: [],
      treeRecommendations: [],
    });
    db.user.count.mockResolvedValue(0);
    const scopedDb = {
      ...db,
      notification: { count: vi.fn().mockResolvedValue(4) },
      epochPayoutClaim: { count: vi.fn().mockResolvedValue(1) },
      bountyTrancheReward: { count: vi.fn().mockResolvedValue(2) },
      participantReward: { count: vi.fn().mockResolvedValue(3) },
    };

    const result = await queryUserProfile(scopedDb, "u1");

    expect(result).toMatchObject({
      piNotificationsEnabled: true,
      onboardingState: {
        role: "PLANTER",
        exploredAt: "2027-01-01T00:00:00.000Z",
      },
      starterChecklistDismissedAt: "2027-01-02T00:00:00.000Z",
      _count: { plantedTrees: 2, treeVerifications: 1 },
      unreadNotificationCount: 4,
      milestoneVerificationsCount: 3,
      createdBountiesCount: 1,
      claimedPayoutsCount: 6,
    });
    expect(lastArgs(db.user.findUnique).select).toMatchObject({
      onboardingState: true,
      starterChecklistDismissedAt: true,
      _count: {
        select: {
          plantedTrees: true,
          treeVerifications: true,
          milestoneVerifications: true,
          createdBounties: true,
        },
      },
    });
  });

  it("queryUserProfile counts ACTIVE tree/hex adoptions and sponsored groves via optional delegates", async () => {
    const db = createFakeDb();
    db.user.findUnique.mockResolvedValue({
      points: 12,
      _count: { plantedTrees: 0, treeVerifications: 0 },
      bountyRewards: [],
      treeRecommendations: [],
    });
    const treeAdoption = { count: vi.fn().mockResolvedValue(2) };
    const hexAdoption = { count: vi.fn().mockResolvedValue(3) };
    const grove = { count: vi.fn().mockResolvedValue(1) };
    const scopedDb = { ...db, treeAdoption, hexAdoption, grove };

    const result = await queryUserProfile(scopedDb, "u1");

    expect(result).toMatchObject({
      activeTreeAdoptionsCount: 2,
      activeHexAdoptionsCount: 3,
      sponsoredGrovesCount: 1,
    });
    expect(treeAdoption.count).toHaveBeenCalledWith({
      where: { adopterUserId: "u1", status: "ACTIVE" },
    });
    expect(hexAdoption.count).toHaveBeenCalledWith({
      where: { adopterUserId: "u1", status: "ACTIVE" },
    });
    expect(grove.count).toHaveBeenCalledWith({
      where: { sponsorUserId: "u1" },
    });
  });

  it("queryUserProfile defaults adoption and grove counts to 0 when delegates are omitted", async () => {
    const db = createFakeDb();
    db.user.findUnique.mockResolvedValue({
      points: 12,
      _count: { plantedTrees: 0, treeVerifications: 0 },
      bountyRewards: [],
      treeRecommendations: [],
    });

    const result = await queryUserProfile(db, "u1");

    expect(result).toMatchObject({
      activeTreeAdoptionsCount: 0,
      activeHexAdoptionsCount: 0,
      sponsoredGrovesCount: 0,
    });
  });

  it("queryUserProfile returns null when missing and queryReferrer uses minimal projections", async () => {
    const db = createFakeDb();
    db.user.findUnique.mockResolvedValue(null);
    db.user.findFirst.mockResolvedValue({ username: "alice" });

    expect(await queryUserProfile(db, "u1")).toBeNull();
    expect(await queryReferrer(db, "alice")).toEqual({ username: "alice" });
    expect(lastArgs(db.user.findFirst)).toEqual({
      where: { username: "alice" },
      select: { username: true },
    });
    expect(db.user.count).not.toHaveBeenCalled();
  });

  it("queryReferralLeaderboard ranks verified referrals via groupBy", async () => {
    const db = createFakeDb();
    db.user.groupBy.mockResolvedValue([
      { referrer: "alice", _count: { _all: 4 } },
      { referrer: "bob", _count: { _all: 2 } },
      { referrer: null, _count: { _all: 9 } },
    ]);

    await expect(queryReferralLeaderboard(db)).resolves.toEqual([
      { username: "alice", noOfReferrals: 4 },
      { username: "bob", noOfReferrals: 2 },
    ]);
    expect(lastArgs(db.user.groupBy)).toEqual({
      by: ["referrer"],
      where: {
        referrer: { not: null, notIn: [""] },
        referralActivatedAt: { not: null },
      },
      _count: { _all: true },
      orderBy: { _count: { referrer: "desc" } },
      take: 10,
    });
    expect(db.user.findMany).not.toHaveBeenCalled();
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
      treesSubmitted: 10,
      treesPublicListed: 10,
      treesConfirmedPlanting: 10,
      treesSurvived90d: 0,
      treesSurvived365d: 0,
      totalVerifications: 20,
      registeredUsers: 5,
      openPoolBalancePi: 5,
      reservedClaimsPi: 0,
      activeCountries: 0,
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

  it("queryReservedEpochClaimsPi sums unexpired CLAIMABLE epoch claim amounts", async () => {
    const db = createFakeDb();
    const now = new Date("2026-12-28T12:00:00.000Z");
    db.epochPayoutClaim.aggregate.mockResolvedValue({
      _sum: { amountPi: 1.75 },
    });

    await expect(queryReservedEpochClaimsPi(db, now)).resolves.toBe(1.75);
    expect(lastArgs(db.epochPayoutClaim.aggregate)).toEqual({
      where: { status: "CLAIMABLE", expiresAt: { gt: now } },
      _sum: { amountPi: true },
    });
  });

  it("queryReservedEpochClaimsPi returns 0 on P2021 or missing delegate", async () => {
    const db = createFakeDb();
    db.epochPayoutClaim.aggregate.mockRejectedValue(
      Object.assign(new Error("missing table"), { code: "P2021" }),
    );
    await expect(queryReservedEpochClaimsPi(db)).resolves.toBe(0);

    await expect(queryReservedEpochClaimsPi({})).resolves.toBe(0);

    db.epochPayoutClaim.aggregate.mockResolvedValue({
      _sum: { amountPi: null },
    });
    await expect(queryReservedEpochClaimsPi(db)).resolves.toBe(0);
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

  it("queryCompletedTreeRecommendation uses 25 explicit fields and requires COMPLETED", async () => {
    const db = createFakeDb();
    db.treeRecommendation.findUnique.mockResolvedValue({
      id: "r1",
      status: "COMPLETED",
      userId: "u1",
      recommendedClimate: "Tropical",
      latitude: -1.2921,
      longitude: 36.8219,
    });

    const result = await queryCompletedTreeRecommendation(db, "r1");
    const args = lastArgs(db.treeRecommendation.findUnique);

    expect(result?.id).toBe("r1");
    expect(Object.keys(args.select)).toHaveLength(25);
    expect(args.select).toMatchObject({
      userId: true,
      recommendedClimate: true,
      latitude: true,
      longitude: true,
    });
    expect(args.select).not.toHaveProperty("localNurseries");
    expect(args.select).not.toHaveProperty("plantingTutorialUrl");
    expect(args.select).not.toHaveProperty("error");
    expect(args.select).not.toHaveProperty("requestId");
    expect(args.select).not.toHaveProperty("debitKind");
    expect(args.select).not.toHaveProperty("pointsDebited");

    db.treeRecommendation.findUnique.mockResolvedValue({
      id: "r2",
      status: "PENDING",
    });
    expect(await queryCompletedTreeRecommendation(db, "r2")).toBeNull();
    db.treeRecommendation.findUnique.mockResolvedValue(null);
    expect(await queryCompletedTreeRecommendation(db, "r3")).toBeNull();
  });

  it("queryParticipantRewardDetail queries by id and selects bounty mode/paymentId", async () => {
    const db = createFakeDb();
    db.participantReward.findUnique.mockResolvedValue({
      userId: "u1",
      localBounty: { id: "bounty-1" },
    });
    db.tree.count.mockResolvedValue(0);

    await expect(queryParticipantRewardDetail(db, "r1")).resolves.toEqual({
      userId: "u1",
      localBounty: { id: "bounty-1" },
      pendingStageTrees: 0,
    });
    const args = lastArgs(db.participantReward.findUnique);
    expect(args.where).toEqual({
      id: "r1",
    });
    expect(args.select).toMatchObject({ claimedAmount: true });
    expect(args.select.localBounty.select).toMatchObject({
      mode: true,
      paymentId: true,
    });
  });

  it("queryParticipantRewardDetail attaches pendingStageTrees from the PLANTING finality count", async () => {
    const db = createFakeDb();
    const now = new Date("2027-01-15T00:00:00.000Z");
    db.participantReward.findUnique.mockResolvedValue({
      userId: "u1",
      claimedAmount: 1.25,
      localBounty: { id: "bounty-1" },
    });
    db.tree.count.mockResolvedValue(3);

    const result = await queryParticipantRewardDetail(db, "r1", now);

    expect(result).toEqual({
      userId: "u1",
      claimedAmount: 1.25,
      localBounty: { id: "bounty-1" },
      pendingStageTrees: 3,
    });
    expect(db.tree.count).toHaveBeenCalledWith({
      where: buildPendingBountyStageTreesWhere("bounty-1", "PLANTING", now),
    });
  });

  it("queryParticipantRewardDetail skips pendingStageTrees when the reward is missing or tree.count is unavailable", async () => {
    const db = createFakeDb();
    db.participantReward.findUnique.mockResolvedValue(null);

    await expect(queryParticipantRewardDetail(db, "missing")).resolves.toBeNull();
    expect(db.tree.count).not.toHaveBeenCalled();

    db.participantReward.findUnique.mockResolvedValue({
      userId: "u1",
      localBounty: { id: "bounty-1" },
    });
    const partialDb = { ...db, tree: undefined };

    await expect(queryParticipantRewardDetail(partialDb, "r1")).resolves.toEqual({
      userId: "u1",
      localBounty: { id: "bounty-1" },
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
