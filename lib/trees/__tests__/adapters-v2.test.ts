import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import { verificationV2Config } from "@/config/rules";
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
          {
            id: "m-90",
            stage: "SURVIVAL_90D",
            status: "AWAITING_EVIDENCE",
            windowClosesAt: new Date(NOW.getTime() - 10 * 24 * 60 * 60 * 1000),
            legacyGrandfathered: false,
          },
        ],
      },
    ]);
    mock.on("treeMilestone.updateMany", () => ({ count: 0 }));
    mock.on("treeMilestone.findMany", () => []);
    const stores = createPrismaTreeStores(mock.prisma);

    await expect(stores.workers.openSurvivalWindows(NOW)).resolves.toEqual({
      openedCount: 0,
      expiredDeadCount: 0,
      openedMilestones: [],
      reminders: [],
    });
    expect(mock.callsFor("treeMilestone.findMany")).toHaveLength(1);
    expect(mock.callsFor("treeMilestone.updateMany")).toHaveLength(1);
  });

  it("openSurvivalWindows reuses outer tree milestones and opens SURVIVAL_90D with one batch reminder scan", async () => {
    const mock = createPrismaMock();
    const dayMs = 24 * 60 * 60 * 1000;
    mock.on("tree.findMany", () => [
      {
        id: "tree-1",
        planterId: "planter-1",
        dateVerified: new Date(NOW.getTime() - 90 * dayMs),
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
    mock.on("treeMilestone.create", () => ({ id: "m-created" }));
    mock.on("treeMilestone.findMany", () => []);
    const stores = createPrismaTreeStores(mock.prisma);

    await expect(stores.workers.openSurvivalWindows(NOW)).resolves.toEqual({
      openedCount: 1,
      expiredDeadCount: 0,
      openedMilestones: [
        {
          milestoneId: "m-created",
          treeId: "tree-1",
          planterId: "planter-1",
          stage: "SURVIVAL_90D",
          windowClosesAt: new Date(NOW.getTime() + 30 * dayMs),
        },
      ],
      reminders: [],
    });
    expect(mock.callsFor("treeMilestone.findMany")).toHaveLength(1);
    expect(argsAt(mock, "treeMilestone.create").data).toMatchObject({
      treeId: "tree-1",
      stage: "SURVIVAL_90D",
      status: "AWAITING_EVIDENCE",
    });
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

describe("createPrismaTreeStores — Task 3 Steward Jury hardening", () => {
  const HOUR_MS = 60 * 60 * 1000;
  const OLD_49H = new Date(NOW.getTime() - 49 * HOUR_MS);
  const RECENT_1H = new Date(NOW.getTime() - HOUR_MS);

  function makeCandidate(
    id: string,
    options: { planterId?: string } = {},
  ) {
    return {
      id,
      treeId: `tree-${id}`,
      stage: "PLANTING",
      contestReason: `Contest ${id}`,
      aiUnverifiedFlag: false,
      aiRawSignals: null,
      tree: {
        id: `tree-${id}`,
        planterId: options.planterId ?? "planter-1",
        latitude: 1.5,
        longitude: 2.5,
        localBounty: null,
        planter: { username: "planter-1", referrer: null },
      },
      media: [
        {
          url: `https://cdn.example.com/${id}.jpg`,
          exifStatus: "STRIPPED",
          captureWarnings: ["EXIF_STRIPPED"],
          gpsAccuracyMeters: 18,
          isLandmarkPhoto: true,
        },
      ],
    };
  }

  function setupAttachMock(options: {
    status:
      | "AI_REJECTED"
      | "AWAITING_EVIDENCE"
      | "AI_SCREENING"
      | "AI_PENDING_RETRY"
      | "OPEN_LOCAL"
      | "OPEN_JURY";
    updatedAt: Date;
    rejectedAt: Date | null;
    aiReuploadUsed?: boolean;
    requiresLandmarkPhoto?: boolean;
    imageCount?: number;
  }) {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      status: options.status,
      aiReuploadUsed: options.aiReuploadUsed ?? false,
      updatedAt: options.updatedAt,
      rejectedAt: options.rejectedAt,
      windowOpensAt: null,
      windowClosesAt: null,
      requiresLandmarkPhoto: options.requiresLandmarkPhoto ?? false,
      media: Array.from({ length: options.imageCount ?? 0 }, (_, index) => ({
        id: `existing-image-${index}`,
      })),
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "PLANTED",
        archivedAt: null,
      },
    }));
    mock.on("$queryRaw", () => [{ duplicate: false }]);
    mock.on("media.findMany", () => []);
    mock.on("media.deleteMany", () => ({ count: 0 }));
    mock.on("media.create", () => ({ id: "media-new" }));
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("tree.updateMany", () => ({ count: 1 }));
    return mock;
  }

  function attachInput() {
    return {
      callerId: "planter-1",
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/new.jpg",
      type: "IMAGE" as const,
      handle: "handle-new",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW,
      phash: PHASH,
      exifStatus: "STRIPPED" as const,
      exifTakenAt: null,
      exifLat: null,
      exifLng: null,
    };
  }

  function setupVoteMock(options: {
    honeypot?: boolean;
    userOverrides?: Record<string, unknown>;
  } = {}) {
    const mock = createPrismaMock();
    mock.on("juryAssignment.findUnique", () => ({
      id: "jury-1",
      stewardId: "steward-1",
      milestoneId: options.honeypot ? null : "milestone-1",
      honeypotMilestoneId: options.honeypot ? "milestone-h" : null,
      isHoneypot: options.honeypot === true,
      status: "ASSIGNED",
      expiresAt: new Date(NOW.getTime() + 10 * 60 * 1000),
    }));
    mock.on("user.findUnique", () => ({
      id: "steward-1",
      points: 20,
      trustScore: 95,
      trustTier: "STEWARD",
      accurateVerifications: 10,
      totalVerifications: 10,
      createdAt: new Date(NOW.getTime() - 60 * 24 * HOUR_MS),
      stewardSuspendedUntil: null,
      ...(options.userOverrides ?? {}),
    }));
    mock.on("treeMilestone.findUnique", () =>
      options.honeypot
        ? {
            id: "milestone-h",
            status: "VERIFIED_AUTHENTIC",
            tree: { localBounty: null },
          }
        : {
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
              localBounty: { mode: "QUICK_PLANTING", creatorId: "creator-1" },
              archivedAt: null,
              planter: {
                points: 10,
                trustTier: "SEEDLING",
                referrer: null,
                referralActivatedAt: null,
                referralSurvivalBonusAt: null,
              },
            },
          },
    );
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("juryAssignment.count", () => 0);
    return mock;
  }

  it("applyMilestoneScreen persists rejectedAt and clears it on OPEN_LOCAL", async () => {
    for (const setting of [
      {
        route: "AI_REJECTED" as const,
        verdict: "REJECT" as const,
        expectedStatus: "AI_REJECTED",
        rejectedAt: NOW,
      },
      {
        route: "OPEN_LOCAL" as const,
        verdict: "PASS" as const,
        expectedStatus: "OPEN_LOCAL",
        rejectedAt: null,
      },
    ]) {
      const mock = createPrismaMock();
      mock.on("treeMilestone.findUnique", () => ({
        id: "milestone-1",
        stage: "PLANTING",
        status: "AI_SCREENING",
        openedLocalAt: null,
        tree: { id: "tree-1", status: "LISTED" },
      }));
      mock.on("media.count", () => 1);
      mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
      mock.on("tree.updateMany", () => ({ count: 1 }));
      const stores = createPrismaTreeStores(mock.prisma);

      const result = await stores.workers.applyMilestoneScreen(
        "milestone-1",
        {
          route: setting.route,
          verdict: setting.verdict,
          confidence: 0.9,
          summary: "Screen note",
        },
        NOW,
      );

      expect(result.outcome).toBe(
        setting.route === "AI_REJECTED" ? "ai_rejected" : "open_local",
      );
      expect(argsAt(mock, "treeMilestone.updateMany").data).toMatchObject({
        status: setting.expectedStatus,
        rejectedAt: setting.rejectedAt,
      });
    }
  });

  it("getMilestoneEvidenceContext returns rejectedAt and falls back to updatedAt", async () => {
    for (const setting of [
      { rejectedAt: RECENT_1H, expected: RECENT_1H },
      { rejectedAt: null, expected: OLD_49H },
    ]) {
      const mock = createPrismaMock();
      mock.on("treeMilestone.findUnique", () => ({
        id: "milestone-1",
        treeId: "tree-1",
        stage: "PLANTING",
        status: "AI_REJECTED",
        aiReuploadUsed: false,
        updatedAt: OLD_49H,
        rejectedAt: setting.rejectedAt,
        windowOpensAt: null,
        windowClosesAt: null,
        tree: {
          id: "tree-1",
          planterId: "planter-1",
          latitude: 1.5,
          longitude: 2.5,
          archivedAt: null,
          status: "PLANTED",
        },
      }));
      mock.on("media.findFirst", () => null);
      const stores = createPrismaTreeStores(mock.prisma);

      const context =
        await stores.lifecycle.getMilestoneEvidenceContext("milestone-1");

      expect(context?.rejectedAt).toEqual(setting.expected);
      expect(argsAt(mock, "treeMilestone.findUnique").select).toMatchObject({
        rejectedAt: true,
      });
    }
  });

  it("attachMilestoneEvidence anchors the grace window on rejectedAt and clears rejectedAt and contestReason on re-upload", async () => {
    const allowed = setupAttachMock({
      status: "AI_REJECTED",
      updatedAt: OLD_49H,
      rejectedAt: RECENT_1H,
    });
    const allowedStores = createPrismaTreeStores(allowed.prisma);

    const allowedResult = await allowedStores.lifecycle.attachMilestoneEvidence(
      attachInput(),
      NOW,
    );

    expect(allowedResult.ok).toBe(true);
    expect(argsAt(allowed, "treeMilestone.findUnique").select).toMatchObject({
      rejectedAt: true,
    });
    expect(argsAt(allowed, "treeMilestone.updateMany").data).toMatchObject({
      status: "AI_SCREENING",
      rejectedAt: null,
      contestReason: null,
    });

    const blocked = setupAttachMock({
      status: "AI_REJECTED",
      updatedAt: RECENT_1H,
      rejectedAt: OLD_49H,
    });
    const blockedStores = createPrismaTreeStores(blocked.prisma);

    const blockedResult = await blockedStores.lifecycle.attachMilestoneEvidence(
      attachInput(),
      NOW,
    );

    expect(blockedResult).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });
    expect(blocked.callsFor("media.create")).toHaveLength(0);
  });

  it("attachMilestoneEvidence gates isLandmarkPhoto on requiresLandmarkPhoto and allows a 2nd landmark photo on active milestones without resetting status", async () => {
    const notRequired = setupAttachMock({
      status: "AWAITING_EVIDENCE",
      updatedAt: RECENT_1H,
      rejectedAt: null,
      requiresLandmarkPhoto: false,
    });
    const notRequiredResult = await createPrismaTreeStores(
      notRequired.prisma,
    ).lifecycle.attachMilestoneEvidence(
      { ...attachInput(), isLandmarkPhoto: true },
      NOW,
    );
    expect(notRequiredResult.ok).toBe(true);
    expect(argsAt(notRequired, "media.create").data).toMatchObject({
      isLandmarkPhoto: false,
    });

    const notMarked = setupAttachMock({
      status: "AWAITING_EVIDENCE",
      updatedAt: RECENT_1H,
      rejectedAt: null,
      requiresLandmarkPhoto: true,
    });
    const notMarkedResult = await createPrismaTreeStores(
      notMarked.prisma,
    ).lifecycle.attachMilestoneEvidence(
      { ...attachInput(), isLandmarkPhoto: false },
      NOW,
    );
    expect(notMarkedResult.ok).toBe(true);
    expect(argsAt(notMarked, "media.create").data).toMatchObject({
      isLandmarkPhoto: false,
    });

    for (const status of [
      "AI_SCREENING",
      "AI_PENDING_RETRY",
      "OPEN_LOCAL",
      "OPEN_JURY",
    ] as const) {
      const landmark = setupAttachMock({
        status,
        updatedAt: RECENT_1H,
        rejectedAt: null,
        requiresLandmarkPhoto: true,
        imageCount: 1,
      });
      const landmarkResult = await createPrismaTreeStores(
        landmark.prisma,
      ).lifecycle.attachMilestoneEvidence(
        { ...attachInput(), isLandmarkPhoto: true },
        NOW,
      );
      expect(landmarkResult.ok, status).toBe(true);
      expect(argsAt(landmark, "media.create").data, status).toMatchObject({
        isLandmarkPhoto: true,
      });
      expect(landmark.callsFor("treeMilestone.updateMany"), status).toHaveLength(
        0,
      );
    }
  });

  it("contestAiRejection anchors grace on rejectedAt and persists trimmed contestReason", async () => {
    const allowed = createPrismaMock();
    allowed.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      status: "AI_REJECTED",
      updatedAt: OLD_49H,
      rejectedAt: RECENT_1H,
      windowClosesAt: null,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
      },
    }));
    allowed.on("media.count", () => 1);
    allowed.on("user.findUnique", () => ({ policingPoints: 1 }));
    allowed.on("user.updateMany", () => ({ count: 1 }));
    allowed.on("treeMilestone.updateMany", () => ({ count: 1 }));
    const allowedStores = createPrismaTreeStores(allowed.prisma);

    const allowedResult = await allowedStores.lifecycle.contestAiRejection(
      {
        callerId: "planter-1",
        milestoneId: "milestone-1",
        reason: "  Sapling visible behind the fence  ",
      },
      NOW,
    );

    expect(allowedResult).toEqual({
      ok: true,
      milestoneId: "milestone-1",
      treeId: "tree-1",
    });
    expect(argsAt(allowed, "treeMilestone.findUnique").select).toMatchObject({
      rejectedAt: true,
    });
    expect(argsAt(allowed, "treeMilestone.updateMany").data).toMatchObject({
      status: "OPEN_JURY",
      contestReason: "Sapling visible behind the fence",
      escalatedJuryAt: NOW,
      updatedAt: NOW,
    });

    const blocked = createPrismaMock();
    blocked.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      status: "AI_REJECTED",
      updatedAt: RECENT_1H,
      rejectedAt: OLD_49H,
      windowClosesAt: null,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        archivedAt: null,
      },
    }));
    const blockedStores = createPrismaTreeStores(blocked.prisma);

    const blockedResult = await blockedStores.lifecycle.contestAiRejection(
      {
        callerId: "planter-1",
        milestoneId: "milestone-1",
        reason: "Sapling visible behind the fence",
      },
      NOW,
    );

    expect(blockedResult).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });
    expect(blocked.callsFor("user.updateMany")).toHaveLength(0);
    expect(blocked.callsFor("treeMilestone.updateMany")).toHaveLength(0);
  });

  it("expireAiRejectedMilestones selects AI_REJECTED rows by rejectedAt ?? updatedAt grace cutoff", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findMany", () => []);
    const stores = createPrismaTreeStores(mock.prisma);

    await stores.workers.expireAiRejectedMilestones(NOW);

    const cutoff = new Date(
      NOW.getTime() - verificationV2Config.aiRejectGraceHours * HOUR_MS,
    );
    const rejectedQuery = mock
      .callsFor("treeMilestone.findMany")
      .map((call) => call.args as { where?: { status?: string; OR?: unknown } })
      .find((args) => args.where?.status === "AI_REJECTED");

    expect(rejectedQuery?.where?.OR).toEqual([
      { rejectedAt: { lte: cutoff } },
      { rejectedAt: null, updatedAt: { lte: cutoff } },
    ]);
  });

  it("expireAiRejectedMilestones excludes FLAGGED trees from all three sweeps", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findMany", () => []);
    const stores = createPrismaTreeStores(mock.prisma);

    await stores.workers.expireAiRejectedMilestones(NOW);

    const queries = mock
      .callsFor("treeMilestone.findMany")
      .map(
        (call) =>
          call.args as {
            where?: { status?: string; tree?: unknown };
          },
      );
    expect(queries.map((query) => query.where?.status).sort()).toEqual([
      "AI_PENDING_RETRY",
      "AI_REJECTED",
      "AI_SCREENING",
      "OPEN_JURY",
    ]);
    for (const query of queries) {
      expect(query.where?.tree).toEqual({ status: { not: "FLAGGED" } });
    }
  });

  it("expireAiRejectedMilestones sweeps stalled AI_PENDING_RETRY rows by retry grace, null retry timeout, or zero IMAGE media", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findMany", (args) => {
      const status = (
        args as { where?: { status?: string } }
      ).where?.status;
      if (status === "AI_PENDING_RETRY") {
        return [{ id: "milestone-retry-stalled" }];
      }
      return [];
    });
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    const stores = createPrismaTreeStores(mock.prisma);

    await stores.workers.expireAiRejectedMilestones(NOW);

    const retryQuery = mock
      .callsFor("treeMilestone.findMany")
      .map(
        (call) =>
          call.args as { where?: { status?: string; OR?: unknown } },
      )
      .find((args) => args.where?.status === "AI_PENDING_RETRY");

    expect(retryQuery?.where?.OR).toEqual([
      {
        aiNextRetryAt: {
          lte: new Date(NOW.getTime() - HOUR_MS),
        },
      },
      {
        aiNextRetryAt: null,
        updatedAt: { lte: new Date(NOW.getTime() - HOUR_MS) },
      },
      { media: { none: { type: "IMAGE" } } },
    ]);
    expect(argsAt(mock, "treeMilestone.updateMany")).toEqual({
      where: {
        id: "milestone-retry-stalled",
        status: "AI_PENDING_RETRY",
      },
      data: {
        status: "OPEN_JURY",
        escalatedJuryAt: NOW,
        aiVerdict: "ERROR",
        aiUnverifiedFlag: true,
        aiNextRetryAt: null,
        updatedAt: NOW,
      },
    });
  });

  it("claimNextJuryAssignment randomizes honeypot pages and omits aiSummary from both DTOs", async () => {
    const randomValues = [0.05, 0.5, 0.99];
    let randomIndex = 0;
    const random = () => {
      const value =
        randomValues[Math.min(randomIndex, randomValues.length - 1)] ?? 0;
      randomIndex += 1;
      return value;
    };

    const honeyMock = createPrismaMock();
    honeyMock.on("user.findUnique", () => ({
      id: "steward-1",
      username: "steward-1",
      referrer: null,
      trustTier: "STEWARD",
      stewardSuspendedUntil: null,
      points: 20,
    }));
    honeyMock.on("juryAssignment.count", () => 0);
    honeyMock.on("juryAssignment.findMany", () => []);
    honeyMock.on("milestoneVerification.findMany", () => []);
    honeyMock.on("treeMilestone.count", () => 60);
    honeyMock.on("treeMilestone.findMany", (args) => {
      const status = (args as { where?: { status?: unknown } }).where?.status;
      if (status === "OPEN_JURY") {
        return [];
      }
      return [makeCandidate("a"), makeCandidate("b")];
    });
    honeyMock.on("juryAssignment.create", () => ({ id: "assignment-1" }));
    const honeyStores = createPrismaTreeStores(honeyMock.prisma);

    const honeyResult = await honeyStores.lifecycle.claimNextJuryAssignment(
      { stewardId: "steward-1", random },
      NOW,
    );

    expect(honeyResult).toMatchObject({
      ok: true,
      assignmentId: "assignment-1",
      stage: "PLANTING",
      exifStatus: "STRIPPED",
      contestReason: "Contest b",
    });
    expect(honeyResult).not.toHaveProperty("aiSummary");
    expect(Object.keys(honeyResult).sort()).toEqual(
      [
        "ok",
        "assignmentId",
        "stage",
        "expiresAt",
        "mediaUrls",
        "priorMediaUrls",
        "latitude",
        "longitude",
        "exifStatus",
        "contestReason",
        "aiUnverifiedFlag",
        "captureWarnings",
        "gpsAccuracyMeters",
        "matchesPriorLandmark",
        "hasLandmarkPhoto",
      ].sort(),
    );
    expect(honeyResult).toMatchObject({
      aiUnverifiedFlag: false,
      captureWarnings: ["EXIF_STRIPPED"],
      gpsAccuracyMeters: 18,
      matchesPriorLandmark: null,
      hasLandmarkPhoto: true,
    });
    expect(argsAt(honeyMock, "treeMilestone.count").where).toMatchObject({
      status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
      tree: { status: { not: "FLAGGED" } },
    });
    const honeyFindMany = honeyMock
      .callsFor("treeMilestone.findMany")
      .map(
        (call) =>
          call.args as {
            where?: { status?: unknown };
            skip?: number;
            take?: number;
            select?: Record<string, unknown>;
          },
      )
      .find((args) => typeof args.where?.status === "object");
    expect(honeyFindMany).toMatchObject({ skip: 18, take: 25 });
    expect(honeyFindMany?.select).toMatchObject({ contestReason: true });
    expect(honeyFindMany?.select).not.toHaveProperty("aiSummary");
    expect(argsAt(honeyMock, "juryAssignment.create").data).toMatchObject({
      isHoneypot: true,
      honeypotMilestoneId: "b",
      milestoneId: null,
    });

    const realMock = createPrismaMock();
    realMock.on("user.findUnique", () => ({
      id: "steward-1",
      username: "steward-1",
      referrer: null,
      trustTier: "STEWARD",
      stewardSuspendedUntil: null,
      points: 20,
    }));
    realMock.on("juryAssignment.count", () => 0);
    realMock.on("juryAssignment.findMany", () => []);
    realMock.on("milestoneVerification.findMany", () => []);
    realMock.on("milestoneVerification.count", () => 0);
    realMock.on("treeMilestone.findMany", () => [makeCandidate("open")]);
    realMock.on("juryAssignment.create", () => ({ id: "assignment-real" }));
    const realStores = createPrismaTreeStores(realMock.prisma);

    const realResult = await realStores.lifecycle.claimNextJuryAssignment(
      { stewardId: "steward-1", random: () => 0.99 },
      NOW,
    );

    expect(realResult).toMatchObject({
      ok: true,
      assignmentId: "assignment-real",
      contestReason: "Contest open",
    });
    expect(realResult).not.toHaveProperty("aiSummary");
    expect(Object.keys(realResult).sort()).toEqual(
      Object.keys(honeyResult).sort(),
    );
    const realFindMany = argsAt(realMock, "treeMilestone.findMany");
    expect(realFindMany.select).toMatchObject({ contestReason: true });
    expect(realFindMany.select).not.toHaveProperty("aiSummary");
  });

  it("claimNextJuryAssignment falls back once to skip 0 take 50 when the sampled honeypot page has no eligible candidates", async () => {
    const randomValues = [0.05, 0, 0];
    let randomIndex = 0;
    const random = () => {
      const value = randomValues[randomIndex] ?? 0;
      randomIndex += 1;
      return value;
    };
    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({
      id: "steward-1",
      username: "steward-1",
      referrer: null,
      trustTier: "STEWARD",
      stewardSuspendedUntil: null,
      points: 20,
    }));
    mock.on("juryAssignment.count", () => 0);
    mock.on("juryAssignment.findMany", () => []);
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("treeMilestone.count", () => 60);
    let honeypotPage = 0;
    mock.on("treeMilestone.findMany", () => {
      honeypotPage += 1;
      if (honeypotPage === 1) {
        return [makeCandidate("ineligible", { planterId: "steward-1" })];
      }
      return [makeCandidate("eligible")];
    });
    mock.on("juryAssignment.create", () => ({ id: "assignment-fallback" }));
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.lifecycle.claimNextJuryAssignment(
      { stewardId: "steward-1", random },
      NOW,
    );

    expect(result).toMatchObject({
      ok: true,
      assignmentId: "assignment-fallback",
      contestReason: "Contest eligible",
    });
    const findManyCalls = mock
      .callsFor("treeMilestone.findMany")
      .map(
        (call) =>
          call.args as {
            where?: { status?: unknown };
            skip?: number;
            take?: number;
          },
      );
    expect(findManyCalls).toHaveLength(2);
    expect(findManyCalls[0]).toMatchObject({ skip: 0, take: 25 });
    expect(findManyCalls[1]).toMatchObject({ skip: 0, take: 50 });
    expect(argsAt(mock, "juryAssignment.create").data).toMatchObject({
      isHoneypot: true,
      honeypotMilestoneId: "eligible",
    });
  });

  it("submitJuryVote rejects demoted or suspended stewards before loading targets or mutating", async () => {
    for (const userOverrides of [
      { trustTier: "SEEDLING" },
      {
        trustTier: "STEWARD",
        stewardSuspendedUntil: new Date(NOW.getTime() + HOUR_MS),
      },
    ]) {
      const mock = setupVoteMock({ userOverrides });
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
        ok: false,
        failure: "forbidden",
        status: 403,
      });
      expect(mock.callsFor("treeMilestone.findUnique")).toHaveLength(0);
      expect(mock.callsFor("user.updateMany")).toHaveLength(0);
      expect(mock.callsFor("milestoneVerification.create")).toHaveLength(0);
      expect(mock.callsFor("juryAssignment.updateMany")).toHaveLength(0);
    }
  });

  it("submitJuryVote rejects insufficient stake before mutations on both honeypot and real paths", async () => {
    const honeypotMock = setupVoteMock({
      honeypot: true,
      userOverrides: { points: 0 },
    });
    const honeypotStores = createPrismaTreeStores(honeypotMock.prisma);

    const honeypotResult = await honeypotStores.lifecycle.submitJuryVote(
      {
        stewardId: "steward-1",
        assignmentId: "jury-1",
        isAuthentic: true,
      },
      NOW,
    );

    expect(honeypotResult).toMatchObject({
      ok: false,
      failure: "insufficient_points",
      status: 400,
    });
    expect(honeypotMock.callsFor("user.updateMany")).toHaveLength(0);
    expect(honeypotMock.callsFor("juryAssignment.updateMany")).toHaveLength(0);
    expect(honeypotMock.callsFor("epochShare.createMany")).toHaveLength(0);

    const realMock = setupVoteMock({ userOverrides: { points: 0 } });
    const realStores = createPrismaTreeStores(realMock.prisma);

    const realResult = await realStores.lifecycle.submitJuryVote(
      {
        stewardId: "steward-1",
        assignmentId: "jury-1",
        isAuthentic: true,
      },
      NOW,
    );

    expect(realResult).toMatchObject({
      ok: false,
      failure: "insufficient_points",
      status: 400,
    });
    expect(realMock.callsFor("user.updateMany")).toHaveLength(0);
    expect(realMock.callsFor("milestoneVerification.create")).toHaveLength(0);
    expect(realMock.callsFor("juryAssignment.updateMany")).toHaveLength(0);
    expect(realMock.callsFor("tree.updateMany")).toHaveLength(0);
  });

  it("releaseJuryAssignment expires an active lease and enforces 404/403/409 guards", async () => {
    const success = createPrismaMock();
    success.on("juryAssignment.findUnique", () => ({
      id: "jury-1",
      stewardId: "steward-1",
      status: "ASSIGNED",
    }));
    success.on("juryAssignment.updateMany", () => ({ count: 1 }));
    const successStores = createPrismaTreeStores(success.prisma);

    await expect(
      successStores.lifecycle.releaseJuryAssignment(
        { stewardId: "steward-1", assignmentId: "jury-1" },
        NOW,
      ),
    ).resolves.toEqual({ ok: true, assignmentId: "jury-1" });
    expect(argsAt(success, "juryAssignment.findUnique").select).toMatchObject({
      id: true,
      stewardId: true,
      status: true,
    });
    expect(argsAt(success, "juryAssignment.updateMany")).toEqual({
      where: { id: "jury-1", stewardId: "steward-1", status: "ASSIGNED" },
      data: { status: "EXPIRED", expiresAt: NOW, updatedAt: NOW },
    });

    const missing = createPrismaMock();
    missing.on("juryAssignment.findUnique", () => null);
    const missingStores = createPrismaTreeStores(missing.prisma);
    await expect(
      missingStores.lifecycle.releaseJuryAssignment(
        { stewardId: "steward-1", assignmentId: "missing" },
        NOW,
      ),
    ).resolves.toEqual({
      ok: false,
      failure: "not_found",
      status: 404,
      message: "Jury assignment not found",
    });
    expect(missing.callsFor("juryAssignment.updateMany")).toHaveLength(0);

    const wrongSteward = createPrismaMock();
    wrongSteward.on("juryAssignment.findUnique", () => ({
      id: "jury-1",
      stewardId: "steward-2",
      status: "ASSIGNED",
    }));
    const wrongStores = createPrismaTreeStores(wrongSteward.prisma);
    await expect(
      wrongStores.lifecycle.releaseJuryAssignment(
        { stewardId: "steward-1", assignmentId: "jury-1" },
        NOW,
      ),
    ).resolves.toEqual({
      ok: false,
      failure: "forbidden",
      status: 403,
      message: "This jury assignment belongs to another steward",
    });
    expect(wrongSteward.callsFor("juryAssignment.updateMany")).toHaveLength(0);

    for (const status of ["EXPIRED", "SUBMITTED"]) {
      const inactive = createPrismaMock();
      inactive.on("juryAssignment.findUnique", () => ({
        id: "jury-1",
        stewardId: "steward-1",
        status,
      }));
      const inactiveStores = createPrismaTreeStores(inactive.prisma);
      await expect(
        inactiveStores.lifecycle.releaseJuryAssignment(
          { stewardId: "steward-1", assignmentId: "jury-1" },
          NOW,
        ),
      ).resolves.toEqual({
        ok: false,
        failure: "assignment_not_active",
        status: 409,
        message: "This jury assignment is no longer active",
      });
      expect(inactive.callsFor("juryAssignment.updateMany")).toHaveLength(0);
    }
  });
});

