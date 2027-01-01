
import { subMonths } from "date-fns";
import { describe, expect, it } from "vitest";

import {
  MONTHS_BEFORE_TREES_ARCHIVE,
  PLANTER_ECOSYSTEM_REWARD,
  VERIFIER_ECOSYSTEM_REWARD,
} from "@/config/rules";
import { createPrismaTreeStores } from "@/lib/trees/adapters";

import { NOW, argsAt, createPrismaMock } from "./fixtures";

describe("createPrismaTreeStores — TreeWorkers", () => {
  it("completeVerification runs Serializable, transitions VERIFIED → MATURED conditionally, credits points, and skips claimed rewards", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      status: "VERIFIED",
      isAuthentic: true,
      planterId: "planter-1",
      localBountyId: "bounty-1",
      rewardClaimed: false,
      mediaEvidence: [{ url: "https://cdn.example.com/evidence.jpg", type: "IMAGE" }],
      verifications: [
        {
          id: "ver-1",
          verifierId: "verifier-1",
          treeIsAuthentic: true,
          rewardClaimed: false,
        },
      ],
    }));
    mock.on("treeMilestone.count", () => 0);
    mock.on("participantReward.findMany", () => [
      {
        userId: "planter-1",
        isClaimed: true,
        treesPlanted: 1,
        treesVerified: 0,
      },
    ]);
    mock.on("tree.updateMany", () => ({ count: 1 }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("treeVerification.updateMany", () => ({ count: 1 }));
    mock.on("participantReward.findUnique", () => null);
    mock.on("participantReward.create", () => ({ id: "reward-created" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.workers.completeVerification("tree-1", NOW);

    expect(result).toEqual({
      outcome: "matured",
      treeId: "tree-1",
      treeIsAuthentic: true,
      mediaEvidence: [
        { url: "https://cdn.example.com/evidence.jpg", type: "IMAGE" },
      ],
    });
    expect(mock.transactionOptions).toEqual([
      { isolationLevel: "Serializable" },
    ]);

    const treeTransition = argsAt(mock, "tree.updateMany");
    expect(treeTransition.where).toEqual({
      id: "tree-1",
      status: "VERIFIED",
    });
    expect(treeTransition.data).toEqual({
      status: "MATURED",
      isAuthentic: true,
      rewardClaimed: true,
      updatedAt: NOW,
    });

    const userUpdates = mock.callsFor("user.updateMany");
    expect(userUpdates).toHaveLength(2);
    expect(argsAt(mock, "user.updateMany", 0)).toEqual({
      where: { id: "planter-1" },
      data: { points: { increment: PLANTER_ECOSYSTEM_REWARD } },
    });
    expect(argsAt(mock, "user.updateMany", 1)).toEqual({
      where: { id: "verifier-1" },
      data: { points: { increment: VERIFIER_ECOSYSTEM_REWARD } },
    });

    const verifierUpdate = argsAt(mock, "treeVerification.updateMany");
    expect(verifierUpdate.where).toEqual({
      id: "ver-1",
      verifierId: "verifier-1",
    });
    expect(verifierUpdate.data).toEqual({
      rewardClaimed: true,
      updatedAt: NOW,
    });

    // planter reward isClaimed: true -> skipped, verifier reward missing -> created
    expect(mock.callsFor("participantReward.create")).toHaveLength(1);
    const rewardCreate = argsAt(mock, "participantReward.create");
    expect(rewardCreate.data).toEqual({
      localBountyId: "bounty-1",
      userId: "verifier-1",
      treesPlanted: 0,
      treesVerified: 1,
      isClaimed: false,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it("completeVerification on a SURVIVAL_ESCROW tree does not write legacy participant rewards", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      status: "VERIFIED",
      isAuthentic: true,
      planterId: "planter-1",
      localBountyId: "bounty-1",
      localBounty: { mode: "SURVIVAL_ESCROW" },
      rewardClaimed: false,
      mediaEvidence: [],
      planter: { points: 0 },
      verifications: [
        {
          id: "ver-1",
          verifierId: "verifier-1",
          treeIsAuthentic: true,
          rewardClaimed: false,
          verifier: { points: 0 },
        },
      ],
    }));
    mock.on("treeMilestone.count", () => 0);
    mock.on("participantReward.findMany", () => []);
    mock.on("tree.updateMany", () => ({ count: 1 }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("treeVerification.updateMany", () => ({ count: 1 }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.workers.completeVerification("tree-1", NOW);

    expect(result).toMatchObject({
      outcome: "matured",
      treeId: "tree-1",
      treeIsAuthentic: true,
    });
    const treeQuery = argsAt(mock, "tree.findUnique");
    expect(treeQuery.select).toMatchObject({
      localBounty: { select: { mode: true } },
    });
    expect(mock.callsFor("participantReward.create")).toHaveLength(0);
    expect(mock.callsFor("participantReward.updateMany")).toHaveLength(0);
  });

  it("loads and respects planter/verifier points for the 500 maturity soft cap", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      status: "VERIFIED",
      isAuthentic: true,
      planterId: "planter-1",
      localBountyId: null,
      rewardClaimed: false,
      mediaEvidence: [],
      planter: { points: 500 },
      verifications: [
        {
          id: "ver-1",
          verifierId: "verifier-1",
          treeIsAuthentic: true,
          rewardClaimed: false,
          verifier: { points: 497 },
        },
      ],
    }));
    mock.on("treeMilestone.count", () => 0);
    mock.on("tree.updateMany", () => ({ count: 1 }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("treeVerification.updateMany", () => ({ count: 1 }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.workers.completeVerification("tree-1", NOW);

    expect(result).toEqual({
      outcome: "matured",
      treeId: "tree-1",
      treeIsAuthentic: true,
      mediaEvidence: [],
    });
    const treeQuery = argsAt(mock, "tree.findUnique");
    expect(treeQuery.select).toMatchObject({
      planter: { select: { points: true } },
      verifications: {
        select: {
          verifier: { select: { points: true } },
        },
      },
    });
    const userUpdates = mock.callsFor("user.updateMany");
    expect(userUpdates).toHaveLength(1);
    expect(argsAt(mock, "user.updateMany", 0)).toEqual({
      where: { id: "verifier-1" },
      data: { points: { increment: 3 } },
    });
  });

  it("clamps negative legacy bounty counts to zero on increment in completeVerification", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      status: "VERIFIED",
      isAuthentic: true,
      planterId: "planter-1",
      localBountyId: "bounty-1",
      rewardClaimed: false,
      mediaEvidence: [],
      verifications: [
        {
          id: "ver-1",
          verifierId: "verifier-1",
          treeIsAuthentic: true,
          rewardClaimed: false,
        },
      ],
    }));
    mock.on("treeMilestone.count", () => 0);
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
    mock.on("tree.updateMany", () => ({ count: 1 }));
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

    const stores = createPrismaTreeStores(mock.prisma);
    await expect(
      stores.workers.completeVerification("tree-1", NOW),
    ).resolves.toMatchObject({ outcome: "matured" });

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

  it("completeVerification ignores any Tree that has a TreeMilestone", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      status: "VERIFIED",
      isAuthentic: true,
      planterId: "planter-1",
      localBountyId: null,
      rewardClaimed: false,
      mediaEvidence: [],
      verifications: [],
    }));
    mock.on("treeMilestone.count", () => 1);

    const stores = createPrismaTreeStores(mock.prisma);
    await expect(
      stores.workers.completeVerification("tree-1", NOW),
    ).resolves.toEqual({ outcome: "ignored" });
    expect(mock.callsFor("tree.updateMany")).toHaveLength(0);
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
  });

  it("archiveOutdated excludes trees with pending reports and combines status clauses inside AND with a single cutoff", async () => {
    const mock = createPrismaMock();
    mock.on("tree.updateMany", () => ({ count: 2 }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.workers.archiveOutdated(NOW);

    expect(result).toEqual({ archivedCount: 2 });
    expect(mock.transactionOptions).toEqual([
      { isolationLevel: "Serializable" },
    ]);

    const update = argsAt(mock, "tree.updateMany");
    expect(update.where).toEqual({
      archivedAt: null,
      updatedAt: {
        lt: subMonths(NOW, MONTHS_BEFORE_TREES_ARCHIVE),
      },
      AND: [
        { reports: { none: { status: "PENDING" } } },
        {
          milestones: {
            none: {
              status: {
                in: ["AI_SCREENING", "AI_PENDING_RETRY", "OPEN_JURY"],
              },
            },
          },
        },
        {
          OR: [
            { status: { in: ["PLANTED", "LISTED"] } },
            { status: "MATURED", isAuthentic: false },
          ],
        },
      ],
    });
    expect(update.data).toEqual({ archivedAt: NOW, updatedAt: NOW });
  });

  it("getReportContext reads the latest report from reports", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      isAuthentic: true,
      reports: [
        {
          id: "report-2",
          report: "Latest report",
          reporter: { username: "reporter" },
        },
      ],
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    const context = await stores.workers.getReportContext("tree-1");

    expect(context).toEqual({
      reportId: "report-2",
      treeId: "tree-1",
      report: "Latest report",
      reporterUsername: "reporter",
      treeIsAuthentic: true,
    });
    const treeQuery = argsAt(mock, "tree.findUnique");
    expect(treeQuery.select).toMatchObject({
      reports: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    });
  });

  it("getReportContext returns null when the tree has no reports", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      isAuthentic: true,
      reports: [],
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    await expect(
      stores.workers.getReportContext("tree-1"),
    ).resolves.toBeNull();
  });

  it("getReportResolutionContext reads notes from AdminLogAction and returns post-flip tree.isAuthentic", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "AGREED",
      resolver: "admin",
      tree: {
        id: "tree-1",
        isAuthentic: false,
        archivedAt: null,
      },
    }));
    mock.on("adminLogAction.findFirst", () => ({ reason: "Looked fake" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const context = await stores.workers.getReportResolutionContext("report-1");

    expect(context).toEqual({
      reportId: "report-1",
      resolution: "AGREED",
      resolver: "admin",
      notes: "Looked fake",
      treeId: "tree-1",
      treeIsAuthentic: false,
      treeArchivedAt: null,
      milestoneStage: null,
      milestoneStatus: null,
    });

    const logLookup = argsAt(mock, "adminLogAction.findFirst");
    expect(logLookup.where).toEqual({
      action: "REPORT_RESOLUTION_report-1",
    });
  });

  it("getReportResolutionContext returns null for PENDING reports", async () => {
    const mock = createPrismaMock();
    mock.on("treeReport.findUnique", () => ({
      id: "report-1",
      status: "PENDING",
      resolver: null,
      tree: { id: "tree-1", isAuthentic: false, archivedAt: null },
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    await expect(
      stores.workers.getReportResolutionContext("report-1"),
    ).resolves.toBeNull();
    expect(mock.callsFor("adminLogAction.findFirst")).toHaveLength(0);
  });
});
