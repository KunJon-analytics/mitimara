
import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import { indexTreeLocation } from "@/lib/geo/h3";
import { createPrismaTreeStores } from "@/lib/trees/adapters";

import { NOW, P2002, argsAt, createPrismaMock } from "./fixtures";

describe("createPrismaTreeStores — TreeLifecycle", () => {
  it("createTree debits points conditionally and returns the tree.create id", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({ points: 10 }));
    mock.on("tree.count", () => 0);
    mock.on("tree.findMany", () => []);
    mock.on("milestoneVerification.findMany", () => []);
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

  it("createTree persists the provided countryCode on the tree row", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({ points: 10 }));
    mock.on("tree.count", () => 0);
    mock.on("tree.findMany", () => []);
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("tree.create", () => ({ id: "tree-created" }));
    mock.on("treeMilestone.create", () => ({ id: "milestone-created" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.createTree(
      {
        callerId: "user-1",
        latitude: 1.5,
        longitude: 2.5,
        countryCode: "KE",
      },
      NOW,
    );

    expect(result).toEqual({ ok: true, treeId: "tree-created" });
    const treeCreate = argsAt(mock, "tree.create");
    expect(treeCreate.data).toMatchObject({ countryCode: "KE" });
  });

  it("createTree persists h3Res6..h3Res10 and defaults isPublicExactPin to false or opt-in true", async () => {
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({ points: 10, trustTier: "SEEDLING" }));
    mock.on("tree.count", () => 0);
    mock.on("tree.findMany", () => []);
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("tree.create", () => ({ id: "tree-created" }));
    mock.on("treeMilestone.create", () => ({ id: "milestone-created" }));

    const latitude = 6.524379;
    const longitude = 3.379206;
    const expectedH3 = indexTreeLocation(latitude, longitude);
    const stores = createPrismaTreeStores(mock.prisma);

    const defaultResult = await stores.lifecycle.createTree(
      { callerId: "user-1", latitude, longitude },
      NOW,
    );
    expect(defaultResult).toEqual({ ok: true, treeId: "tree-created" });
    expect(argsAt(mock, "tree.create", 0).data).toMatchObject({
      h3Res6: expectedH3.h3Res6,
      h3Res7: expectedH3.h3Res7,
      h3Res8: expectedH3.h3Res8,
      h3Res9: expectedH3.h3Res9,
      h3Res10: expectedH3.h3Res10,
      isPublicExactPin: false,
    });

    const optInResult = await stores.lifecycle.createTree(
      {
        callerId: "user-1",
        latitude,
        longitude,
        isPublicExactPin: true,
      },
      NOW,
    );
    expect(optInResult).toEqual({ ok: true, treeId: "tree-created" });
    expect(argsAt(mock, "tree.create", 1).data).toMatchObject({
      isPublicExactPin: true,
    });
  });

  it("updateLocationPrivacy authorizes planter or Admin on any non-archived tree and rejects others", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({
      id: "tree-1",
      planterId: "planter-1",
      status: "MATURED",
      archivedAt: null,
    }));
    mock.on("tree.updateMany", () => ({ count: 1 }));

    const stores = createPrismaTreeStores(mock.prisma);

    await expect(
      stores.lifecycle.updateLocationPrivacy(
        {
          callerId: "planter-1",
          treeId: "tree-1",
          isPublicExactPin: true,
          isAdmin: false,
        },
        NOW,
      ),
    ).resolves.toEqual({
      ok: true,
      treeId: "tree-1",
      isPublicExactPin: true,
    });
    expect(argsAt(mock, "tree.updateMany", 0)).toMatchObject({
      where: { id: "tree-1", archivedAt: null },
      data: { isPublicExactPin: true, updatedAt: NOW },
    });

    await expect(
      stores.lifecycle.updateLocationPrivacy(
        {
          callerId: "admin-1",
          treeId: "tree-1",
          isPublicExactPin: false,
          isAdmin: true,
        },
        NOW,
      ),
    ).resolves.toEqual({
      ok: true,
      treeId: "tree-1",
      isPublicExactPin: false,
    });

    const updateCountBefore = mock.callsFor("tree.updateMany").length;
    await expect(
      stores.lifecycle.updateLocationPrivacy(
        {
          callerId: "other-1",
          treeId: "tree-1",
          isPublicExactPin: true,
          isAdmin: false,
        },
        NOW,
      ),
    ).resolves.toMatchObject({ ok: false, failure: "forbidden", status: 403 });
    expect(mock.callsFor("tree.updateMany")).toHaveLength(updateCountBefore);

    mock.on("tree.findUnique", () => ({
      id: "tree-archived",
      planterId: "planter-1",
      status: "MATURED",
      archivedAt: NOW,
    }));
    await expect(
      stores.lifecycle.updateLocationPrivacy(
        {
          callerId: "planter-1",
          treeId: "tree-archived",
          isPublicExactPin: true,
          isAdmin: false,
        },
        NOW,
      ),
    ).resolves.toMatchObject({ ok: false, failure: "not_found", status: 404 });

    mock.on("tree.findUnique", () => null);
    await expect(
      stores.lifecycle.updateLocationPrivacy(
        {
          callerId: "admin-1",
          treeId: "tree-missing",
          isPublicExactPin: true,
          isAdmin: true,
        },
        NOW,
      ),
    ).resolves.toMatchObject({ ok: false, failure: "not_found", status: 404 });
  });

  it("skipNearbyTree upserts VerifierTreeSkip without touching user trust or points and rejects archived or missing trees", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({ id: "tree-1", archivedAt: null }));
    mock.on("verifierTreeSkip.upsert", () => ({ id: "skip-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    await expect(
      stores.lifecycle.skipNearbyTree(
        { callerId: "verifier-1", treeId: "tree-1", reason: "BARRIER" },
        NOW,
      ),
    ).resolves.toEqual({ ok: true, treeId: "tree-1" });

    expect(argsAt(mock, "tree.findUnique")).toMatchObject({
      where: { id: "tree-1" },
      select: { id: true, archivedAt: true },
    });
    expect(argsAt(mock, "verifierTreeSkip.upsert")).toMatchObject({
      where: {
        treeId_verifierId: { treeId: "tree-1", verifierId: "verifier-1" },
      },
      create: {
        treeId: "tree-1",
        verifierId: "verifier-1",
        reason: "BARRIER",
        createdAt: NOW,
      },
      update: { reason: "BARRIER" },
    });
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
    expect(mock.callsFor("user.update")).toHaveLength(0);

    mock.on("tree.findUnique", () => ({ id: "tree-1", archivedAt: NOW }));
    await expect(
      stores.lifecycle.skipNearbyTree(
        { callerId: "verifier-1", treeId: "tree-1" },
        NOW,
      ),
    ).resolves.toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
    expect(mock.callsFor("verifierTreeSkip.upsert")).toHaveLength(1);

    mock.on("tree.findUnique", () => null);
    await expect(
      stores.lifecycle.skipNearbyTree(
        { callerId: "verifier-1", treeId: "missing" },
        NOW,
      ),
    ).resolves.toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
    expect(mock.callsFor("verifierTreeSkip.upsert")).toHaveLength(1);
  });

  it("skipNearbyTree preserves the stored reason when reason is undefined", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findUnique", () => ({ id: "tree-1", archivedAt: null }));
    mock.on("verifierTreeSkip.upsert", () => ({ id: "skip-1" }));

    const stores = createPrismaTreeStores(mock.prisma);
    await expect(
      stores.lifecycle.skipNearbyTree(
        { callerId: "verifier-1", treeId: "tree-1" },
        NOW,
      ),
    ).resolves.toEqual({ ok: true, treeId: "tree-1" });

    const upsert = argsAt(mock, "verifierTreeSkip.upsert");
    expect(upsert.create).toMatchObject({ reason: null });
    expect(upsert.update).toEqual({});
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

  it("addEvidence locks supplemental VIDEO on v2 trees to PLANTING AWAITING_EVIDENCE with zero verifications", async () => {
    for (const setup of [
      {
        planting: { id: "milestone-1", status: "AI_SCREENING" },
        verificationCount: 0,
      },
      {
        planting: { id: "milestone-1", status: "OPEN_LOCAL" },
        verificationCount: 0,
      },
      {
        planting: { id: "milestone-1", status: "OPEN_JURY" },
        verificationCount: 0,
      },
      {
        planting: { id: "milestone-1", status: "AI_REJECTED" },
        verificationCount: 0,
      },
      {
        planting: { id: "milestone-1", status: "AWAITING_EVIDENCE" },
        verificationCount: 1,
      },
      {
        planting: null,
        verificationCount: 0,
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

  it("getEvidenceAuthSnapshot selects rejectedAt/updatedAt and enforces AI_REJECTED grace, window, re-upload, and FLAGGED freeze", async () => {
    const HOUR_MS = 60 * 60 * 1000;
    const snapshotFor = async (overrides: {
      treeStatus?: string;
      milestoneStatus?: string;
      aiReuploadUsed?: boolean;
      rejectedAt?: Date | null;
      updatedAt?: Date;
      windowClosesAt?: Date | null;
    }) => {
      const mock = createPrismaMock();
      mock.on("tree.findUnique", () => ({
        id: "tree-1",
        planterId: "planter-1",
        status: overrides.treeStatus ?? "LISTED",
        archivedAt: null,
        _count: { mediaEvidence: 1 },
        milestones: [
          {
            status: overrides.milestoneStatus ?? "AI_REJECTED",
            windowOpensAt: null,
            windowClosesAt: overrides.windowClosesAt ?? null,
            aiReuploadUsed: overrides.aiReuploadUsed ?? false,
            rejectedAt:
              overrides.rejectedAt === undefined
                ? new Date(NOW.getTime() - HOUR_MS)
                : overrides.rejectedAt,
            updatedAt: overrides.updatedAt ?? NOW,
            media: [],
          },
        ],
      }));
      const stores = createPrismaTreeStores(mock.prisma);
      const snapshot = await stores.lifecycle.getEvidenceAuthSnapshot(
        "tree-1",
        NOW,
      );
      return { snapshot, mock };
    };

    const fresh = await snapshotFor({
      rejectedAt: new Date(NOW.getTime() - HOUR_MS),
      updatedAt: new Date(NOW.getTime() - 50 * HOUR_MS),
    });
    expect(fresh.snapshot?.hasUploadableMilestone).toBe(true);
    const select = argsAt(fresh.mock, "tree.findUnique").select as {
      milestones: { select: Record<string, unknown> };
    };
    expect(select.milestones.select).toMatchObject({
      rejectedAt: true,
      updatedAt: true,
    });

    expect(
      (
        await snapshotFor({
          rejectedAt: new Date(NOW.getTime() - 49 * HOUR_MS),
          updatedAt: NOW,
        })
      ).snapshot?.hasUploadableMilestone,
    ).toBe(false);

    expect(
      (
        await snapshotFor({
          rejectedAt: null,
          updatedAt: new Date(NOW.getTime() - 47 * HOUR_MS),
        })
      ).snapshot?.hasUploadableMilestone,
    ).toBe(true);
    expect(
      (
        await snapshotFor({
          rejectedAt: null,
          updatedAt: new Date(NOW.getTime() - 49 * HOUR_MS),
        })
      ).snapshot?.hasUploadableMilestone,
    ).toBe(false);

    expect(
      (
        await snapshotFor({
          rejectedAt: new Date(NOW.getTime() - HOUR_MS),
          windowClosesAt: new Date(NOW.getTime() - 1),
        })
      ).snapshot?.hasUploadableMilestone,
    ).toBe(false);
    expect(
      (
        await snapshotFor({
          rejectedAt: new Date(NOW.getTime() - HOUR_MS),
          aiReuploadUsed: true,
        })
      ).snapshot?.hasUploadableMilestone,
    ).toBe(false);
    expect(
      (
        await snapshotFor({
          treeStatus: "FLAGGED",
          milestoneStatus: "AWAITING_EVIDENCE",
        })
      ).snapshot?.hasUploadableMilestone,
    ).toBe(false);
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

  it("createTree enforces the 2.5 m active-tree spacing boundary", async () => {
    const baseLat = 0;
    const baseLng = 0;
    const latDelta = (meters: number) =>
      (meters / 1000 / 6371) * (180 / Math.PI);

    const setupCreate = (
      nearby: readonly Record<string, unknown>[],
    ) => {
      const mock = createPrismaMock();
      mock.on("user.findUnique", () => ({ points: 10, trustTier: "SEEDLING" }));
      mock.on("tree.count", () => 0);
      mock.on("tree.findMany", () => nearby);
      mock.on("milestoneVerification.findMany", () => []);
      mock.on("user.updateMany", () => ({ count: 1 }));
      mock.on("tree.create", () => ({ id: "tree-created" }));
      mock.on("treeMilestone.create", () => ({ id: "milestone-created" }));
      return mock;
    };

    const tooClose = setupCreate([
      {
        id: "tree-near",
        latitude: baseLat + latDelta(2),
        longitude: baseLng,
        archivedAt: null,
        status: "PLANTED",
        isAuthentic: false,
        milestones: [],
      },
    ]);
    const tooCloseResult = await createPrismaTreeStores(
      tooClose.prisma,
    ).lifecycle.createTree(
      { callerId: "user-1", latitude: baseLat, longitude: baseLng },
      NOW,
    );
    expect(tooCloseResult).toEqual({
      ok: false,
      failure: "tree_too_close",
      status: 409,
      message: "Another tree is already registered within 2.5 m of this spot.",
    });
    expect(tooClose.callsFor("tree.create")).toHaveLength(0);
    expect(tooClose.callsFor("user.updateMany")).toHaveLength(0);

    const spaced = setupCreate([
      {
        id: "tree-far",
        latitude: baseLat + latDelta(3),
        longitude: baseLng,
        archivedAt: null,
        status: "PLANTED",
        isAuthentic: false,
        milestones: [],
      },
    ]);
    expect(
      await createPrismaTreeStores(spaced.prisma).lifecycle.createTree(
        { callerId: "user-1", latitude: baseLat, longitude: baseLng },
        NOW,
      ),
    ).toEqual({ ok: true, treeId: "tree-created" });

    const archived = setupCreate([
      {
        id: "tree-archived",
        latitude: baseLat + latDelta(1),
        longitude: baseLng,
        archivedAt: NOW,
        status: "PLANTED",
        isAuthentic: false,
        milestones: [],
      },
    ]);
    expect(
      await createPrismaTreeStores(archived.prisma).lifecycle.createTree(
        { callerId: "user-1", latitude: baseLat, longitude: baseLng },
        NOW,
      ),
    ).toEqual({ ok: true, treeId: "tree-created" });

    const verifiedFake = setupCreate([
      {
        id: "tree-fake",
        latitude: baseLat + latDelta(1),
        longitude: baseLng,
        archivedAt: null,
        status: "MATURED",
        isAuthentic: false,
        milestones: [{ status: "VERIFIED_FAKE" }],
      },
    ]);
    expect(
      await createPrismaTreeStores(verifiedFake.prisma).lifecycle.createTree(
        { callerId: "user-1", latitude: baseLat, longitude: baseLng },
        NOW,
      ),
    ).toEqual({ ok: true, treeId: "tree-created" });
  });

  it("createTree sets requiresLandmarkPhoto on sparse PLANTING milestones", async () => {
    const baseLat = 0;
    const baseLng = 0;
    const latDelta = (meters: number) =>
      (meters / 1000 / 6371) * (180 / Math.PI);

    const setupCreate = (
      verifications: readonly Record<string, unknown>[],
    ) => {
      const mock = createPrismaMock();
      mock.on("user.findUnique", () => ({ points: 10, trustTier: "SEEDLING" }));
      mock.on("tree.count", () => 0);
      mock.on("tree.findMany", () => []);
      mock.on("milestoneVerification.findMany", () => verifications);
      mock.on("user.updateMany", () => ({ count: 1 }));
      mock.on("tree.create", () => ({ id: "tree-created" }));
      mock.on("treeMilestone.create", () => ({ id: "milestone-created" }));
      return mock;
    };

    const sparse = setupCreate([]);
    await createPrismaTreeStores(sparse.prisma).lifecycle.createTree(
      { callerId: "user-1", latitude: baseLat, longitude: baseLng },
      NOW,
    );
    expect(argsAt(sparse, "treeMilestone.create").data).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: true,
    });
    expect(argsAt(sparse, "milestoneVerification.findMany").where).toMatchObject({
      verifierId: { not: "user-1" },
      createdAt: { gte: new Date(NOW.getTime() - 90 * 24 * 60 * 60 * 1000) },
    });

    const active = setupCreate([
      {
        verifierLatitude: baseLat + latDelta(500),
        verifierLongitude: baseLng,
      },
    ]);
    await createPrismaTreeStores(active.prisma).lifecycle.createTree(
      { callerId: "user-1", latitude: baseLat, longitude: baseLng },
      NOW,
    );
    expect(argsAt(active, "treeMilestone.create").data).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: false,
    });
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
