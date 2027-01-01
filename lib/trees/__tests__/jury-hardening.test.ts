import { describe, expect, it } from "vitest";

import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";

import {
  NOW,
  PLANTER,
  daysFromNow,
  makeJuryAssignment,
  makeMedia,
  makeMilestone,
  makeTree,
  makeUser,
} from "./fixtures";

const HOUR_MS = 60 * 60 * 1000;
const OLD_49H = new Date(NOW.getTime() - 49 * HOUR_MS);
const RECENT_1H = new Date(NOW.getTime() - HOUR_MS);

const STEWARD = { id: "steward-1", username: "steward-1" };

function stewardUser(overrides: Record<string, unknown> = {}) {
  return makeUser({
    id: STEWARD.id,
    username: STEWARD.username,
    points: 20,
    policingPoints: 0,
    trustScore: 95,
    trustTier: "STEWARD",
    accurateVerifications: 10,
    totalVerifications: 10,
    createdAt: daysFromNow(-60),
    ...overrides,
  });
}

function imageMedia(
  id: string,
  treeId: string,
  milestoneId: string,
  url?: string,
  overrides: Partial<ReturnType<typeof makeMedia>> = {},
) {
  return makeMedia({
    id,
    treeId,
    milestoneId,
    type: "IMAGE",
    url: url ?? `https://cdn.example.com/${id}.jpg`,
    ...overrides,
  });
}

function randomSequence(values: readonly number[]) {
  let index = 0;
  return () => {
    const value =
      values[Math.min(index, values.length - 1)] ?? values[values.length - 1];
    index += 1;
    return value ?? 0;
  };
}

function rejectedMilestoneHarness(options: {
  rejectedAt?: Date | null;
  updatedAt?: Date;
  treeStatus?: "PLANTED" | "LISTED";
  policingPoints?: number;
  points?: number;
} = {}) {
  return createTestTreeHarness({
    now: NOW,
    seed: {
      users: [
        makeUser({
          id: PLANTER.id,
          username: PLANTER.username,
          points: options.points ?? 10,
          policingPoints: options.policingPoints ?? 2,
          trustScore: 40,
          trustTier: "SEEDLING",
        }),
      ],
      trees: [
        makeTree({
          id: "tree-1",
          planterId: PLANTER.id,
          status: options.treeStatus ?? "LISTED",
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          treeId: "tree-1",
          status: "AI_REJECTED",
          aiReuploadUsed: false,
          updatedAt: options.updatedAt ?? OLD_49H,
          rejectedAt:
            options.rejectedAt === undefined
              ? RECENT_1H
              : options.rejectedAt,
        }),
      ],
      media: [
        imageMedia(
          "media-old",
          "tree-1",
          "milestone-1",
          "https://cdn.example.com/old.jpg",
        ),
      ],
    },
  });
}

const ATTACH_INPUT = {
  callerId: PLANTER.id,
  milestoneId: "milestone-1",
  url: "https://cdn.example.com/new.jpg",
  type: "IMAGE" as const,
  handle: "handle-new",
  capturedLat: 1.5,
  capturedLng: 2.5,
  capturedAt: NOW,
  phash: null,
  exifStatus: "STRIPPED" as const,
  exifTakenAt: null,
  exifLat: null,
  exifLng: null,
};

