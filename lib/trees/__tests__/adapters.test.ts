import { readFileSync } from "node:fs";
import { join } from "node:path";

import { subMonths } from "date-fns";
import { describe, expect, it, vi } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  MONTHS_BEFORE_TREES_ARCHIVE,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  VERIFIER_ECOSYSTEM_REWARD,
} from "@/config/rules";
import {
  createInngestTreeEvents,
  createInngestTreeStepPort,
  createPrismaTreeStores,
  withSerializableRetry,
  type InngestStepLike,
} from "@/lib/trees/adapters";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const TREE_CODE = "123e4567-e89b-12d3-a456-426614174abc";

type RecordedCall = { path: string; args: unknown };
type Handler = (args: unknown) => unknown;

type PrismaMock = {
  prisma: PrismaClient;
  calls: RecordedCall[];
  transactionOptions: unknown[];
  on(path: string, handler: Handler): void;
  callsFor(path: string): RecordedCall[];
};

function createPrismaMock(): PrismaMock {
  const calls: RecordedCall[] = [];
  const handlers = new Map<string, Handler>();
  const transactionOptions: unknown[] = [];

  const modelOps: Record<string, readonly string[]> = {
    tree: [
      "findUnique",
      "findFirst",
      "create",
      "update",
      "updateMany",
      "count",
    ],
    user: ["findUnique", "update", "updateMany"],
    media: [
      "findUnique",
      "findFirst",
      "create",
      "delete",
      "deleteMany",
      "count",
    ],
    treeVerification: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "updateMany",
    ],
    treeReport: [
      "findUnique",
      "findFirst",
      "findMany",
      "create",
      "update",
      "updateMany",
    ],
    participantReward: [
      "findUnique",
      "findMany",
      "create",
      "update",
      "updateMany",
    ],
    adminLogAction: ["findUnique", "findFirst", "create"],
    localBounty: ["findUnique"],
  };

  const tx: Record<string, Record<string, ReturnType<typeof vi.fn>>> = {};
  for (const [model, ops] of Object.entries(modelOps)) {
    tx[model] = {};
    for (const op of ops) {
      const path = `${model}.${op}`;
      tx[model][op] = vi.fn(async (args: unknown) => {
        calls.push({ path, args });
        const handler = handlers.get(path);
        if (!handler) {
          throw new Error(`Unhandled prisma call: ${path}`);
        }
        return handler(args);
      });
    }
  }

  const prismaClient = {
    ...tx,
    $transaction: vi.fn(
      async (
        fn: (client: typeof tx) => Promise<unknown>,
        options?: unknown,
      ) => {
        transactionOptions.push(options);
        return fn(tx);
      },
    ),
  };

  return {
    prisma: prismaClient as unknown as PrismaClient,
    calls,
    transactionOptions,
    on(path, handler) {
      handlers.set(path, handler);
    },
    callsFor(path) {
      return calls.filter((call) => call.path === path);
    },
  };
}

