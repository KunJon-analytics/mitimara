import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";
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

  it("uses the Postgres 13+ compatible pHash duplicate guard and writes AI_SCREENING media", async () => {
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
    expect(sql).toContain("length(replace(");
    expect(sql).toContain("::bit(64) #");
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

  it("rejects duplicate pHash rows returned by the Hamming SQL query without creating media", async () => {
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

  it("deletes prior rejected IMAGE media and returns replacedMedia on an AI_REJECTED free re-upload", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      status: "AI_REJECTED",
      aiReuploadUsed: false,
      updatedAt: NOW,
      windowOpensAt: null,
      windowClosesAt: null,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "PLANTED",
        archivedAt: null,
      },
    }));
    mock.on("$queryRaw", () => [{ duplicate: false }]);
    mock.on("media.findMany", () => [
      {
        id: "media-old",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/old.jpg",
        type: "IMAGE",
        handle: "handle-old",
      },
    ]);
    mock.on("media.deleteMany", () => ({ count: 1 }));
    mock.on("media.create", () => ({ id: "media-2" }));
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("tree.updateMany", () => ({ count: 1 }));
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.lifecycle.attachMilestoneEvidence(
      {
        callerId: "planter-1",
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/replacement.jpg",
        type: "IMAGE",
        handle: "handle-2",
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
      mediaId: "media-2",
      replacedMedia: [
        {
          id: "media-old",
          url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/old.jpg",
          type: "IMAGE",
          handle: "handle-old",
        },
      ],
    });
    expect(argsAt(mock, "media.deleteMany")).toEqual({
      where: { milestoneId: "milestone-1", type: "IMAGE" },
    });
    expect(argsAt(mock, "treeMilestone.updateMany").data).toMatchObject({
      aiRawSignals: Prisma.JsonNull,
    });
    const rawIndex = mock.calls.findIndex((call) => call.path === "$queryRaw");
    const deleteIndex = mock.calls.findIndex(
      (call) => call.path === "media.deleteMany",
    );
    const createIndex = mock.calls.findIndex(
      (call) => call.path === "media.create",
    );
    expect(rawIndex).toBeGreaterThan(-1);
    expect(rawIndex).toBeLessThan(deleteIndex);
    expect(deleteIndex).toBeLessThan(createIndex);
  });

  it("filters screening media by mediaId while retaining prior-stage lookups", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      stage: "PLANTING",
      status: "AI_SCREENING",
      aiSummary: null,
      tree: {
        id: "tree-1",
        code: "CODE123",
        latitude: 1.5,
        longitude: 2.5,
      },
      media: [{ url: "https://cdn.example.com/new.jpg", exifStatus: "STRIPPED" }],
    }));
    const stores = createPrismaTreeStores(mock.prisma);

    const context = await stores.workers.loadMilestoneForScreening(
      "milestone-1",
      "media-new",
    );
    expect(context?.imageUrls).toEqual(["https://cdn.example.com/new.jpg"]);
    expect(argsAt(mock, "treeMilestone.findUnique").select).toMatchObject({
      media: {
        where: { type: "IMAGE", id: "media-new" },
      },
    });
  });

  it("throws to roll back contestAiRejection when the guarded milestone update misses", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      status: "AI_REJECTED",
      updatedAt: NOW,
      windowClosesAt: null,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
      },
    }));
    mock.on("user.findUnique", () => ({ policingPoints: 1 }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("media.count", () => 1);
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

  it("expireAiRejectedMilestones selects and refunds persisted stakeDebited, verifier stakes, archives the tree, and expires jury leases on EXPIRED_UNRESOLVED", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findMany", (args) => {
      const status = (
        args as { where?: { status?: string } }
      ).where?.status;
      if (status === "OPEN_JURY") {
        return [
          {
            id: "milestone-1",
            treeId: "tree-1",
            stage: "PLANTING",
            stakeDebited: 2,
            tree: {
              planterId: "planter-1",
              planter: { trustTier: "RESTRICTED" },
            },
            verifications: [
              { id: "mver-1", verifierId: "verifier-1", stakeDebited: 3 },
            ],
          },
        ];
      }
      return [];
    });
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("tree.updateMany", () => ({ count: 1 }));
    mock.on("milestoneVerification.updateMany", () => ({ count: 1 }));
    mock.on("juryAssignment.updateMany", () => ({ count: 1 }));
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.workers.expireAiRejectedMilestones(NOW);

    expect(result).toEqual({ expiredFakeCount: 0, expiredUnresolvedCount: 1 });
    const unresolvedQuery = mock
      .callsFor("treeMilestone.findMany")
      .map((call) => call.args as {
        where?: { status?: string };
        select?: Record<string, unknown>;
      })
      .find((args) => args.where?.status === "OPEN_JURY");
    expect(unresolvedQuery?.select).toMatchObject({
      treeId: true,
      stakeDebited: true,
      verifications: {
        where: { rewardSettled: false },
        select: { id: true, verifierId: true, stakeDebited: true },
      },
    });
    expect(argsAt(mock, "user.updateMany", 0).data).toEqual({
      points: { increment: 2 },
    });
    expect(argsAt(mock, "user.updateMany", 1)).toEqual({
      where: { id: "verifier-1" },
      data: { points: { increment: 3 } },
    });
    expect(argsAt(mock, "tree.updateMany")).toEqual({
      where: { id: "tree-1", archivedAt: null },
      data: { archivedAt: NOW, updatedAt: NOW },
    });
    expect(argsAt(mock, "milestoneVerification.updateMany")).toEqual({
      where: { id: "mver-1", rewardSettled: false },
      data: { rewardSettled: true, updatedAt: NOW },
    });
    expect(argsAt(mock, "juryAssignment.updateMany")).toEqual({
      where: { milestoneId: "milestone-1", status: "ASSIGNED" },
      data: { status: "EXPIRED", updatedAt: NOW },
    });
  });

  it("applyMilestoneScreen ignores stale media when no matching image remains", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      stage: "PLANTING",
      status: "AI_SCREENING",
      openedLocalAt: null,
      tree: { id: "tree-1", status: "LISTED" },
    }));
    mock.on("media.count", () => 0);
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.workers.applyMilestoneScreen(
      "milestone-1",
      {
        route: "OPEN_LOCAL",
        verdict: "PASS",
        confidence: 0.95,
        summary: "Looks healthy",
      },
      NOW,
      "media-old",
    );

    expect(result).toEqual({ outcome: "ignored" });
    expect(argsAt(mock, "media.count")).toEqual({
      where: {
        milestoneId: "milestone-1",
        type: "IMAGE",
        id: "media-old",
      },
    });
    expect(mock.callsFor("treeMilestone.updateMany")).toHaveLength(0);
    expect(mock.callsFor("tree.updateMany")).toHaveLength(0);
  });

  it("submitJuryVote syncs a PLANTING tree to VERIFYING on the first non-quorum jury vote", async () => {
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
      stakeDebited: 5,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        isAuthentic: false,
        dateVerified: null,
        localBountyId: null,
        archivedAt: null,
        planter: {
          points: 10,
          trustTier: "SEEDLING",
          referrer: null,
          referralActivatedAt: null,
          referralSurvivalBonusAt: null,
        },
      },
    }));
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("milestoneVerification.create", () => ({ id: "mver-new" }));
    mock.on("juryAssignment.updateMany", () => ({ count: 1 }));
    mock.on("tree.updateMany", () => ({ count: 1 }));
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.lifecycle.submitJuryVote(
      {
        stewardId: "steward-1",
        assignmentId: "jury-1",
        isAuthentic: true,
      },
      NOW,
    );

    expect(result).toMatchObject({
      ok: true,
      outcome: "submitted",
      settled: false,
    });
    expect(argsAt(mock, "tree.updateMany")).toEqual({
      where: { id: "tree-1", status: { in: ["PLANTED", "LISTED"] } },
      data: { status: "VERIFYING", updatedAt: NOW },
    });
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
    mock.on("user.updateMany", () => ({ count: 1 }));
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