describe("Steward Jury hardening — rejectedAt and contestReason", () => {
  it("persists rejectedAt on applyMilestoneScreen for rejection and clears it when opening local", async () => {
    const rejected = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [makeTree({ id: "tree-1", status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [imageMedia("media-1", "tree-1", "milestone-1")],
      },
    });

    const rejectedResult =
      await rejected.stores.ports.workers.applyMilestoneScreen(
        "milestone-1",
        {
          route: "AI_REJECTED",
          verdict: "REJECT",
          confidence: 0.92,
          summary: "Stock photo detected",
        },
        NOW,
        "media-1",
      );
    expect(rejectedResult).toEqual({ outcome: "ai_rejected" });
    expect(rejected.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_REJECTED",
      rejectedAt: NOW,
    });

    const opened = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [makeTree({ id: "tree-1", status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "AI_SCREENING",
            rejectedAt: daysFromNow(-1),
          }),
        ],
        media: [imageMedia("media-1", "tree-1", "milestone-1")],
      },
    });
    const openResult = await opened.stores.ports.workers.applyMilestoneScreen(
      "milestone-1",
      {
        route: "OPEN_LOCAL",
        verdict: "PASS",
        confidence: 0.9,
        summary: "Sapling detected",
      },
      NOW,
      "media-1",
    );
    expect(openResult).toEqual({ outcome: "open_local" });
    expect(opened.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_LOCAL",
      rejectedAt: null,
    });
  });

  it("anchors the 48h grace window on rejectedAt when it differs from updatedAt", async () => {
    const recentContextHarness = rejectedMilestoneHarness({
      updatedAt: OLD_49H,
      rejectedAt: RECENT_1H,
    });
    const context =
      await recentContextHarness.stores.ports.lifecycle.getMilestoneEvidenceContext(
        "milestone-1",
      );
    expect(context?.rejectedAt).toEqual(RECENT_1H);

    const fallbackContextHarness = rejectedMilestoneHarness({
      updatedAt: OLD_49H,
      rejectedAt: null,
    });
    const fallbackContext =
      await fallbackContextHarness.stores.ports.lifecycle.getMilestoneEvidenceContext(
        "milestone-1",
      );
    expect(fallbackContext?.rejectedAt).toEqual(OLD_49H);

    const attachAllowed = rejectedMilestoneHarness({
      updatedAt: OLD_49H,
      rejectedAt: RECENT_1H,
    });
    const attached =
      await attachAllowed.stores.ports.lifecycle.attachMilestoneEvidence(
        ATTACH_INPUT,
        NOW,
      );
    expect(attached.ok).toBe(true);
    expect(attachAllowed.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_SCREENING",
      rejectedAt: null,
      contestReason: null,
      aiReuploadUsed: true,
    });

    const attachBlocked = rejectedMilestoneHarness({
      updatedAt: RECENT_1H,
      rejectedAt: OLD_49H,
    });
    const blocked =
      await attachBlocked.stores.ports.lifecycle.attachMilestoneEvidence(
        ATTACH_INPUT,
        NOW,
      );
    expect(blocked).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });

    const contestAllowed = rejectedMilestoneHarness({
      updatedAt: OLD_49H,
      rejectedAt: RECENT_1H,
    });
    const contested = await contestAllowed.lifecycle.contestAiRejection(
      PLANTER,
      {
        milestoneId: "milestone-1",
        reason: "  Sapling clearly visible behind the fence  ",
      },
    );
    expect(contested).toEqual({ ok: true, milestoneId: "milestone-1" });
    expect(contestAllowed.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_JURY",
      contestReason: "Sapling clearly visible behind the fence",
    });
    expect(
      contestAllowed.stores.users.get(PLANTER.id)?.policingPoints,
    ).toBe(1);

    const contestBlocked = rejectedMilestoneHarness({
      updatedAt: RECENT_1H,
      rejectedAt: OLD_49H,
    });
    const blockedContest = await contestBlocked.lifecycle.contestAiRejection(
      PLANTER,
      {
        milestoneId: "milestone-1",
        reason: "Sapling clearly visible behind the fence",
      },
    );
    expect(blockedContest).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });
    expect(
      contestBlocked.stores.users.get(PLANTER.id)?.policingPoints,
    ).toBe(2);
    expect(contestBlocked.stores.milestones.get("milestone-1")?.status).toBe(
      "AI_REJECTED",
    );

    const expireRecent = rejectedMilestoneHarness({
      updatedAt: OLD_49H,
      rejectedAt: RECENT_1H,
    });
    const notExpired = await expireRecent.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(notExpired.expiredFakeCount).toBe(0);
    expect(expireRecent.stores.milestones.get("milestone-1")?.status).toBe(
      "AI_REJECTED",
    );

    const expireOld = rejectedMilestoneHarness({
      updatedAt: RECENT_1H,
      rejectedAt: OLD_49H,
    });
    const expired = await expireOld.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(expired.expiredFakeCount).toBe(1);
    expect(expireOld.stores.milestones.get("milestone-1")?.status).toBe(
      "VERIFIED_FAKE",
    );
  });

  it("clears rejectedAt and contestReason on re-upload and persists trimmed contestReason", async () => {
    const harness = rejectedMilestoneHarness({
      updatedAt: RECENT_1H,
      rejectedAt: RECENT_1H,
    });
    harness.stores.milestones.set("milestone-1", {
      ...harness.stores.milestones.get("milestone-1")!,
      contestReason: "Previous contest note",
    });
    const attached =
      await harness.stores.ports.lifecycle.attachMilestoneEvidence(
        ATTACH_INPUT,
        NOW,
      );
    expect(attached.ok).toBe(true);
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_SCREENING",
      rejectedAt: null,
      contestReason: null,
    });
  });
});