describe("createPrismaTreeStores — Task 3 fail-closed AI retry and warnings", () => {
  function setupAttachMock() {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      status: "AWAITING_EVIDENCE",
      aiReuploadUsed: false,
      updatedAt: NOW,
      rejectedAt: null,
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
    mock.on("media.create", () => ({ id: "media-1" }));
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("tree.updateMany", () => ({ count: 1 }));
    return mock;
  }

  it("persists captureWarnings on media and resets AI retry fields when attaching evidence", async () => {
    const mock = setupAttachMock();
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
        phash: null,
        exifStatus: "STRIPPED",
        exifTakenAt: null,
        exifLat: null,
        exifLng: null,
        captureWarnings: ["PHASH_MISSING", "EXIF_STRIPPED"],
      },
      NOW,
    );

    expect(result).toMatchObject({ ok: true, mediaId: "media-1" });
    expect(argsAt(mock, "media.create").data).toMatchObject({
      captureWarnings: ["PHASH_MISSING", "EXIF_STRIPPED"],
    });
    expect(argsAt(mock, "treeMilestone.updateMany").data).toMatchObject({
      status: "AI_SCREENING",
      aiAttempts: 0,
      aiUnverifiedFlag: false,
      aiNextRetryAt: null,
    });
  });

  it("persists exponential AI_PENDING_RETRY state and escalates the third failure to OPEN_JURY", async () => {
    const first = createPrismaMock();
    first.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      stage: "PLANTING",
      status: "AI_SCREENING",
      openedLocalAt: null,
      aiAttempts: 0,
      media: [{ id: "media-1" }],
      tree: { id: "tree-1", status: "LISTED" },
    }));
    first.on("media.count", () => 1);
    first.on("treeMilestone.updateMany", () => ({ count: 1 }));
    first.on("tree.updateMany", () => ({ count: 1 }));
    const firstStores = createPrismaTreeStores(first.prisma);

    await expect(
      firstStores.workers.applyMilestoneScreen(
        "milestone-1",
        {
          route: "AI_PENDING_RETRY",
          verdict: "ERROR",
          confidence: null,
          summary: "Primary and fallback timed out",
        },
        NOW,
      ),
    ).resolves.toEqual({
      outcome: "ai_pending_retry",
      nextAttempt: 1,
      nextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      retryMediaId: "media-1",
    });
    expect(argsAt(first, "treeMilestone.findUnique").select).toMatchObject({
      media: {
        where: { type: "IMAGE" },
        orderBy: { id: "asc" },
        take: 1,
        select: { id: true },
      },
    });
    expect(argsAt(first, "treeMilestone.updateMany").where).toEqual({
      id: "milestone-1",
      status: { in: ["AI_SCREENING", "AI_PENDING_RETRY"] },
      aiAttempts: 0,
    });
    expect(argsAt(first, "treeMilestone.updateMany").data).toMatchObject({
      status: "AI_PENDING_RETRY",
      aiAttempts: 1,
      aiVerdict: "ERROR",
      aiNextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      updatedAt: NOW,
    });

    const exhausted = createPrismaMock();
    exhausted.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      stage: "PLANTING",
      status: "AI_PENDING_RETRY",
      openedLocalAt: null,
      aiAttempts: 2,
      tree: { id: "tree-1", status: "LISTED" },
    }));
    exhausted.on("media.count", () => 1);
    exhausted.on("treeMilestone.updateMany", () => ({ count: 1 }));
    exhausted.on("tree.updateMany", () => ({ count: 1 }));
    const exhaustedStores = createPrismaTreeStores(exhausted.prisma);

    await expect(
      exhaustedStores.workers.applyMilestoneScreen(
        "milestone-1",
        {
          route: "AI_PENDING_RETRY",
          verdict: "ERROR",
          confidence: null,
          summary: "Primary and fallback timed out",
        },
        NOW,
      ),
    ).resolves.toEqual({ outcome: "open_jury" });
    expect(argsAt(exhausted, "treeMilestone.updateMany").data).toMatchObject({
      status: "OPEN_JURY",
      aiAttempts: 3,
      aiUnverifiedFlag: true,
      aiVerdict: "ERROR",
      escalatedJuryAt: NOW,
      aiNextRetryAt: null,
      updatedAt: NOW,
    });
  });

  it("ignores a retried apply step when aiAttempts already advanced past the event attempt", async () => {
    const retry = createPrismaMock();
    retry.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      stage: "PLANTING",
      status: "AI_PENDING_RETRY",
      openedLocalAt: null,
      aiAttempts: 1,
      media: [{ id: "media-1" }],
      tree: { id: "tree-1", status: "LISTED" },
    }));
    retry.on("media.count", () => 1);
    retry.on("treeMilestone.updateMany", () => ({ count: 1 }));
    retry.on("tree.updateMany", () => ({ count: 1 }));
    const stores = createPrismaTreeStores(retry.prisma);

    await expect(
      stores.workers.applyMilestoneScreen(
        "milestone-1",
        {
          route: "AI_PENDING_RETRY",
          verdict: "ERROR",
          confidence: null,
          summary: "Primary and fallback timed out",
        },
        NOW,
        "media-1",
        0,
      ),
    ).resolves.toEqual({ outcome: "ignored" });
    expect(retry.callsFor("treeMilestone.updateMany")).toHaveLength(0);
    expect(retry.callsFor("tree.updateMany")).toHaveLength(0);
  });

  it("routes stalled AI_SCREENING milestones to OPEN_JURY with aiUnverifiedFlag in expireAiRejectedMilestones", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findMany", (args) => {
      const status = (args as { where?: { status?: string } }).where?.status;
      if (status === "AI_SCREENING") {
        return [{ id: "milestone-stale" }];
      }
      return [];
    });
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    const stores = createPrismaTreeStores(mock.prisma);

    await expect(
      stores.workers.expireAiRejectedMilestones(NOW),
    ).resolves.toEqual({ expiredFakeCount: 0, expiredUnresolvedCount: 0 });
    expect(argsAt(mock, "treeMilestone.updateMany")).toEqual({
      where: { id: "milestone-stale", status: "AI_SCREENING" },
      data: {
        status: "OPEN_JURY",
        escalatedJuryAt: NOW,
        aiVerdict: "ERROR",
        aiUnverifiedFlag: true,
        updatedAt: NOW,
      },
    });
  });

  it("lists due AI_PENDING_RETRY milestones including mediaId and attempt", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findMany", () => [
      {
        id: "milestone-1",
        aiAttempts: 1,
        media: [{ id: "media-1" }],
      },
      {
        id: "milestone-empty",
        aiAttempts: 1,
        media: [],
      },
    ]);
    const stores = createPrismaTreeStores(mock.prisma);

    await expect(stores.workers.listDueAiScreenings(NOW)).resolves.toEqual([
      { milestoneId: "milestone-1", mediaId: "media-1", attempt: 1 },
    ]);
    const args = argsAt(mock, "treeMilestone.findMany");
    expect(args.where).toMatchObject({
      status: "AI_PENDING_RETRY",
      aiNextRetryAt: { lte: NOW },
      tree: { status: { not: "FLAGGED" } },
    });
    expect(args.select).toMatchObject({
      id: true,
      aiAttempts: true,
    });
  });

  it("persists local verification captureWarnings and continuity flags, escalating to OPEN_JURY", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      stage: "PLANTING",
      status: "OPEN_LOCAL",
      stakeDebited: 5,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        isAuthentic: false,
        dateVerified: null,
        localBountyId: null,
        localBounty: null,
        archivedAt: null,
        planter: {
          username: "planter-1",
          referrer: null,
          points: 10,
          trustTier: "SEEDLING",
          referralActivatedAt: null,
          referralSurvivalBonusAt: null,
        },
      },
    }));
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("user.findUnique", () => ({
      points: 20,
      trustTier: "SEEDLING",
      username: "verifier-1",
      referrer: null,
    }));
    mock.on("milestoneVerification.count", () => 0);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("milestoneVerification.create", () => ({ id: "mver-new" }));
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("tree.updateMany", () => ({ count: 1 }));
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.lifecycle.submitLocalVerification(
      {
        callerId: "verifier-1",
        milestoneId: "milestone-1",
        latitude: 1.5,
        longitude: 2.5,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW,
        phash: null,
        exifStatus: "STRIPPED",
        exifTakenAt: null,
        exifLat: null,
        exifLng: null,
        distanceMeters: 10,
        captureWarnings: ["PHASH_MISSING"],
        aiContinuityMatched: false,
        aiContinuityCheckedAt: NOW,
      },
      NOW,
    );

    expect(result).toMatchObject({
      ok: true,
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    expect(argsAt(mock, "milestoneVerification.create").data).toMatchObject({
      captureWarnings: expect.arrayContaining([
        "PHASH_MISSING",
        "AI_CONTINUITY_MISMATCH",
      ]),
      aiContinuityMatched: false,
      aiContinuityCheckedAt: NOW,
    });
    expect(argsAt(mock, "treeMilestone.updateMany").data).toMatchObject({
      status: "OPEN_JURY",
      escalatedJuryAt: NOW,
      aiUnverifiedFlag: true,
    });
  });
});
