
import { describe, expect, it } from "vitest";

import { POLICING_REWARDS } from "@/config/rules";
import { createPrismaTreeStores } from "@/lib/trees/adapters";

import { NOW, P2002, argsAt, createPrismaMock } from "./fixtures";

describe("createPrismaTreeStores — TreePolicing", () => {
  it("createReport runs Serializable, queries archivedAt: null + status MATURED, and debits policing points >= 1", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findFirst", () => ({
      id: "tree-1",
      status: "MATURED",
      archivedAt: null,
      isAuthentic: true,
      planter: { id: "planter-1" },
      verifications: [{ verifierId: "verifier-1" }],
      reports: [],
    }));
    mock.on("treeMilestone.count", () => 1);
    mock.on("treeMilestone.findFirst", () => ({ id: "milestone-1" }));
    mock.on("user.findUnique", () => ({
      id: "reporter-1",
      username: "reporter",
      policingPoints: 2,
    }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("treeReport.create", () => ({ id: "report-1" }));
    mock.on("tree.update", () => ({ id: "tree-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.policing.createReport(
      {
        callerId: "reporter-1",
        treeId: "tree-1",
        report: "This tree looks fake",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      reportId: "report-1",
      reporterUsername: "reporter",
      treeIsAuthentic: true,
    });
    expect(mock.transactionOptions).toEqual([
      { isolationLevel: "Serializable" },
    ]);

    const treeQuery = argsAt(mock, "tree.findFirst");
    expect(treeQuery.where).toEqual({
      id: "tree-1",
      archivedAt: null,
      status: { in: ["ESTABLISHED", "MATURED", "FLAGGED"] },
    });
    expect(treeQuery.select).toMatchObject({
      reports: {
        where: { status: "PENDING" },
        select: { id: true },
        take: 1,
      },
    });

    const debit = argsAt(mock, "user.updateMany");
    expect(debit.where).toEqual({
      id: "reporter-1",
      policingPoints: { gte: 1 },
    });
    expect(debit.data).toEqual({ policingPoints: { decrement: 1 } });

    const reportCreate = argsAt(mock, "treeReport.create");
    expect(reportCreate.data).toEqual({
      treeId: "tree-1",
      reporterId: "reporter-1",
      report: "This tree looks fake",
      status: "PENDING",
      milestoneId: "milestone-1",
      createdAt: NOW,
      updatedAt: NOW,
    });
    const flaggedUpdate = argsAt(mock, "tree.update");
    expect(flaggedUpdate).toEqual({
      where: { id: "tree-1" },
      data: { status: "FLAGGED", updatedAt: NOW },
      select: { id: true },
    });
  });

  it("resolveReport runs Serializable, conditionally locks PENDING, clamps fresh balances, guards rewards, and logs in-tx", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "PENDING",
      reporterId: "reporter-1",
      reporter: { policingPoints: 1 },
      tree: {
        id: "tree-1",
        isAuthentic: true,
        archivedAt: null,
        planterId: "planter-1",
        localBountyId: "bounty-1",
        rewardClaimed: true,
        planter: { points: 100 },
        verifications: [
          {
            id: "ver-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            rewardClaimed: false,
            verifier: { points: 100 },
          },
          {
            id: "ver-2",
            verifierId: "verifier-2",
            treeIsAuthentic: true,
            rewardClaimed: false,
            verifier: { points: 100 },
          },
        ],
      },
    }));
    mock.on("participantReward.findMany", () => [
      {
        userId: "planter-1",
        isClaimed: false,
        treesPlanted: 1,
        treesVerified: 0,
      },
      {
        userId: "verifier-1",
        isClaimed: false,
        treesPlanted: 0,
        treesVerified: 3,
      },
      {
        userId: "verifier-2",
        isClaimed: false,
        treesPlanted: 0,
        treesVerified: 1,
      },
    ]);
    mock.on("treeReport.updateMany", () => ({ count: 1 }));
    mock.on("tree.update", () => ({ id: "tree-1" }));
    mock.on("treeMilestone.findFirst", () => null);
    mock.on("rewardEpoch.findFirst", () => null);
    mock.on("bountyTrancheReward.findMany", () => []);
    mock.on("tree.count", () => 0);
    mock.on("user.findUnique", (args) => {
      const id = (args as { where: { id: string } }).where.id;
      if (id === "planter-1") {
        return { points: 12, policingPoints: 0 };
      }
      if (id === "verifier-1" || id === "verifier-2") {
        return { points: 2, policingPoints: 0 };
      }
      if (id === "reporter-1") {
        return {
          id: "reporter-1",
          trustScore: 40,
          trustTier: "SEEDLING",
          accurateVerifications: 0,
          totalVerifications: 0,
          stewardSuspendedUntil: null,
          createdAt: NOW,
        };
      }
      throw new Error(`unexpected user lookup: ${id}`);
    });
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("treeVerification.updateMany", () => ({ count: 1 }));
    mock.on("participantReward.findUnique", (args) => {
      const userId = (
        args as { where: { bountyRewardId: { userId: string } } }
      ).where.bountyRewardId.userId;
      if (userId === "planter-1") {
        return {
          id: "reward-planter",
          isClaimed: false,
          treesPlanted: 0,
          treesVerified: 0,
        };
      }
      if (userId === "verifier-1") {
        return {
          id: "reward-verifier-1",
          isClaimed: true,
          treesPlanted: 0,
          treesVerified: 3,
        };
      }
      if (userId === "verifier-2") {
        return null;
      }
      throw new Error(`unexpected reward lookup: ${userId}`);
    });
    mock.on("participantReward.updateMany", () => ({ count: 1 }));
    mock.on("adminLogAction.create", () => ({ id: "admin-log-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.policing.resolveReport(
      {
        reportId: "report-1",
        resolution: "AGREED",
        notes: "Looks fake",
        adminUsername: "admin",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      reportId: "report-1",
      treeId: "tree-1",
      resolution: "AGREED",
      resolver: "admin",
      treeWasAuthentic: true,
    });
    expect(mock.transactionOptions).toEqual([
      { isolationLevel: "Serializable" },
    ]);

    const reportUpdate = argsAt(mock, "treeReport.updateMany");
    expect(reportUpdate.where).toEqual({
      id: "report-1",
      status: "PENDING",
    });
    expect(reportUpdate.data).toEqual({
      status: "AGREED",
      resolver: "admin",
      updatedAt: NOW,
    });

    const treeUpdate = argsAt(mock, "tree.update");
    expect(treeUpdate.where).toEqual({ id: "tree-1" });
    expect(treeUpdate.data).toEqual({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
      updatedAt: NOW,
    });

    const userUpdates = mock.callsFor("user.updateMany");
    const userUpdateEntries = userUpdates.map((call) => {
      const args = call.args as {
        where: { id: string };
        data: Record<string, unknown>;
      };
      return [args.where.id, args.data] as const;
    });
    const updatesByUser = new Map(userUpdateEntries);
    expect(updatesByUser.get("planter-1")).toEqual({ points: 0 });
    expect(updatesByUser.get("verifier-1")).toEqual({ points: 0 });
    expect(updatesByUser.get("verifier-2")).toEqual({ points: 0 });
    expect(
      userUpdateEntries.find(
        ([id, data]) =>
          id === "reporter-1" &&
          JSON.stringify(data) ===
            JSON.stringify({
              policingPoints: { increment: POLICING_REWARDS },
            }),
      ),
    ).toBeDefined();
    expect(updatesByUser.get("reporter-1")).toMatchObject({
      trustScore: 46,
      trustTier: "SEEDLING",
      accurateVerifications: 0,
      totalVerifications: 0,
    });

    expect(mock.callsFor("treeVerification.updateMany")).toHaveLength(2);
    for (const [index, id] of ["ver-1", "ver-2"].entries()) {
      const call = argsAt(mock, "treeVerification.updateMany", index);
      expect(call.where).toEqual({
        id,
        verifierId: `verifier-${index + 1}`,
      });
      expect(call.data).toEqual({ rewardClaimed: false, updatedAt: NOW });
    }

    // planter reward row is unclaimed but fresh count is 0 -> clamped at 0
    const rewardUpdate = argsAt(mock, "participantReward.updateMany");
    expect(rewardUpdate.where).toEqual({
      id: "reward-planter",
      isClaimed: false,
    });
    expect(rewardUpdate.data).toEqual({ treesPlanted: 0, updatedAt: NOW });
    // verifier-1 row isClaimed -> skipped; verifier-2 row missing -> skipped
    expect(mock.callsFor("participantReward.updateMany")).toHaveLength(1);

    const adminLog = argsAt(mock, "adminLogAction.create");
    expect(adminLog.data).toEqual({
      action: "REPORT_RESOLUTION_report-1",
      reason: "Looks fake",
      admin: "admin",
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it("repairs negative legacy bounty counts to zero on decrement in resolveReport", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "PENDING",
      reporterId: "reporter-1",
      reporter: { policingPoints: 1 },
      tree: {
        id: "tree-1",
        isAuthentic: true,
        archivedAt: null,
        planterId: "planter-1",
        localBountyId: "bounty-1",
        rewardClaimed: true,
        planter: { points: 100 },
        verifications: [
          {
            id: "ver-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            rewardClaimed: true,
            verifier: { points: 100 },
          },
        ],
      },
    }));
    mock.on("participantReward.findMany", () => [
      {
        userId: "planter-1",
        isClaimed: false,
        treesPlanted: -2,
        treesVerified: 0,
      },
      {
        userId: "verifier-1",
        isClaimed: false,
        treesPlanted: 0,
        treesVerified: -1,
      },
    ]);
    mock.on("treeReport.updateMany", () => ({ count: 1 }));
    mock.on("tree.update", () => ({ id: "tree-1" }));
    mock.on("treeMilestone.findFirst", () => null);
    mock.on("rewardEpoch.findFirst", () => null);
    mock.on("bountyTrancheReward.findMany", () => []);
    mock.on("tree.count", () => 0);
    mock.on("user.findUnique", () => ({
      points: 100,
      policingPoints: 0,
      trustScore: 40,
      trustTier: "SEEDLING",
      accurateVerifications: 0,
      totalVerifications: 0,
      stewardSuspendedUntil: null,
      createdAt: NOW,
    }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("treeVerification.updateMany", () => ({ count: 1 }));
    mock.on("participantReward.findUnique", (args) => {
      const userId = (
        args as { where: { bountyRewardId: { userId: string } } }
      ).where.bountyRewardId.userId;
      if (userId === "planter-1") {
        return {
          id: "reward-planter",
          isClaimed: false,
          treesPlanted: -2,
          treesVerified: 0,
        };
      }
      if (userId === "verifier-1") {
        return {
          id: "reward-verifier",
          isClaimed: false,
          treesPlanted: 0,
          treesVerified: -1,
        };
      }
      throw new Error(`unexpected reward lookup: ${userId}`);
    });
    mock.on("participantReward.updateMany", () => ({ count: 1 }));
    mock.on("adminLogAction.create", () => ({ id: "admin-log-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.policing.resolveReport(
      {
        reportId: "report-1",
        resolution: "AGREED",
        notes: "Outsider report confirmed",
        adminUsername: "admin",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      reportId: "report-1",
      treeId: "tree-1",
      resolution: "AGREED",
      resolver: "admin",
      treeWasAuthentic: true,
    });

    const updatesByReward = new Map(
      mock.callsFor("participantReward.updateMany").map((call) => {
        const args = call.args as {
          where: { id: string };
          data: Record<string, unknown>;
        };
        return [args.where.id, args.data];
      }),
    );
    expect(updatesByReward.get("reward-planter")).toEqual({
      treesPlanted: 0,
      updatedAt: NOW,
    });
    expect(updatesByReward.get("reward-verifier")).toEqual({
      treesVerified: 0,
      updatedAt: NOW,
    });
  });

  it("rejects report creation with a foreign milestoneId and maps P2002 to 409 already_reported", async () => {
    const foreign = createPrismaMock();
    foreign.on("tree.findFirst", () => ({
      id: "tree-1",
      status: "MATURED",
      archivedAt: null,
      isAuthentic: true,
      planter: { id: "planter-1" },
      verifications: [{ verifierId: "verifier-1" }],
      milestones: [],
      reports: [],
    }));
    foreign.on("user.findUnique", () => ({
      id: "reporter-1",
      username: "reporter",
      policingPoints: 2,
    }));
    foreign.on("treeMilestone.findFirst", () => null);
    const foreignStores = createPrismaTreeStores(foreign.prisma);
    expect(
      await foreignStores.policing.createReport(
        {
          callerId: "reporter-1",
          treeId: "tree-1",
          report: "Foreign milestone",
          milestoneId: "milestone-foreign",
        },
        NOW,
      ),
    ).toEqual({
      ok: false,
      failure: "invalid_milestone",
      status: 400,
      message: "Invalid milestone",
    });
    expect(foreign.callsFor("user.updateMany")).toHaveLength(0);

    const duplicate = createPrismaMock();
    duplicate.on("tree.findFirst", () => ({
      id: "tree-1",
      status: "MATURED",
      archivedAt: null,
      isAuthentic: true,
      planter: { id: "planter-1" },
      verifications: [{ verifierId: "verifier-1" }],
      milestones: [],
      reports: [],
    }));
    duplicate.on("user.findUnique", () => ({
      id: "reporter-1",
      username: "reporter",
      policingPoints: 2,
    }));
    duplicate.on("treeMilestone.count", () => 1);
    duplicate.on("treeMilestone.findFirst", () => ({ id: "milestone-1" }));
    duplicate.on("user.updateMany", () => ({ count: 1 }));
    duplicate.on("treeReport.create", () => {
      throw P2002();
    });
    const duplicateStores = createPrismaTreeStores(duplicate.prisma);
    expect(
      await duplicateStores.policing.createReport(
        {
          callerId: "reporter-1",
          treeId: "tree-1",
          report: "Duplicate",
        },
        NOW,
      ),
    ).toEqual({
      ok: false,
      failure: "already_reported",
      status: 409,
      message: "This tree has already been reported",
    });
  });

  it("resolveReport flips the settled milestone and applies reporter/verifier trust deltas", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "PENDING",
      reporterId: "reporter-1",
      milestoneId: "milestone-1",
      reporter: { policingPoints: 1 },
      tree: {
        id: "tree-1",
        isAuthentic: true,
        archivedAt: null,
        planterId: "planter-1",
        localBountyId: null,
        rewardClaimed: false,
        planter: { points: 10 },
        verifications: [],
      },
    }));
    mock.on("treeReport.updateMany", () => ({ count: 1 }));
    mock.on("tree.update", () => ({ id: "tree-1" }));
    mock.on("treeMilestone.findFirst", () => ({
      id: "milestone-1",
      status: "VERIFIED_AUTHENTIC",
    }));
    mock.on("milestoneVerification.findMany", () => [
      { verifierId: "v-true", treeIsAuthentic: true },
    ]);
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("rewardEpoch.findFirst", () => null);
    mock.on("bountyTrancheReward.findMany", () => []);
    mock.on("epochShare.updateMany", () => ({ count: 0 }));
    mock.on("tree.count", () => 0);
    mock.on("user.findUnique", (args) => {
      const id = (args as { where: { id: string } }).where.id;
      if (id === "planter-1") {
        return { points: 10, policingPoints: 0 };
      }
      if (id === "reporter-1" || id === "v-true") {
        return {
          id,
          points: 10,
          trustScore: 40,
          trustTier: "SEEDLING",
          accurateVerifications: 0,
          totalVerifications: 0,
          stewardSuspendedUntil: null,
          createdAt: NOW,
        };
      }
      throw new Error(`unexpected user lookup: ${id}`);
    });
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("adminLogAction.create", () => ({ id: "admin-log-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.policing.resolveReport(
      {
        reportId: "report-1",
        resolution: "AGREED",
        notes: "Looks fake",
        adminUsername: "admin",
      },
      NOW,
    );
    expect(result).toMatchObject({ ok: true, reportId: "report-1" });

    expect(argsAt(mock, "treeMilestone.updateMany")).toEqual({
      where: { id: "milestone-1", status: "VERIFIED_AUTHENTIC" },
      data: { status: "VERIFIED_FAKE", updatedAt: NOW },
    });
    const updatesByUser = new Map(
      mock.callsFor("user.updateMany").map((call) => {
        const args = call.args as {
          where: { id: string };
          data: Record<string, unknown>;
        };
        return [args.where.id, args.data];
      }),
    );
    expect(updatesByUser.get("reporter-1")).toMatchObject({
      trustScore: 46,
      trustTier: "SEEDLING",
    });
    expect(updatesByUser.get("v-true")).toMatchObject({
      trustScore: 35,
      trustTier: "SEEDLING",
    });
  });

  it("resolveReport batches downstream tranche rewards and reverses unclaimed downstream rows", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "PENDING",
      reporterId: "reporter-1",
      milestoneId: "milestone-planting",
      reporter: { policingPoints: 1 },
      panelVotes: [],
      tree: {
        id: "tree-1",
        status: "MATURED",
        isAuthentic: true,
        archivedAt: null,
        planterId: "planter-1",
        localBountyId: "bounty-1",
        localBounty: { mode: "SURVIVAL_ESCROW" },
        rewardClaimed: true,
        planter: { points: 100 },
        milestones: [],
        verifications: [],
      },
    }));
    mock.on("participantReward.findMany", () => []);
    mock.on("rewardEpoch.findFirst", () => null);
    mock.on("treeMilestone.findFirst", () => ({
      id: "milestone-planting",
      status: "VERIFIED_AUTHENTIC",
      stage: "PLANTING",
    }));
    mock.on("treeMilestone.findMany", () => [
      {
        id: "milestone-90",
        stage: "SURVIVAL_90D",
        verifications: [
          { verifierId: "verifier-90", treeIsAuthentic: true },
          { verifierId: "verifier-90-fake", treeIsAuthentic: false },
        ],
      },
      {
        id: "milestone-365",
        stage: "SURVIVAL_365D",
        verifications: [
          { verifierId: "verifier-365", treeIsAuthentic: true },
        ],
      },
    ]);
    mock.on("bountyTrancheReward.findMany", (args) => {
      const stage = (
        args as { where: { stage?: unknown } }
      ).where.stage;
      if (stage === "PLANTING") {
        return [
          {
            userId: "planter-1",
            isClaimed: false,
            treesPlanted: 1,
            treesVerified: 0,
          },
          {
            userId: "verifier-planting",
            isClaimed: false,
            treesPlanted: 0,
            treesVerified: 1,
          },
        ];
      }
      return [
        {
          stage: "SURVIVAL_90D",
          userId: "planter-1",
          isClaimed: false,
          treesPlanted: 1,
          treesVerified: 0,
        },
        {
          stage: "SURVIVAL_90D",
          userId: "verifier-90",
          isClaimed: false,
          treesPlanted: 0,
          treesVerified: 1,
        },
        {
          stage: "SURVIVAL_90D",
          userId: "verifier-90-fake",
          isClaimed: false,
          treesPlanted: 0,
          treesVerified: 1,
        },
        {
          stage: "SURVIVAL_365D",
          userId: "planter-1",
          isClaimed: true,
          treesPlanted: 1,
          treesVerified: 0,
        },
        {
          stage: "SURVIVAL_365D",
          userId: "verifier-365",
          isClaimed: true,
          treesPlanted: 0,
          treesVerified: 1,
        },
      ];
    });
    mock.on("milestoneVerification.findMany", () => [
      {
        verifierId: "verifier-planting",
        treeIsAuthentic: true,
        channel: "LOCAL_PHYSICAL",
      },
    ]);
    mock.on("treeReport.updateMany", () => ({ count: 1 }));
    mock.on("tree.update", () => ({ id: "tree-1" }));
    mock.on("tree.count", () => 0);
    mock.on("user.findUnique", (args) => {
      const id = (args as { where: { id: string } }).where.id;
      if (id === "planter-1") {
        return { points: 100, policingPoints: 0 };
      }
      if (id === "reporter-1" || id === "verifier-planting") {
        return {
          id,
          trustScore: 40,
          trustTier: "SEEDLING",
          accurateVerifications: 0,
          totalVerifications: 0,
          stewardSuspendedUntil: null,
          createdAt: NOW,
        };
      }
      throw new Error(`unexpected user lookup: ${id}`);
    });
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("bountyTrancheReward.findUnique", (args) => {
      const key = (
        args as {
          where: {
            localBountyId_userId_stage: {
              userId: string;
              stage: string;
            };
          };
        }
      ).where.localBountyId_userId_stage;
      const rows: Record<
        string,
        {
          id: string;
          isClaimed: boolean;
          treesPlanted: number;
          treesVerified: number;
        }
      > = {
        "planter-1:PLANTING": {
          id: "tr-planter-planting",
          isClaimed: false,
          treesPlanted: 1,
          treesVerified: 0,
        },
        "verifier-planting:PLANTING": {
          id: "tr-verifier-planting",
          isClaimed: false,
          treesPlanted: 0,
          treesVerified: 1,
        },
        "planter-1:SURVIVAL_90D": {
          id: "tr-planter-90",
          isClaimed: false,
          treesPlanted: 1,
          treesVerified: 0,
        },
        "verifier-90:SURVIVAL_90D": {
          id: "tr-verifier-90",
          isClaimed: false,
          treesPlanted: 0,
          treesVerified: 1,
        },
        "planter-1:SURVIVAL_365D": {
          id: "tr-planter-365",
          isClaimed: true,
          treesPlanted: 1,
          treesVerified: 0,
        },
        "verifier-365:SURVIVAL_365D": {
          id: "tr-verifier-365",
          isClaimed: true,
          treesPlanted: 0,
          treesVerified: 1,
        },
      };
      return rows[`${key.userId}:${key.stage}`] ?? null;
    });
    mock.on("bountyTrancheReward.updateMany", () => ({ count: 1 }));
    mock.on("adminLogAction.create", () => ({ id: "admin-log-1" }));
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("epochShare.updateMany", () => ({ count: 1 }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.policing.resolveReport(
      {
        reportId: "report-1",
        resolution: "AGREED",
        notes: "Confirmed fake",
        adminUsername: "admin",
      },
      NOW,
    );
    expect(result).toMatchObject({ ok: true, reportId: "report-1" });

    expect(argsAt(mock, "treeMilestone.findMany").where).toEqual({
      treeId: "tree-1",
      status: "VERIFIED_AUTHENTIC",
      stage: { in: ["SURVIVAL_90D", "SURVIVAL_365D"] },
    });

    const trancheQueries = mock.callsFor("bountyTrancheReward.findMany");
    expect(trancheQueries).toHaveLength(2);
    expect(
      (trancheQueries[0]!.args as { where: unknown }).where,
    ).toEqual({
      localBountyId: "bounty-1",
      stage: "PLANTING",
    });
    expect(
      (trancheQueries[1]!.args as { where: unknown }).where,
    ).toEqual({
      localBountyId: "bounty-1",
      stage: { in: ["SURVIVAL_90D", "SURVIVAL_365D"] },
    });

    const trancheUpdates = new Map(
      mock.callsFor("bountyTrancheReward.updateMany").map((call) => {
        const args = call.args as {
          where: { id: string; isClaimed: boolean };
          data: Record<string, unknown>;
        };
        return [args.where.id, { where: args.where, data: args.data }];
      }),
    );
    expect(trancheUpdates.size).toBe(4);
    expect(trancheUpdates.get("tr-planter-planting")).toEqual({
      where: { id: "tr-planter-planting", isClaimed: false },
      data: { treesPlanted: 0, updatedAt: NOW },
    });
    expect(trancheUpdates.get("tr-verifier-planting")).toEqual({
      where: { id: "tr-verifier-planting", isClaimed: false },
      data: { treesVerified: 0, updatedAt: NOW },
    });
    expect(trancheUpdates.get("tr-planter-90")).toEqual({
      where: { id: "tr-planter-90", isClaimed: false },
      data: { treesPlanted: 0, updatedAt: NOW },
    });
    expect(trancheUpdates.get("tr-verifier-90")).toEqual({
      where: { id: "tr-verifier-90", isClaimed: false },
      data: { treesVerified: 0, updatedAt: NOW },
    });
    expect(trancheUpdates.has("tr-planter-365")).toBe(false);
    expect(trancheUpdates.has("tr-verifier-365")).toBe(false);
  });

  it("resolveReport short-circuits downstream reversal lookup without treeMilestone.findMany", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "PENDING",
      reporterId: "reporter-1",
      milestoneId: "milestone-planting",
      reporter: { policingPoints: 1 },
      panelVotes: [],
      tree: {
        id: "tree-1",
        status: "MATURED",
        isAuthentic: true,
        archivedAt: null,
        planterId: "planter-1",
        localBountyId: "bounty-1",
        localBounty: { mode: "SURVIVAL_ESCROW" },
        rewardClaimed: true,
        planter: { points: 100 },
        milestones: [],
        verifications: [],
      },
    }));
    mock.on("participantReward.findMany", () => []);
    mock.on("rewardEpoch.findFirst", () => null);
    mock.on("treeMilestone.findFirst", () => null);
    mock.on("treeReport.updateMany", () => ({ count: 1 }));
    mock.on("adminLogAction.create", () => ({ id: "admin-log-1" }));
    mock.on("tree.count", () => 0);
    mock.on("user.findUnique", () => ({
      id: "reporter-1",
      trustScore: 40,
      trustTier: "SEEDLING",
      accurateVerifications: 0,
      totalVerifications: 0,
      stewardSuspendedUntil: null,
      createdAt: NOW,
    }));
    mock.on("user.updateMany", () => ({ count: 1 }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.policing.resolveReport(
      {
        reportId: "report-1",
        resolution: "DECLINED",
        notes: "Tree is real",
        adminUsername: "admin",
      },
      NOW,
    );
    expect(result).toMatchObject({
      ok: true,
      reportId: "report-1",
      resolution: "DECLINED",
    });
    expect(mock.callsFor("treeMilestone.findMany")).toHaveLength(0);
    expect(mock.callsFor("bountyTrancheReward.findMany")).toHaveLength(0);
  });

  it("blocks v2 milestone verifiers in createReport", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findFirst", () => ({
      id: "tree-1",
      status: "ESTABLISHED",
      archivedAt: null,
      isAuthentic: true,
      planter: { id: "planter-1" },
      verifications: [],
      milestones: [{ verifications: [{ verifierId: "reporter-1" }] }],
      reports: [],
    }));
    mock.on("user.findUnique", () => ({
      id: "reporter-1",
      username: "reporter",
      policingPoints: 2,
    }));
    mock.on("treeMilestone.count", () => 1);
    const stores = createPrismaTreeStores(mock.prisma);
    expect(
      await stores.policing.createReport(
        {
          callerId: "reporter-1",
          treeId: "tree-1",
          report: "Verifier trying to report",
        },
        NOW,
      ),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });
  });

  it("rejects an unsettled milestoneId with 400 Only settled milestones can be reported", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findFirst", () => ({
      id: "tree-1",
      status: "ESTABLISHED",
      archivedAt: null,
      isAuthentic: true,
      planter: { id: "planter-1" },
      verifications: [{ verifierId: "verifier-1" }],
      milestones: [],
      reports: [],
    }));
    mock.on("user.findUnique", () => ({
      id: "reporter-1",
      username: "reporter",
      policingPoints: 2,
    }));
    mock.on("treeMilestone.findFirst", () => ({
      id: "milestone-1",
      stage: "SURVIVAL_90D",
      status: "OPEN_LOCAL",
      verifications: [],
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.policing.createReport(
      {
        callerId: "reporter-1",
        treeId: "tree-1",
        report: "Unsettled milestone report",
        milestoneId: "milestone-1",
      },
      NOW,
    );
    expect(result).toEqual({
      ok: false,
      failure: "invalid_milestone",
      status: 400,
      message: "Only settled milestones can be reported",
    });
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
    expect(mock.callsFor("treeReport.create")).toHaveLength(0);
  });

  it("allows a planter to contest a VERIFIED_FAKE survival milestone while the tree is authentic", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findFirst", () => ({
      id: "tree-1",
      status: "ESTABLISHED",
      archivedAt: null,
      isAuthentic: true,
      planter: { id: "planter-1" },
      verifications: [],
      milestones: [],
      reports: [],
    }));
    mock.on("user.findUnique", () => ({
      id: "planter-1",
      username: "planter",
      policingPoints: 2,
    }));
    mock.on("treeMilestone.findFirst", () => ({
      id: "milestone-90",
      stage: "SURVIVAL_90D",
      status: "VERIFIED_FAKE",
      verifications: [{ verifierId: "verifier-1" }],
    }));
    mock.on("treeMilestone.count", () => 2);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("treeReport.create", () => ({ id: "report-1" }));
    mock.on("tree.update", () => ({ id: "tree-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.policing.createReport(
      {
        callerId: "planter-1",
        treeId: "tree-1",
        report: "The survival milestone verdict is wrong",
        milestoneId: "milestone-90",
      },
      NOW,
    );
    expect(result).toMatchObject({ ok: true, reportId: "report-1" });
    expect(argsAt(mock, "treeReport.create").data).toMatchObject({
      milestoneId: "milestone-90",
    });
  });

  it("revokes open-epoch shares for downstream authentic survival milestones when PLANTING flips fake", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "PENDING",
      reporterId: "reporter-1",
      milestoneId: "milestone-planting",
      reporter: { policingPoints: 1 },
      panelVotes: [],
      tree: {
        id: "tree-1",
        status: "FLAGGED",
        isAuthentic: true,
        archivedAt: null,
        planterId: "planter-1",
        localBountyId: null,
        localBounty: null,
        rewardClaimed: true,
        planter: { points: 100 },
        milestones: [
          {
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
          {
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
          {
            stage: "SURVIVAL_365D",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
        ],
        verifications: [],
      },
    }));
    mock.on("rewardEpoch.findFirst", () => ({ id: "epoch-1" }));
    mock.on("treeMilestone.findFirst", () => ({
      id: "milestone-planting",
      status: "VERIFIED_AUTHENTIC",
      stage: "PLANTING",
    }));
    mock.on("treeMilestone.findMany", () => [
      { id: "milestone-90" },
      { id: "milestone-365" },
    ]);
    mock.on("treeMilestone.count", () => 0);
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("epochShare.updateMany", () => ({ count: 1 }));
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("treeReport.updateMany", () => ({ count: 1 }));
    mock.on("tree.update", () => ({ id: "tree-1" }));
    mock.on("tree.count", () => 0);
    mock.on("user.findUnique", () => ({
      id: "planter-1",
      points: 100,
      policingPoints: 0,
      trustScore: 40,
      trustTier: "SEEDLING",
      accurateVerifications: 0,
      totalVerifications: 0,
      stewardSuspendedUntil: null,
      createdAt: NOW,
    }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("adminLogAction.create", () => ({ id: "admin-log-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.policing.resolveReport(
      {
        reportId: "report-1",
        resolution: "AGREED",
        notes: "Planting was fake",
        adminUsername: "admin",
      },
      NOW,
    );
    expect(result).toMatchObject({ ok: true, reportId: "report-1" });
    const revokedSourceIds = mock
      .callsFor("epochShare.updateMany")
      .filter(
        (call) =>
          (call.args as { data?: { status?: string } }).data?.status ===
          "REVOKED",
      )
      .map(
        (call) =>
          (call.args as { where: { sourceId: string } }).where.sourceId,
      );
    expect(revokedSourceIds).toEqual(
      expect.arrayContaining([
        "milestone-planting",
        "milestone-90",
        "milestone-365",
      ]),
    );
  });
});