describe("Steward Jury hardening — blinded DTO and randomized honeypots", () => {
  function claimSeed() {
    return {
      users: [
        makeUser({
          id: PLANTER.id,
          username: "visible-planter",
          points: 10,
        }),
        makeUser({
          id: "hidden-planter",
          username: "hidden-planter",
          points: 10,
        }),
        makeUser({
          id: "open-planter",
          username: "open-planter",
          points: 10,
        }),
        stewardUser(),
      ],
      trees: [
        makeTree({
          id: "tree-hist-a",
          planterId: "hidden-planter",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
        makeTree({
          id: "tree-hist-b",
          planterId: PLANTER.id,
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
        makeTree({
          id: "tree-open",
          planterId: "open-planter",
          status: "LISTED",
          isAuthentic: false,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-hist-a",
          treeId: "tree-hist-a",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-5),
          contestReason: "First contest",
        }),
        makeMilestone({
          id: "milestone-hist-b",
          treeId: "tree-hist-b",
          status: "VERIFIED_FAKE",
          verifiedAt: daysFromNow(-4),
          contestReason: "Second contest",
          aiRawSignals: { matchesPriorLandmark: false },
        }),
        makeMilestone({
          id: "milestone-open",
          treeId: "tree-open",
          status: "OPEN_JURY",
          escalatedJuryAt: NOW,
          contestReason: "Open contest",
          aiUnverifiedFlag: true,
          aiRawSignals: { matchesPriorLandmark: true },
        }),
      ],
      media: [
        imageMedia("media-hist-a", "tree-hist-a", "milestone-hist-a"),
        imageMedia("media-hist-b", "tree-hist-b", "milestone-hist-b", undefined, {
          captureWarnings: ["IMPOSSIBLE_TRAVEL"],
          gpsAccuracyMeters: 8,
          isLandmarkPhoto: false,
        }),
        imageMedia("media-open", "tree-open", "milestone-open", undefined, {
          captureWarnings: ["ZERO_GPS_ACCURACY", "EXIF_STRIPPED"],
          gpsAccuracyMeters: 35,
          isLandmarkPhoto: true,
        }),
      ],
    };
  }

  const EXPECTED_KEYS = [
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
  ].sort();

  it("omits sensitive fields, exposes neutral forensic fields, and returns identical keys for real and honeypot DTOs", async () => {
    const real = createTestTreeHarness({
      now: NOW,
      seed: claimSeed(),
      random: () => 0.99,
    });
    const realResult = await real.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(realResult.ok).toBe(true);
    if (!realResult.ok) return;
    expect(Object.keys(realResult).sort()).toEqual(EXPECTED_KEYS);
    expect(realResult).not.toHaveProperty("aiSummary");
    expect(realResult).not.toHaveProperty("aiVerdict");
    expect(realResult).toMatchObject({
      aiUnverifiedFlag: true,
      captureWarnings: ["ZERO_GPS_ACCURACY", "EXIF_STRIPPED"],
      gpsAccuracyMeters: 35,
      matchesPriorLandmark: true,
      hasLandmarkPhoto: true,
    });
    expect(realResult.contestReason).toBe("Open contest");

    const honey = createTestTreeHarness({
      now: NOW,
      seed: claimSeed(),
      random: randomSequence([0.05, 0.9]),
    });
    const honeyResult = await honey.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(honeyResult.ok).toBe(true);
    if (!honeyResult.ok) return;
    expect(Object.keys(honeyResult).sort()).toEqual(EXPECTED_KEYS);
    expect(honeyResult).not.toHaveProperty("aiSummary");
    expect(honeyResult).not.toHaveProperty("aiVerdict");
    expect(honeyResult).not.toHaveProperty("isHoneypot");
    expect(honeyResult).not.toHaveProperty("planter");
    expect(honeyResult).not.toHaveProperty("planterId");
    expect(honeyResult).toMatchObject({
      aiUnverifiedFlag: false,
      captureWarnings: ["IMPOSSIBLE_TRAVEL"],
      gpsAccuracyMeters: 8,
      matchesPriorLandmark: false,
      hasLandmarkPhoto: false,
    });
    expect(honeyResult.contestReason).toBe("Second contest");
    expect(JSON.stringify(honeyResult)).not.toContain("hidden-planter");
    expect(
      honey.stores.juryAssignments.get(honeyResult.assignmentId),
    ).toMatchObject({
      isHoneypot: true,
      honeypotMilestoneId: "milestone-hist-b",
      milestoneId: null,
    });
  });

  it("randomizes honeypot pool selection using input.random()", async () => {
    const first = createTestTreeHarness({
      now: NOW,
      seed: claimSeed(),
      random: randomSequence([0.05, 0.1]),
    });
    const firstResult = await first.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(firstResult).toMatchObject({
      ok: true,
      contestReason: "First contest",
    });
    if (!firstResult.ok) return;
    expect(
      first.stores.juryAssignments.get(firstResult.assignmentId),
    ).toMatchObject({
      isHoneypot: true,
      honeypotMilestoneId: "milestone-hist-a",
    });

    const second = createTestTreeHarness({
      now: NOW,
      seed: claimSeed(),
      random: randomSequence([0.05, 0.9]),
    });
    const secondResult =
      await second.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(secondResult).toMatchObject({
      ok: true,
      contestReason: "Second contest",
    });
    if (!secondResult.ok) return;
    expect(
      second.stores.juryAssignments.get(secondResult.assignmentId),
    ).toMatchObject({
      isHoneypot: true,
      honeypotMilestoneId: "milestone-hist-b",
    });
  });
});

describe("Steward Jury hardening — vote eligibility, stake checks, and lease release", () => {
  function voteHarness(options: {
    stewardOverrides?: Record<string, unknown>;
    honeypot?: boolean;
  } = {}) {
    return createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            id: PLANTER.id,
            username: PLANTER.username,
            points: 10,
          }),
          stewardUser(options.stewardOverrides ?? {}),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            planterId: PLANTER.id,
            status: "LISTED",
            isAuthentic: options.honeypot ? true : false,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: options.honeypot ? "VERIFIED_AUTHENTIC" : "OPEN_JURY",
            verifiedAt: options.honeypot ? daysFromNow(-1) : null,
          }),
        ],
        media: [imageMedia("media-1", "tree-1", "milestone-1")],
        juryAssignments: [
          makeJuryAssignment({
            id: "jury-1",
            stewardId: STEWARD.id,
            milestoneId: options.honeypot ? null : "milestone-1",
            honeypotMilestoneId: options.honeypot ? "milestone-1" : null,
            isHoneypot: options.honeypot === true,
          }),
        ],
      },
    });
  }

  it("rejects demoted or suspended stewards on vote with 403 and no mutations", async () => {
    for (const stewardOverrides of [
      { trustTier: "SEEDLING", trustScore: 40 },
      { trustTier: "STEWARD", stewardSuspendedUntil: daysFromNow(1) },
    ]) {
      const harness = voteHarness({ stewardOverrides });
      const result = await harness.lifecycle.submitJuryVote(STEWARD, {
        assignmentId: "jury-1",
        isAuthentic: true,
      });
      expect(result).toMatchObject({
        ok: false,
        failure: "forbidden",
        status: 403,
      });
      const user = harness.stores.users.get(STEWARD.id);
      expect(user?.points).toBe(20);
      expect(user?.trustScore).toBe(stewardOverrides.trustScore ?? 95);
      expect(harness.stores.juryAssignments.get("jury-1")?.status).toBe(
        "ASSIGNED",
      );
      expect(harness.stores.milestoneVerifications.size).toBe(0);
      expect(harness.stores.milestones.get("milestone-1")?.status).not.toBe(
        "VERIFIED_AUTHENTIC",
      );
    }
  });

  it("checks stake balance before mutations on both honeypot and real vote paths", async () => {
    const honeypot = voteHarness({
      honeypot: true,
      stewardOverrides: { points: 0, trustScore: 90 },
    });
    const honeypotResult = await honeypot.lifecycle.submitJuryVote(STEWARD, {
      assignmentId: "jury-1",
      isAuthentic: true,
    });
    expect(honeypotResult).toMatchObject({
      ok: false,
      failure: "insufficient_points",
      status: 400,
    });
    expect(honeypot.stores.users.get(STEWARD.id)).toMatchObject({
      points: 0,
      trustScore: 90,
    });
    expect(honeypot.stores.juryAssignments.get("jury-1")).toMatchObject({
      status: "ASSIGNED",
      passedHoneypot: null,
    });
    expect(honeypot.stores.epochShares.size).toBe(0);

    const real = voteHarness({
      stewardOverrides: { points: 0, trustScore: 95 },
    });
    const realResult = await real.lifecycle.submitJuryVote(STEWARD, {
      assignmentId: "jury-1",
      isAuthentic: true,
    });
    expect(realResult).toMatchObject({
      ok: false,
      failure: "insufficient_points",
      status: 400,
    });
    expect(real.stores.users.get(STEWARD.id)?.points).toBe(0);
    expect(real.stores.juryAssignments.get("jury-1")?.status).toBe("ASSIGNED");
    expect(real.stores.milestoneVerifications.size).toBe(0);
  });

  it("releases an active ASSIGNED jury lease with 404/403/409 guards", async () => {
    const harness = voteHarness();
    const released = await harness.lifecycle.releaseJuryAssignment(STEWARD, {
      assignmentId: "jury-1",
    });
    expect(released).toEqual({ ok: true, assignmentId: "jury-1" });
    expect(harness.stores.juryAssignments.get("jury-1")).toMatchObject({
      status: "EXPIRED",
      expiresAt: NOW,
      updatedAt: NOW,
    });
    expect(
      await harness.lifecycle.submitJuryVote(STEWARD, {
        assignmentId: "jury-1",
        isAuthentic: true,
      }),
    ).toMatchObject({
      ok: false,
      failure: "assignment_not_active",
      status: 409,
    });

    const missing = voteHarness();
    expect(
      await missing.lifecycle.releaseJuryAssignment(STEWARD, {
        assignmentId: "missing",
      }),
    ).toEqual({
      ok: false,
      failure: "not_found",
      status: 404,
      message: "Jury assignment not found",
    });

    const wrongSteward = voteHarness();
    expect(
      await wrongSteward.lifecycle.releaseJuryAssignment(
        { id: "steward-2", username: "steward-2" },
        { assignmentId: "jury-1" },
      ),
    ).toEqual({
      ok: false,
      failure: "forbidden",
      status: 403,
      message: "This jury assignment belongs to another steward",
    });
    expect(wrongSteward.stores.juryAssignments.get("jury-1")?.status).toBe(
      "ASSIGNED",
    );

    const submitted = voteHarness();
    submitted.stores.juryAssignments.set("jury-1", {
      ...submitted.stores.juryAssignments.get("jury-1")!,
      status: "SUBMITTED",
    });
    expect(
      await submitted.lifecycle.releaseJuryAssignment(STEWARD, {
        assignmentId: "jury-1",
      }),
    ).toEqual({
      ok: false,
      failure: "assignment_not_active",
      status: 409,
      message: "This jury assignment is no longer active",
    });
  });
});

