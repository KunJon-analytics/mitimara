
import { describe, expect, it } from "vitest";

import { POLICING_REWARDS } from "@/config/rules";
import { createPrismaTreeStores } from "@/lib/trees/adapters";

import { NOW, argsAt, createPrismaMock } from "./fixtures";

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
    mock.on("user.findUnique", () => ({
      id: "reporter-1",
      username: "reporter",
      policingPoints: 2,
    }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("treeReport.create", () => ({ id: "report-1" }));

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
      status: { in: ["ESTABLISHED", "MATURED"] },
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
      createdAt: NOW,
      updatedAt: NOW,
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
    mock.on("user.findUnique", (args) => {
      const id = (args as { where: { id: string } }).where.id;
      if (id === "planter-1") {
        return { points: 12, policingPoints: 0 };
      }
      if (id === "verifier-1" || id === "verifier-2") {
        return { points: 2, policingPoints: 0 };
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
    const updatesByUser = new Map(
      userUpdates.map((call) => {
        const args = call.args as {
          where: { id: string };
          data: Record<string, unknown>;
        };
        return [args.where.id, args.data];
      }),
    );
    expect(updatesByUser.get("planter-1")).toEqual({ points: 0 });
    expect(updatesByUser.get("verifier-1")).toEqual({ points: 0 });
    expect(updatesByUser.get("verifier-2")).toEqual({ points: 0 });
    expect(updatesByUser.get("reporter-1")).toEqual({
      policingPoints: { increment: POLICING_REWARDS },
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
    mock.on("user.findUnique", () => ({ points: 100, policingPoints: 0 }));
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
});
