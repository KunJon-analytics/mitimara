
import { describe, expect, it } from "vitest";

import { POLICING_REWARDS } from "@/config/rules";
import { createPrismaTreeStores } from "@/lib/trees/adapters";

import { NOW, argsAt, createPrismaMock } from "./fixtures";

describe("createPrismaTreeStores — TreeWorkers", () => {
  it("settleLegacyResolvedReport settles an unprocessed legacy AGREED report in one Serializable tx and is idempotent once AdminLogAction exists", async () => {
    const mock = createPrismaMock();
    let treeIsAuthentic = true;
    let settled = false;
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "AGREED",
      resolver: "admin",
      reporterId: "reporter-1",
      reporter: { policingPoints: 1 },
      tree: {
        id: "tree-1",
        isAuthentic: treeIsAuthentic,
        archivedAt: null,
        planterId: "planter-1",
        localBountyId: "bounty-1",
        rewardClaimed: true,
        planter: { points: 40 },
        verifications: [
          {
            id: "ver-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            rewardClaimed: true,
            verifier: { points: 10 },
          },
        ],
      },
    }));
    mock.on("adminLogAction.findFirst", () =>
      settled ? { reason: "Legacy note" } : null,
    );
    mock.on("participantReward.findMany", () => [
      {
        userId: "planter-1",
        isClaimed: false,
        treesPlanted: 2,
        treesVerified: 0,
      },
      {
        userId: "verifier-1",
        isClaimed: false,
        treesPlanted: 0,
        treesVerified: 1,
      },
    ]);
    mock.on("tree.update", (args) => {
      const data = (args as { data: { isAuthentic?: boolean } }).data;
      if (data.isAuthentic !== undefined) {
        treeIsAuthentic = data.isAuthentic;
      }
      return { id: "tree-1" };
    });
    mock.on("user.findUnique", (args) => {
      const id = (args as { where: { id: string } }).where.id;
      if (id === "planter-1") {
        return { points: 40, policingPoints: 0 };
      }
      if (id === "verifier-1") {
        return { points: 10, policingPoints: 0 };
      }
      return { points: 10, policingPoints: 0 };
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
          treesPlanted: 2,
          treesVerified: 0,
        };
      }
      if (userId === "verifier-1") {
        return {
          id: "reward-verifier",
          isClaimed: false,
          treesPlanted: 0,
          treesVerified: 1,
        };
      }
      throw new Error(`unexpected reward lookup: ${userId}`);
    });
    mock.on("participantReward.updateMany", () => ({ count: 1 }));
    mock.on("adminLogAction.create", () => {
      settled = true;
      return { id: "admin-log-1" };
    });

    const stores = createPrismaTreeStores(mock.prisma);
    const first = await stores.workers.settleLegacyResolvedReport(
      "report-1",
      "Legacy note",
      NOW,
    );

    expect(first).toEqual({
      reportId: "report-1",
      resolution: "AGREED",
      resolver: "admin",
      notes: "Legacy note",
      treeId: "tree-1",
      reporterId: "reporter-1",
      planterId: "planter-1",
      treeWasAuthentic: true,
    });
    expect(mock.transactionOptions).toEqual([
      { isolationLevel: "Serializable" },
    ]);
    expect(argsAt(mock, "treeReport.findUnique").where).toEqual({
      id: "report-1",
    });
    expect(argsAt(mock, "adminLogAction.findFirst").where).toEqual({
      action: "REPORT_RESOLUTION_report-1",
    });
    expect(argsAt(mock, "tree.update").data).toEqual({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
      updatedAt: NOW,
    });

    const userUpdates = mock.callsFor("user.updateMany");
    const updatesByUser = new Map(
      userUpdates.map((call) => {
        const args = call.args as {
          where: { id: string };
          data: Record<string, unknown>;
        };
        return [args.where.id, args.data];
      }),
    );
    expect(updatesByUser.get("planter-1")).toEqual({ points: 10 });
    expect(updatesByUser.get("reporter-1")).toEqual({
      policingPoints: { increment: POLICING_REWARDS },
    });
    expect(updatesByUser.get("verifier-1")).toEqual({ points: 4 });

    const verificationUpdate = argsAt(mock, "treeVerification.updateMany");
    expect(verificationUpdate.where).toEqual({
      id: "ver-1",
      verifierId: "verifier-1",
    });
    expect(verificationUpdate.data).toEqual({
      rewardClaimed: false,
      updatedAt: NOW,
    });

    const rewardUpdates = new Map(
      mock.callsFor("participantReward.updateMany").map((call) => {
        const args = call.args as {
          where: { id: string };
          data: Record<string, unknown>;
        };
        return [args.where.id, args.data];
      }),
    );
    expect(rewardUpdates.get("reward-planter")).toEqual({
      treesPlanted: 1,
      updatedAt: NOW,
    });
    expect(rewardUpdates.get("reward-verifier")).toEqual({
      treesVerified: 0,
      updatedAt: NOW,
    });

    expect(argsAt(mock, "adminLogAction.create").data).toEqual({
      action: "REPORT_RESOLUTION_report-1",
      reason: "Legacy note",
      admin: "admin",
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(mock.callsFor("treeReport.updateMany")).toHaveLength(0);

    const writeCountsAfterFirst = {
      treeUpdate: mock.callsFor("tree.update").length,
      userUpdate: mock.callsFor("user.updateMany").length,
      verificationUpdate: mock.callsFor("treeVerification.updateMany").length,
      rewardFindMany: mock.callsFor("participantReward.findMany").length,
      rewardUpdate: mock.callsFor("participantReward.updateMany").length,
      adminCreate: mock.callsFor("adminLogAction.create").length,
    };
    const second = await stores.workers.settleLegacyResolvedReport(
      "report-1",
      "",
      NOW,
    );

    expect(second).toEqual({
      reportId: "report-1",
      resolution: "AGREED",
      resolver: "admin",
      notes: "Legacy note",
      treeId: "tree-1",
      reporterId: "reporter-1",
      planterId: "planter-1",
      treeWasAuthentic: true,
    });
    expect(mock.callsFor("tree.update")).toHaveLength(
      writeCountsAfterFirst.treeUpdate,
    );
    expect(mock.callsFor("user.updateMany")).toHaveLength(
      writeCountsAfterFirst.userUpdate,
    );
    expect(mock.callsFor("treeVerification.updateMany")).toHaveLength(
      writeCountsAfterFirst.verificationUpdate,
    );
    expect(mock.callsFor("participantReward.findMany")).toHaveLength(
      writeCountsAfterFirst.rewardFindMany,
    );
    expect(mock.callsFor("participantReward.updateMany")).toHaveLength(
      writeCountsAfterFirst.rewardUpdate,
    );
    expect(mock.callsFor("adminLogAction.create")).toHaveLength(
      writeCountsAfterFirst.adminCreate,
    );
  });

  it("getReportResolutionContext returns milestoneStage and milestoneStatus from the report milestone", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "AGREED",
      resolver: "admin",
      milestone: { stage: "SURVIVAL_90D", status: "VERIFIED_FAKE" },
      tree: {
        id: "tree-1",
        isAuthentic: true,
        archivedAt: null,
      },
    }));
    mock.on("adminLogAction.findFirst", () => ({ reason: "Survival fake" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const context = await stores.workers.getReportResolutionContext("report-1");

    expect(context).toEqual({
      reportId: "report-1",
      resolution: "AGREED",
      resolver: "admin",
      notes: "Survival fake",
      treeId: "tree-1",
      treeIsAuthentic: true,
      treeArchivedAt: null,
      milestoneStage: "SURVIVAL_90D",
      milestoneStatus: "VERIFIED_FAKE",
    });
    expect(argsAt(mock, "treeReport.findUnique").select).toMatchObject({
      milestone: { select: { stage: true, status: true } },
    });
  });

  it("settleLegacyResolvedReport existing-log branch uses post-flip milestone.status for survival reports", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "AGREED",
      resolver: "admin",
      reporterId: "reporter-1",
      reporter: { policingPoints: 1 },
      milestone: { stage: "SURVIVAL_90D", status: "VERIFIED_FAKE" },
      tree: {
        id: "tree-1",
        isAuthentic: true,
        archivedAt: NOW,
        planterId: "planter-1",
        localBountyId: "bounty-1",
        rewardClaimed: false,
        planter: { points: 0 },
        verifications: [],
      },
    }));
    mock.on("adminLogAction.findFirst", () => ({
      reason: "Stored legacy notes",
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.workers.settleLegacyResolvedReport(
      "report-1",
      "",
      NOW,
    );

    expect(result).toEqual({
      reportId: "report-1",
      resolution: "AGREED",
      resolver: "admin",
      notes: "Stored legacy notes",
      treeId: "tree-1",
      reporterId: "reporter-1",
      planterId: "planter-1",
      treeWasAuthentic: true,
    });
    expect(argsAt(mock, "treeReport.findUnique").select).toMatchObject({
      milestone: { select: { stage: true, status: true } },
    });
    expect(mock.callsFor("adminLogAction.create")).toHaveLength(0);
    expect(mock.callsFor("tree.update")).toHaveLength(0);
  });

  it("settleLegacyResolvedReport returns an existing AdminLogAction resolution with zero writes and inverts post-flip tree.isAuthentic for AGREED", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "AGREED",
      resolver: "admin",
      reporterId: "reporter-1",
      reporter: { policingPoints: 1 },
      tree: {
        id: "tree-1",
        isAuthentic: false,
        archivedAt: NOW,
        planterId: "planter-1",
        localBountyId: "bounty-1",
        rewardClaimed: false,
        planter: { points: 0 },
        verifications: [],
      },
    }));
    mock.on("adminLogAction.findFirst", () => ({
      reason: "Stored legacy notes",
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.workers.settleLegacyResolvedReport(
      "report-1",
      "",
      NOW,
    );

    expect(result).toEqual({
      reportId: "report-1",
      resolution: "AGREED",
      resolver: "admin",
      notes: "Stored legacy notes",
      treeId: "tree-1",
      reporterId: "reporter-1",
      planterId: "planter-1",
      treeWasAuthentic: true,
    });
    expect(mock.callsFor("adminLogAction.create")).toHaveLength(0);
    expect(mock.callsFor("tree.update")).toHaveLength(0);
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
    expect(mock.callsFor("treeVerification.updateMany")).toHaveLength(0);
    expect(mock.callsFor("participantReward.findMany")).toHaveLength(0);
    expect(mock.callsFor("participantReward.updateMany")).toHaveLength(0);
  });
});
