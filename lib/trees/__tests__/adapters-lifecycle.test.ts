
import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";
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
    mock.on("tree.findUnique", () => ({
      planterId: "planter-1",
      status: "PLANTED",
      archivedAt: null,
      milestones: [],
    }));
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
      milestones: [],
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

  it("addEvidence keeps v2 Tree.status unchanged for supplemental VIDEO uploads", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      planterId: "planter-1",
      status: "PLANTED",
      archivedAt: null,
      _count: { mediaEvidence: 0 },
    }));
    mock.on("treeMilestone.count", () => 1);
    mock.on("treeMilestone.findFirst", () => ({
      id: "milestone-1",
      status: "AWAITING_EVIDENCE",
    }));
    mock.on("milestoneVerification.count", () => 0);
    mock.on("media.create", () => ({ id: "media-video" }));
    mock.on("tree.update", () => ({ id: "tree-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.addEvidence(
      {
        callerId: "planter-1",
        treeId: "tree-1",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        type: "VIDEO",
        handle: "video-handle",
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      treeId: "tree-1",
      evidenceId: "media-video",
    });
    expect(argsAt(mock, "tree.update").data).toEqual({ updatedAt: NOW });
  });

  it("addEvidence rejects supplemental VIDEO on v2 trees after a vote or jury escalation", async () => {
    for (const setup of [
      {
        planting: { id: "milestone-1", status: "OPEN_JURY" },
        verificationCount: 0,
      },
      {
        planting: { id: "milestone-1", status: "AWAITING_EVIDENCE" },
        verificationCount: 1,
      },
    ]) {
      const mock = createPrismaMock();
      mock.on("tree.findUnique", () => ({
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
        _count: { mediaEvidence: 0 },
      }));
      mock.on("treeMilestone.count", () => 1);
      mock.on("treeMilestone.findFirst", () => setup.planting);
      mock.on("milestoneVerification.count", () => setup.verificationCount);

      const stores = createPrismaTreeStores(mock.prisma);
      const result = await stores.lifecycle.addEvidence(
        {
          callerId: "planter-1",
          treeId: "tree-1",
          url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          type: "VIDEO",
          handle: "video-handle",
        },
        NOW,
      );

      expect(result).toEqual({
        ok: false,
        failure: "tree_not_editable",
        status: 409,
        message: "Tree is not editable",
      });
      expect(mock.callsFor("media.create")).toHaveLength(0);
    }
  });

  it("deleteEvidence retracts linked v2 milestone evidence, resets the milestone with Prisma.JsonNull, preserves aiReuploadUsed, and flips LISTED → PLANTED", async () => {
    const mock = createPrismaMock();
    mock.on("media.findUnique", () => ({
      id: "media-1",
      url: "https://cdn.example.com/evidence.jpg",
      type: "IMAGE",
      handle: "handle-1",
      treeId: "tree-1",
      milestoneId: "milestone-1",
      milestone: {
        id: "milestone-1",
        stage: "PLANTING",
        status: "AI_SCREENING",
        windowClosesAt: null,
      },
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
        _count: { milestones: 1 },
      },
    }));
    mock.on("milestoneVerification.count", () => 0);
    mock.on("juryAssignment.count", () => 0);
    mock.on("media.deleteMany", () => ({ count: 1 }));
    mock.on("media.count", () => 0);
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("tree.updateMany", () => ({ count: 1 }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.deleteEvidence(
      { callerId: "planter-1", evidenceId: "media-1" },
      NOW,
    );

    expect(result).toMatchObject({ ok: true, evidenceId: "media-1" });
    expect(argsAt(mock, "media.deleteMany")).toEqual({
      where: {
        id: "media-1",
        treeId: "tree-1",
        milestoneId: "milestone-1",
      },
    });
    const milestoneUpdate = argsAt(mock, "treeMilestone.updateMany");
    expect(milestoneUpdate.where).toEqual({
      id: "milestone-1",
      status: { in: ["AWAITING_EVIDENCE", "AI_SCREENING", "OPEN_LOCAL"] },
    });
    expect(milestoneUpdate.data).toEqual({
      status: "AWAITING_EVIDENCE",
      openedLocalAt: null,
      aiVerdict: null,
      aiConfidence: null,
      aiSummary: null,
      aiRawSignals: Prisma.JsonNull,
      updatedAt: NOW,
    });
    expect(milestoneUpdate.data).not.toHaveProperty("aiReuploadUsed");
    expect(argsAt(mock, "tree.updateMany")).toEqual({
      where: { id: "tree-1", status: "LISTED" },
      data: { status: "PLANTED", updatedAt: NOW },
    });
  });

  it("deleteEvidence throws to roll back when the guarded milestone reset misses", async () => {
    const mock = createPrismaMock();
    mock.on("media.findUnique", () => ({
      id: "media-1",
      url: "https://cdn.example.com/evidence.jpg",
      type: "IMAGE",
      handle: "handle-1",
      treeId: "tree-1",
      milestoneId: "milestone-1",
      milestone: {
        id: "milestone-1",
        stage: "PLANTING",
        status: "OPEN_LOCAL",
        windowClosesAt: null,
      },
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
        _count: { milestones: 1 },
      },
    }));
    mock.on("milestoneVerification.count", () => 0);
    mock.on("juryAssignment.count", () => 0);
    mock.on("media.deleteMany", () => ({ count: 1 }));
    mock.on("media.count", () => 0);
    mock.on("treeMilestone.updateMany", () => ({ count: 0 }));

    const stores = createPrismaTreeStores(mock.prisma);
    await expect(
      stores.lifecycle.deleteEvidence(
        { callerId: "planter-1", evidenceId: "media-1" },
        NOW,
      ),
    ).rejects.toThrow("Milestone status changed during evidence deletion");
    expect(mock.callsFor("tree.updateMany")).toHaveLength(0);
  });

  it("deleteEvidence rejects linked v2 evidence for AI_REJECTED milestones, active votes, and active jury leases", async () => {
    const cases = [
      { milestoneStatus: "AI_REJECTED", verificationCount: 0, juryCount: 0 },
      { milestoneStatus: "OPEN_LOCAL", verificationCount: 1, juryCount: 0 },
      { milestoneStatus: "OPEN_LOCAL", verificationCount: 0, juryCount: 1 },
    ];
    for (const testCase of cases) {
      const mock = createPrismaMock();
      mock.on("media.findUnique", () => ({
        id: "media-1",
        url: "https://cdn.example.com/evidence.jpg",
        type: "IMAGE",
        handle: "handle-1",
        treeId: "tree-1",
        milestoneId: "milestone-1",
        milestone: {
          id: "milestone-1",
          stage: "PLANTING",
          status: testCase.milestoneStatus,
          windowClosesAt: null,
        },
        tree: {
          id: "tree-1",
          planterId: "planter-1",
          status: "LISTED",
          archivedAt: null,
          _count: { milestones: 1 },
        },
      }));
      mock.on("milestoneVerification.count", () => testCase.verificationCount);
      mock.on("juryAssignment.count", () => testCase.juryCount);

      const stores = createPrismaTreeStores(mock.prisma);
      const result = await stores.lifecycle.deleteEvidence(
        { callerId: "planter-1", evidenceId: "media-1" },
        NOW,
      );

      expect(result).toMatchObject({
        ok: false,
        failure: "milestone_not_editable",
        status: 409,
      });
      expect(mock.callsFor("media.deleteMany")).toHaveLength(0);
    }
  });

  it("deleteEvidence leaves Tree.status untouched for supplemental v2 VIDEO removal", async () => {
    const mock = createPrismaMock();
    mock.on("media.findUnique", () => ({
      id: "media-video",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      type: "VIDEO",
      handle: null,
      treeId: "tree-1",
      milestoneId: null,
      milestone: null,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
        _count: { milestones: 1 },
      },
    }));
    mock.on("treeMilestone.findFirst", () => ({
      id: "milestone-1",
      status: "AWAITING_EVIDENCE",
    }));
    mock.on("milestoneVerification.count", () => 0);
    mock.on("media.deleteMany", () => ({ count: 1 }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.deleteEvidence(
      { callerId: "planter-1", evidenceId: "media-video" },
      NOW,
    );

    expect(result).toMatchObject({ ok: true, evidenceId: "media-video" });
    expect(argsAt(mock, "media.deleteMany")).toEqual({
      where: {
        id: "media-video",
        treeId: "tree-1",
        milestoneId: null,
        tree: {
          planterId: "planter-1",
          archivedAt: null,
          status: { in: ["PLANTED", "LISTED"] },
        },
      },
    });
    expect(mock.callsFor("tree.updateMany")).toHaveLength(0);
    expect(mock.callsFor("treeMilestone.updateMany")).toHaveLength(0);
  });

  it("editTreeInfo rejects v2 trees once jury escalation or a PLANTING verification exists", async () => {
    const juryMock = createPrismaMock();
    juryMock.on("tree.findUnique", () => ({
      planterId: "planter-1",
      status: "LISTED",
      archivedAt: null,
      milestones: [
        { id: "milestone-1", stage: "PLANTING", status: "OPEN_JURY" },
      ],
    }));
    const juryStores = createPrismaTreeStores(juryMock.prisma);
    expect(
      await juryStores.lifecycle.editTreeInfo(
        { callerId: "planter-1", treeId: "tree-1", additionalInfo: "x" },
        NOW,
      ),
    ).toEqual({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
      message: "Tree is not editable",
    });
    expect(juryMock.callsFor("tree.updateMany")).toHaveLength(0);

    const voteMock = createPrismaMock();
    voteMock.on("tree.findUnique", () => ({
      planterId: "planter-1",
      status: "LISTED",
      archivedAt: null,
      milestones: [
        { id: "milestone-1", stage: "PLANTING", status: "AWAITING_EVIDENCE" },
      ],
    }));
    voteMock.on("milestoneVerification.count", () => 1);
    const voteStores = createPrismaTreeStores(voteMock.prisma);
    expect(
      await voteStores.lifecycle.editTreeInfo(
        { callerId: "planter-1", treeId: "tree-1", additionalInfo: "x" },
        NOW,
      ),
    ).toEqual({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
      message: "Tree is not editable",
    });
    expect(voteMock.callsFor("tree.updateMany")).toHaveLength(0);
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
