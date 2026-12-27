
import { describe, expect, it } from "vitest";

import { createPrismaTreeStores } from "@/lib/trees/adapters";

import { NOW, P2002, argsAt, createPrismaMock } from "./fixtures";

describe("createPrismaTreeStores — TreeLifecycle", () => {
  it("createTree debits points conditionally and returns the tree.create id", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({ points: 10 }));
    mock.on("tree.count", () => 0);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("tree.create", () => ({ id: "tree-created" }));
    mock.on("treeMilestone.create", () => ({ id: "milestone-created" }));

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
    mock.on("treeMilestone.count", () => 0);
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
    mock.on("treeMilestone.count", () => 0);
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

  it("addEvidence rejects legacy IMAGE uploads when the tree has any TreeMilestone", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      planterId: "planter-1",
      status: "PLANTED",
      archivedAt: null,
      _count: { mediaEvidence: 0 },
    }));
    mock.on("treeMilestone.count", () => 1);

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.addEvidence(
      {
        callerId: "planter-1",
        treeId: "tree-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: false,
      failure: "verification_v2_required",
      status: 409,
      message: "Upload photo evidence through the active milestone",
    });
    expect(mock.callsFor("media.create")).toHaveLength(0);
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
});