function prismaError(code: string, message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

function argsAt(mock: PrismaMock, path: string, index = 0): Record<string, unknown> {
  const call = mock.callsFor(path)[index];
  expect(call, `expected a call to ${path}`).toBeDefined();
  return call!.args as Record<string, unknown>;
}

const P2002 = () =>
  prismaError("P2002", "Unique constraint failed on the fields: (`url`)");

describe("withSerializableRetry", () => {
  it("retries P2034 up to 3 times and succeeds on the fourth attempt", async () => {
    let attempts = 0;
    const run = vi.fn(async () => {
      attempts += 1;
      if (attempts <= 3) {
        throw prismaError("P2034", "write conflict");
      }
      return "ok";
    });

    await expect(withSerializableRetry(run)).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("rethrows non-P2034 errors immediately", async () => {
    const error = new Error("boom");
    const run = vi.fn(async () => {
      throw error;
    });

    await expect(withSerializableRetry(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("rethrows P2034 after retry exhaustion", async () => {
    const error = prismaError("P2034", "still conflicting");
    const run = vi.fn(async () => {
      throw error;
    });

    await expect(withSerializableRetry(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(4);
  });
});

describe("createPrismaTreeStores — TreeLifecycle", () => {
  it("createTree debits points conditionally and returns the tree.create id", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({ points: 10 }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("tree.create", () => ({ id: "tree-created" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.createTree(
      { callerId: "user-1", latitude: 1.5, longitude: 2.5 },
      NOW,
    );

    expect(result).toEqual({ ok: true, treeId: "tree-created" });
    expect(mock.transactionOptions).toEqual([
      { isolationLevel: "Serializable" },
    ]);

    const userUpdate = argsAt(mock, "user.updateMany");
    expect(userUpdate.where).toEqual({
      id: "user-1",
      points: { gte: 5 },
    });
    expect(userUpdate.data).toEqual({ points: { decrement: 5 } });

    const treeCreate = argsAt(mock, "tree.create");
    expect(treeCreate.data).toMatchObject({
      planterId: "user-1",
      latitude: 1.5,
      longitude: 2.5,
      status: "PLANTED",
    });
    expect(treeCreate.select).toEqual({ id: true });
  });

  it("editTreeInfo guards planterId, archivedAt: null, and editable statuses", async () => {
    const mock = createPrismaMock();
    mock.on("tree.updateMany", () => ({ count: 1 }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.editTreeInfo(
      {
        callerId: "planter-1",
        treeId: "tree-1",
        additionalInfo: "new info",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      treeId: "tree-1",
      updatedAt: NOW,
    });

    const update = argsAt(mock, "tree.updateMany");
    expect(update.where).toEqual({
      id: "tree-1",
      planterId: "planter-1",
      archivedAt: null,
      status: { in: ["PLANTED", "LISTED"] },
    });
    expect(update.data).toEqual({
      additionalInfo: "new info",
      updatedAt: NOW,
    });
  });

  it("editTreeInfo classifies a missed conditional update as tree_not_editable", async () => {
    const mock = createPrismaMock();
    mock.on("tree.updateMany", () => ({ count: 0 }));
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      planterId: "planter-1",
      status: "VERIFYING",
      archivedAt: null,
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.editTreeInfo(
      { callerId: "planter-1", treeId: "tree-1" },
      NOW,
    );

    expect(result).toEqual({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
      message: "Tree is not editable",
    });
  });

  it("addEvidence checks archivedAt: null + editable status + count < 2, sets LISTED", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      planterId: "planter-1",
      status: "PLANTED",
      archivedAt: null,
      _count: { mediaEvidence: 1 },
    }));
    mock.on("media.create", () => ({ id: "media-new" }));
    mock.on("tree.update", () => ({ id: "tree-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.addEvidence(
      {
        callerId: "planter-1",
        treeId: "tree-1",
        url: "https://cdn.example.com/evidence.jpg",
        type: "IMAGE",
        handle: "handle-1",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      treeId: "tree-1",
      evidenceId: "media-new",
    });

    const treeLookup = argsAt(mock, "tree.findUnique");
    expect(treeLookup.where).toEqual({ id: "tree-1" });
    expect(treeLookup.select).toMatchObject({
      id: true,
      planterId: true,
      status: true,
      archivedAt: true,
      _count: { select: { mediaEvidence: true } },
    });

    const mediaCreate = argsAt(mock, "media.create");
    expect(mediaCreate.data).toEqual({
      url: "https://cdn.example.com/evidence.jpg",
      type: "IMAGE",
      handle: "handle-1",
      treeId: "tree-1",
    });

    const treeUpdate = argsAt(mock, "tree.update");
    expect(treeUpdate.where).toEqual({ id: "tree-1" });
    expect(treeUpdate.data).toEqual({ status: "LISTED", updatedAt: NOW });
  });

  it("addEvidence rejects at max evidence before creating media", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      planterId: "planter-1",
      status: "LISTED",
      archivedAt: null,
      _count: { mediaEvidence: 2 },
    }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.addEvidence(
      {
        callerId: "planter-1",
        treeId: "tree-1",
        url: "https://cdn.example.com/evidence.jpg",
        type: "IMAGE",
        handle: "handle-1",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: false,
      failure: "max_evidence_reached",
      status: 409,
      message: "Maximum number of tree evidence items reached",
    });
    expect(mock.callsFor("media.create")).toHaveLength(0);
  });

  it("addEvidence maps P2002 to duplicate_evidence without a cleanup flag", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      planterId: "planter-1",
      status: "PLANTED",
      archivedAt: null,
      _count: { mediaEvidence: 0 },
    }));
    mock.on("media.create", () => {
      throw P2002();
    });

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.addEvidence(
      {
        callerId: "planter-1",
        treeId: "tree-1",
        url: "https://cdn.example.com/duplicate.jpg",
        type: "IMAGE",
        handle: "handle-1",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
      message: "Media with this URL already exists",
    });
    expect(mock.callsFor("tree.update")).toHaveLength(0);
  });

  it("deleteEvidence includes archivedAt: null, counts remaining, and flips LISTED → PLANTED conditionally", async () => {
    const mock = createPrismaMock();
    mock.on("media.findUnique", () => ({
      id: "media-1",
      url: "https://cdn.example.com/evidence.jpg",
      type: "IMAGE",
      handle: "handle-1",
      treeId: "tree-1",
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
      },
    }));
    mock.on("media.deleteMany", () => ({ count: 1 }));
    mock.on("media.count", () => 0);
    mock.on("tree.updateMany", () => ({ count: 1 }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.deleteEvidence(
      { callerId: "planter-1", evidenceId: "media-1" },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      evidenceId: "media-1",
      url: "https://cdn.example.com/evidence.jpg",
      type: "IMAGE",
      handle: "handle-1",
    });

    const mediaLookup = argsAt(mock, "media.findUnique");
    expect(mediaLookup.where).toEqual({ id: "media-1" });
    expect(mediaLookup.select).toMatchObject({
      id: true,
      url: true,
      type: true,
      handle: true,
      treeId: true,
    });

    const mediaDelete = argsAt(mock, "media.deleteMany");
    expect(mediaDelete.where).toMatchObject({
      id: "media-1",
      tree: {
        planterId: "planter-1",
        archivedAt: null,
        status: { in: ["PLANTED", "LISTED"] },
      },
    });

    const count = argsAt(mock, "media.count");
    expect(count.where).toEqual({ treeId: "tree-1" });

    const treeUpdate = argsAt(mock, "tree.updateMany");
    expect(treeUpdate.where).toEqual({ id: "tree-1", status: "LISTED" });
    expect(treeUpdate.data).toEqual({ status: "PLANTED", updatedAt: NOW });
  });

  it("deleteEvidence does not flip LISTED → PLANTED when other media remains", async () => {
    const mock = createPrismaMock();
    mock.on("media.findUnique", () => ({
      id: "media-1",
      url: "https://cdn.example.com/evidence.jpg",
      type: "IMAGE",
      handle: null,
      treeId: "tree-1",
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
      },
    }));
    mock.on("media.deleteMany", () => ({ count: 1 }));
    mock.on("media.count", () => 1);

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.deleteEvidence(
      { callerId: "planter-1", evidenceId: "media-1" },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      evidenceId: "media-1",
      url: "https://cdn.example.com/evidence.jpg",
      type: "IMAGE",
      handle: null,
    });
    expect(mock.callsFor("tree.updateMany")).toHaveLength(0);
  });

  it("submitVerification runs Serializable, checks archivedAt: null, debits points >= 3, and stores media", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({ id: "verifier-1", points: 10 }));
    mock.on("tree.findFirst", () => ({
      id: "tree-1",
      code: TREE_CODE,
      planterId: "planter-1",
      status: "LISTED",
      archivedAt: null,
    }));
    mock.on("treeVerification.findMany", () => []);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("tree.update", () => ({ id: "tree-1" }));
    mock.on("treeVerification.create", () => ({ id: "verification-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.submitVerification(
      {
        callerId: "verifier-1",
        treeId: "tree-1",
        code: "174abc",
        isAuthentic: true,
        type: "IMAGE",
        url: "https://cdn.example.com/verification.jpg",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      verificationId: "verification-1",
      treeId: "tree-1",
      treeStatus: "VERIFYING",
    });
    expect(mock.transactionOptions).toEqual([
      { isolationLevel: "Serializable" },
    ]);

    const treeLookup = argsAt(mock, "tree.findFirst");
    expect(treeLookup.where).toEqual({ id: "tree-1", archivedAt: null });

    const debit = argsAt(mock, "user.updateMany");
    expect(debit.where).toEqual({ id: "verifier-1", points: { gte: 3 } });
    expect(debit.data).toEqual({ points: { decrement: 3 } });

    const treeUpdate = argsAt(mock, "tree.update");
    expect(treeUpdate.where).toEqual({ id: "tree-1" });
    expect(treeUpdate.data).toEqual({
      status: "VERIFYING",
      updatedAt: NOW,
    });

    const verificationCreate = argsAt(mock, "treeVerification.create");
    expect(verificationCreate.data).toMatchObject({
      treeId: "tree-1",
      verifierId: "verifier-1",
      treeIsAuthentic: true,
      additionalInfo: null,
      mediaEvidence: {
        create: {
          type: "IMAGE",
          url: "https://cdn.example.com/verification.jpg",
        },
      },
    });
  });

  it("submitVerification transitions to VERIFIED with quorum and maps verification media P2002 cleanly", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({ id: "verifier-2", points: 10 }));
    mock.on("tree.findFirst", () => ({
      id: "tree-1",
      code: TREE_CODE,
      planterId: "planter-1",
      status: "VERIFYING",
      archivedAt: null,
    }));
    mock.on("treeVerification.findMany", () => [{ treeIsAuthentic: true }]);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("tree.update", () => ({ id: "tree-1" }));
    mock.on("treeVerification.create", () => ({ id: "verification-2" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.submitVerification(
      {
        callerId: "verifier-2",
        treeId: "tree-1",
        code: TREE_CODE,
        isAuthentic: true,
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      verificationId: "verification-2",
      treeId: "tree-1",
      treeStatus: "VERIFIED",
    });
    const treeUpdate = argsAt(mock, "tree.update");
    expect(treeUpdate.data).toEqual({
      status: "VERIFIED",
      isAuthentic: true,
      dateVerified: NOW,
      updatedAt: NOW,
    });

    const duplicateMock = createPrismaMock();
    duplicateMock.on("user.findUnique", () => ({
      id: "verifier-2",
      points: 10,
    }));
    duplicateMock.on("tree.findFirst", () => ({
      id: "tree-1",
      code: TREE_CODE,
      planterId: "planter-1",
      status: "LISTED",
      archivedAt: null,
    }));
    duplicateMock.on("treeVerification.findMany", () => []);
    duplicateMock.on("user.updateMany", () => ({ count: 1 }));
    duplicateMock.on("tree.update", () => ({ id: "tree-1" }));
    duplicateMock.on("treeVerification.create", () => {
      throw P2002();
    });

    const duplicateStores = createPrismaTreeStores(duplicateMock.prisma);
    const duplicate = await duplicateStores.lifecycle.submitVerification(
      {
        callerId: "verifier-2",
        treeId: "tree-1",
        code: "174abc",
        isAuthentic: true,
        type: "IMAGE",
        url: "https://cdn.example.com/duplicate.jpg",
      },
      NOW,
    );

    expect(duplicate).toEqual({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
      message: "Media with this URL already exists",
    });
  });
});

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
      report: null,
    }));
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
      status: "MATURED",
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

  it("archiveOutdated combines report and status OR clauses inside AND with a single cutoff", async () => {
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
        {
          OR: [
            { report: { is: null } },
            { report: { is: { status: { not: "PENDING" } } } },
          ],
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

describe("Inngest tree adapters", () => {
  it("createInngestTreeEvents forwards events to the sender", async () => {
    const send = vi.fn(async () => undefined);
    const events = createInngestTreeEvents(send);
    const event = {
      id: "tree/tree.planted:tree-1",
      name: "tree/tree.planted",
      data: { treeId: "tree-1" },
    } as const;

    await events.send(event);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(event);
  });

  it("createInngestTreeStepPort calls 2-arg step.sendEvent(stepId, event) verbatim", async () => {
    const sendEvent = vi.fn(
      async (stepId: string, event: unknown): Promise<unknown> => {
        void stepId;
        void event;
        return undefined;
      },
    );
    let runCalls = 0;
    const step: InngestStepLike = {
      run: async <T>(id: string, fn: () => Promise<T>): Promise<T> => {
        runCalls += 1;
        expect(id).toBe("step-run-1");
        return fn();
      },
      sendEvent: sendEvent as unknown as InngestStepLike["sendEvent"],
    };
    const port = createInngestTreeStepPort(step);
    const event = {
      id: "tree/tree.planted:tree-1",
      name: "tree/tree.planted",
      data: { treeId: "tree-1" },
    } as const;

    await port.emit("step-emit-1", event);
    await expect(port.run("step-run-1", async () => 42)).resolves.toBe(42);

    expect(sendEvent).toHaveBeenCalledTimes(1);
    expect(sendEvent.mock.calls[0]).toHaveLength(2);
    expect(sendEvent.mock.calls[0]?.[0]).toBe("step-emit-1");
    expect(sendEvent.mock.calls[0]?.[1]).toBe(event);
    expect(runCalls).toBe(1);
  });
});

describe("zero-env isolation for lib/trees seam", () => {
  const ROOT = process.cwd();
  const ZERO_ENV_FILES = [
    "lib/trees/types.ts",
    "lib/trees/rules.ts",
    "lib/trees/core.ts",
    "lib/trees/workers.ts",
    "lib/trees/adapters.ts",
    "lib/trees/testing.ts",
  ];
  const FORBIDDEN_RUNTIME_IMPORT_PATTERNS: RegExp[] = [
    /^@\/env\.mjs$/,
    /^@\/lib\/prisma$/,
    /^@\/inngest\/client$/,
    /^next(?:\/|$)/,
    /^@\/components(?:\/|$)/,
    /^@\/lib\/tree\/constants$/,
    /^@\/config\/site$/,
  ];

  function isClauseTypeOnly(clause: string): boolean {
    const match = clause.match(/^\{\s*([\s\S]*)\s*\}$/);
    if (!match) return false;
    const specifiers = match[1]
      .split(",")
      .map((specifier) => specifier.trim())
      .filter(Boolean);
    return (
      specifiers.length > 0 &&
      specifiers.every((specifier) => /^type\s+/.test(specifier))
    );
  }

  function collectRuntimeImports(source: string): string[] {
    const imports: string[] = [];

    const staticImportRe =
      /(?:^|\n)[ \t]*(?:import|export)\s+(type\s+)?(?:([^;]*?)\s+from\s+)?["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = staticImportRe.exec(source)) !== null) {
      const [, typeKeyword, clause, moduleSource] = match;
      if (typeKeyword) continue;
      if (clause && isClauseTypeOnly(clause)) continue;
      imports.push(moduleSource);
    }

    const dynamicImportRe = /\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g;
    while ((match = dynamicImportRe.exec(source)) !== null) {
      imports.push(match[1]);
    }

    return imports;
  }

  it.each(ZERO_ENV_FILES)(
    "%s has zero forbidden runtime imports",
    (file) => {
      const source = readFileSync(join(ROOT, file), "utf8");
      const runtimeImports = collectRuntimeImports(source);
      const forbidden = runtimeImports.filter((moduleSource) =>
        FORBIDDEN_RUNTIME_IMPORT_PATTERNS.some((pattern) =>
          pattern.test(moduleSource),
        ),
      );
      expect(forbidden).toEqual([]);
    },
  );

  it("dynamically imports all six env-free tree modules without .env", async () => {
    const modules = await Promise.all([
      import("@/lib/trees/types"),
      import("@/lib/trees/rules"),
      import("@/lib/trees/core"),
      import("@/lib/trees/workers"),
      import("@/lib/trees/adapters"),
      import("@/lib/trees/testing"),
    ]);

    expect(modules).toHaveLength(6);
    expect(
      typeof (modules[4] as { createPrismaTreeStores?: unknown })
        .createPrismaTreeStores,
    ).toBe("function");
  });
});
