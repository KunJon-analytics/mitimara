import { describe, expect, it } from "vitest";

import { createPrismaTreeStores } from "@/lib/trees/adapters";

import { NOW, argsAt, createPrismaMock } from "./fixtures";

const PHASH = "000000000000007f";

describe("createPrismaTreeStores — v2 milestone evidence adapter", () => {
  function setupEvidenceMock() {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      status: "AWAITING_EVIDENCE",
      aiReuploadUsed: false,
      updatedAt: NOW,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "PLANTED",
        archivedAt: null,
      },
    }));
    mock.on("$queryRaw", () => [{ duplicate: false }]);
    mock.on("media.create", () => ({ id: "media-1" }));
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("tree.updateMany", () => ({ count: 1 }));
    return mock;
  }

  it("uses the Postgres bit_count pHash duplicate guard and writes AI_SCREENING media", async () => {
    const mock = setupEvidenceMock();
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.lifecycle.attachMilestoneEvidence(
      {
        callerId: "planter-1",
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW,
        phash: PHASH,
        exifStatus: "STRIPPED",
        exifTakenAt: null,
        exifLat: null,
        exifLng: null,
      },
      NOW,
    );

    expect(result).toEqual({
      ok: true,
      milestoneId: "milestone-1",
      treeId: "tree-1",
      mediaId: "media-1",
    });
    const rawCall = mock.callsFor("$queryRaw")[0];
    expect(rawCall).toBeDefined();
    const rawArgs = rawCall?.args as {
      strings: string[];
      values: unknown[];
    };
    const sql = rawArgs.strings.join(" ");
    expect(sql).toContain("bit_count");
    expect(sql).toContain("~ '^[0-9a-fA-F]{16}$'");
    expect(rawArgs.values).toContain(PHASH);
    expect(rawArgs.values).toContain(6);

    const mediaCreate = argsAt(mock, "media.create");
    expect(mediaCreate.data).toMatchObject({
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
      treeId: "tree-1",
      milestoneId: "milestone-1",
      phash: PHASH,
      exifStatus: "STRIPPED",
      capturedLatitude: 1.5,
      capturedLongitude: 2.5,
      capturedAt: NOW,
    });

    const milestoneUpdate = argsAt(mock, "treeMilestone.updateMany");
    expect(milestoneUpdate.where).toEqual({
      id: "milestone-1",
      status: { in: ["AWAITING_EVIDENCE", "AI_REJECTED"] },
    });
    expect(milestoneUpdate.data).toMatchObject({
      status: "AI_SCREENING",
      aiReuploadUsed: false,
      updatedAt: NOW,
    });

    const treeUpdate = argsAt(mock, "tree.updateMany");
    expect(treeUpdate.where).toEqual({ id: "tree-1" });
    expect(treeUpdate.data).toEqual({ status: "LISTED", updatedAt: NOW });
  });

  it("rejects duplicate pHash rows returned by the bit_count query without creating media", async () => {
    const mock = setupEvidenceMock();
    mock.on("$queryRaw", () => [{ duplicate: true }]);
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.lifecycle.attachMilestoneEvidence(
      {
        callerId: "planter-1",
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW,
        phash: PHASH,
        exifStatus: "STRIPPED",
        exifTakenAt: null,
        exifLat: null,
        exifLng: null,
      },
      NOW,
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
    });
    expect(mock.callsFor("media.create")).toHaveLength(0);
    expect(mock.callsFor("treeMilestone.updateMany")).toHaveLength(0);
  });

  it("throws to roll back attachMilestoneEvidence when the guarded milestone update misses", async () => {
    const mock = setupEvidenceMock();
    mock.on("treeMilestone.updateMany", () => ({ count: 0 }));
    const stores = createPrismaTreeStores(mock.prisma);

    await expect(
      stores.lifecycle.attachMilestoneEvidence(
        {
          callerId: "planter-1",
          milestoneId: "milestone-1",
          url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
          type: "IMAGE",
          handle: "handle-1",
          capturedLat: 1.5,
          capturedLng: 2.5,
          capturedAt: NOW,
          phash: PHASH,
          exifStatus: "STRIPPED",
          exifTakenAt: null,
          exifLat: null,
          exifLng: null,
        },
        NOW,
      ),
    ).rejects.toThrow("Milestone status changed during evidence upload");
    expect(mock.callsFor("media.create")).toHaveLength(1);
    expect(mock.callsFor("tree.updateMany")).toHaveLength(0);
  });

  it("throws to roll back contestAiRejection when the guarded milestone update misses", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      status: "AI_REJECTED",
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
      },
    }));
    mock.on("user.findUnique", () => ({ policingPoints: 1 }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("treeMilestone.updateMany", () => ({ count: 0 }));
    const stores = createPrismaTreeStores(mock.prisma);

    await expect(
      stores.lifecycle.contestAiRejection(
        {
          callerId: "planter-1",
          milestoneId: "milestone-1",
          reason: "Sapling visible",
        },
        NOW,
      ),
    ).rejects.toThrow("Milestone status changed during AI rejection contest");
    expect(mock.callsFor("user.updateMany")).toHaveLength(1);
  });

  it("no-ops the overdue survival expiry count when the guarded milestone update misses", async () => {
    const mock = createPrismaMock();
    mock.on("tree.findMany", () => [
      {
        id: "tree-1",
        dateVerified: new Date(NOW.getTime() - 130 * 24 * 60 * 60 * 1000),
        milestones: [
          {
            id: "m-planting",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            windowClosesAt: null,
            legacyGrandfathered: false,
          },
        ],
      },
    ]);
    mock.on("treeMilestone.findMany", () => [
      {
        id: "m-90",
        stage: "SURVIVAL_90D",
        status: "AWAITING_EVIDENCE",
        windowClosesAt: new Date(NOW.getTime() - 10 * 24 * 60 * 60 * 1000),
      },
    ]);
    mock.on("treeMilestone.updateMany", () => ({ count: 0 }));
    const stores = createPrismaTreeStores(mock.prisma);

    await expect(stores.workers.openSurvivalWindows(NOW)).resolves.toEqual({
      openedCount: 0,
      expiredDeadCount: 0,
    });
    expect(mock.callsFor("treeMilestone.updateMany")).toHaveLength(1);
  });

  it("throws to roll back a real jury vote when the assignment claim update misses", async () => {
    const mock = createPrismaMock();
    mock.on("juryAssignment.findUnique", () => ({
      id: "jury-1",
      stewardId: "steward-1",
      milestoneId: "milestone-1",
      honeypotMilestoneId: null,
      isHoneypot: false,
      status: "ASSIGNED",
      expiresAt: new Date(NOW.getTime() + 10 * 60 * 1000),
    }));
    mock.on("user.findUnique", () => ({
      id: "steward-1",
      points: 20,
      trustScore: 90,
      trustTier: "STEWARD",
      accurateVerifications: 10,
      totalVerifications: 10,
      createdAt: new Date(NOW.getTime() - 60 * 24 * 60 * 60 * 1000),
      stewardSuspendedUntil: null,
    }));
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      stage: "PLANTING",
      status: "OPEN_JURY",
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        isAuthentic: false,
        dateVerified: null,
        localBountyId: null,
        archivedAt: null,
      },
    }));
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("milestoneVerification.create", () => ({ id: "mver-new" }));
    mock.on("juryAssignment.updateMany", () => ({ count: 0 }));
    const stores = createPrismaTreeStores(mock.prisma);

    await expect(
      stores.lifecycle.submitJuryVote(
        {
          stewardId: "steward-1",
          assignmentId: "jury-1",
          isAuthentic: true,
        },
        NOW,
      ),
    ).rejects.toThrow("Jury assignment changed during submission");
    expect(mock.callsFor("milestoneVerification.create")).toHaveLength(1);
  });
});