describe("Steward Jury hardening — collusion flags double honeypot rate and enforce out-of-cluster review", () => {
  function collusionClaimSeed(options: {
    stewardOverrides?: Record<string, unknown>;
    inClusterPlanterOverrides?: Record<string, unknown>;
  } = {}) {
    return {
      users: [
        makeUser({ id: PLANTER.id, username: "visible-planter", points: 10 }),
        makeUser({
          id: "hidden-planter",
          username: "hidden-planter",
          points: 10,
        }),
        makeUser({
          id: "open-planter",
          username: "open-planter",
          points: 10,
        }),
        makeUser({
          id: "in-cluster-planter",
          username: "in-cluster-planter",
          points: 10,
          ...(options.inClusterPlanterOverrides ?? {}),
        }),
        stewardUser(options.stewardOverrides ?? {}),
      ],
      trees: [
        makeTree({
          id: "tree-hist",
          planterId: "hidden-planter",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
        makeTree({
          id: "tree-open",
          planterId: "open-planter",
          status: "LISTED",
          isAuthentic: false,
        }),
        makeTree({
          id: "tree-in-cluster",
          planterId: "in-cluster-planter",
          status: "LISTED",
          isAuthentic: false,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-hist",
          treeId: "tree-hist",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-2),
        }),
        makeMilestone({
          id: "milestone-open",
          treeId: "tree-open",
          status: "OPEN_JURY",
          escalatedJuryAt: NOW,
        }),
        makeMilestone({
          id: "milestone-in-cluster",
          treeId: "tree-in-cluster",
          status: "OPEN_JURY",
          escalatedJuryAt: NOW,
          createdAt: new Date(NOW.getTime() - HOUR_MS),
        }),
      ],
      media: [
        imageMedia("media-hist", "tree-hist", "milestone-hist"),
        imageMedia("media-open", "tree-open", "milestone-open"),
        imageMedia(
          "media-in-cluster",
          "tree-in-cluster",
          "milestone-in-cluster",
        ),
      ],
    };
  }

  it("uses the doubled 0.20 honeypot rate only while the steward's collusion flag is active", async () => {
    const flagged = createTestTreeHarness({
      now: NOW,
      seed: collusionClaimSeed({
        stewardOverrides: {
          collusionFlaggedUntil: daysFromNow(5),
          collusionClusterKey: "steward-ring",
        },
      }),
      random: () => 0.15,
    });
    const flaggedResult =
      await flagged.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(flaggedResult.ok).toBe(true);
    if (!flaggedResult.ok) return;
    expect(
      flagged.stores.juryAssignments.get(flaggedResult.assignmentId),
    ).toMatchObject({
      isHoneypot: true,
      honeypotMilestoneId: "milestone-hist",
      milestoneId: null,
    });

    const unflagged = createTestTreeHarness({
      now: NOW,
      seed: collusionClaimSeed(),
      random: () => 0.15,
    });
    const unflaggedResult =
      await unflagged.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(unflaggedResult.ok).toBe(true);
    if (!unflaggedResult.ok) return;
    expect(
      unflagged.stores.juryAssignments.get(unflaggedResult.assignmentId),
    ).toMatchObject({
      isHoneypot: false,
      milestoneId: "milestone-in-cluster",
      honeypotMilestoneId: null,
    });

    const expired = createTestTreeHarness({
      now: NOW,
      seed: collusionClaimSeed({
        stewardOverrides: {
          collusionFlaggedUntil: daysFromNow(-1),
          collusionClusterKey: "steward-ring",
        },
      }),
      random: () => 0.15,
    });
    const expiredResult =
      await expired.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(expiredResult.ok).toBe(true);
    if (!expiredResult.ok) return;
    expect(
      expired.stores.juryAssignments.get(expiredResult.assignmentId),
    ).toMatchObject({
      isHoneypot: false,
      milestoneId: "milestone-in-cluster",
    });
  });

  it("skips candidates whose planter shares the steward's active collusionClusterKey", async () => {
    const sharedSeed = () =>
      collusionClaimSeed({
        stewardOverrides: {
          collusionFlaggedUntil: daysFromNow(5),
          collusionClusterKey: "shared-ring",
        },
        inClusterPlanterOverrides: {
          collusionFlaggedUntil: daysFromNow(3),
          collusionClusterKey: "shared-ring",
        },
      });

    const harness = createTestTreeHarness({
      now: NOW,
      seed: sharedSeed(),
      random: () => 0.99,
    });
    const result = await harness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      harness.stores.juryAssignments.get(result.assignmentId),
    ).toMatchObject({
      isHoneypot: false,
      milestoneId: "milestone-open",
    });

    // Only an in-cluster candidate remains -> skipped entirely.
    const onlyInClusterSeed = sharedSeed();
    onlyInClusterSeed.milestones = onlyInClusterSeed.milestones.filter(
      (milestone) => milestone.id === "milestone-in-cluster",
    );
    onlyInClusterSeed.trees = onlyInClusterSeed.trees.filter(
      (tree) => tree.id === "tree-in-cluster",
    );
    onlyInClusterSeed.media = onlyInClusterSeed.media.filter(
      (media) => media.milestoneId === "milestone-in-cluster",
    );
    const onlyInCluster = createTestTreeHarness({
      now: NOW,
      seed: onlyInClusterSeed,
      random: () => 0.99,
    });
    expect(
      await onlyInCluster.lifecycle.claimNextJuryAssignment(STEWARD),
    ).toEqual({
      ok: false,
      failure: "not_found",
      status: 404,
      message: "No jury assignments available",
    });

    // An expired planter flag no longer shares an *active* cluster key.
    const expiredPlanter = createTestTreeHarness({
      now: NOW,
      seed: collusionClaimSeed({
        stewardOverrides: {
          collusionFlaggedUntil: daysFromNow(5),
          collusionClusterKey: "shared-ring",
        },
        inClusterPlanterOverrides: {
          collusionFlaggedUntil: daysFromNow(-1),
          collusionClusterKey: "shared-ring",
        },
      }),
      random: () => 0.99,
    });
    const expiredPlanterResult =
      await expiredPlanter.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(expiredPlanterResult.ok).toBe(true);
    if (!expiredPlanterResult.ok) return;
    expect(
      expiredPlanter.stores.juryAssignments.get(
        expiredPlanterResult.assignmentId,
      ),
    ).toMatchObject({
      isHoneypot: false,
      milestoneId: "milestone-in-cluster",
    });
  });
});
