
import { describe, expect, it } from "vitest";

import { createPrismaTreeStores } from "@/lib/trees/adapters";

import { NOW, P2002, TREE_CODE, argsAt, createPrismaMock } from "./fixtures";

describe("createPrismaTreeStores — TreeLifecycle", () => {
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
    mock.on("treeMilestone.count", () => 0);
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
    mock.on("treeMilestone.count", () => 0);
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
    duplicateMock.on("treeMilestone.count", () => 0);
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

  it("submitVerification returns 409 verification_v2_required when the tree has any TreeMilestone", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({ id: "verifier-1", points: 10 }));
    mock.on("tree.findFirst", () => ({
      id: "tree-1",
      code: TREE_CODE,
      planterId: "planter-1",
      status: "LISTED",
      archivedAt: null,
    }));
    mock.on("treeMilestone.count", () => 1);

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.submitVerification(
      {
        callerId: "verifier-1",
        treeId: "tree-1",
        code: "174abc",
        isAuthentic: true,
      },
      NOW,
    );

    expect(result).toEqual({
      ok: false,
      failure: "verification_v2_required",
      status: 409,
      message: "Use v2 local or jury verification for this tree",
    });
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
    expect(mock.callsFor("treeVerification.create")).toHaveLength(0);
  });
});
