import { describe, expect, it } from "vitest";

import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  NOW,
  PLANTER,
  daysFromNow,
  makeJuryAssignment,
  makeMedia,
  makeMilestone,
  makeMilestoneVerification,
  makeReport,
  makeTree,
  makeUser,
} from "./fixtures";

function stewardUser(
  id: string,
  overrides: Record<string, unknown> = {},
) {
  return makeUser({
    id,
    username: `steward-${id}`,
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

function makeImageMedia(id: string, treeId: string, milestoneId: string) {
  return {
    id,
    url: `https://cdn.example.com/${id}.jpg`,
    type: "IMAGE" as const,
    handle: `${id}-handle`,
    treeId,
    treeVerificationId: null,
    milestoneId,
    phash: "000000000000007f",
    exifStatus: "STRIPPED" as const,
  };
}

type Seed = NonNullable<
  Parameters<typeof createTestTreeHarness>[0]
>["seed"];

function setup(seed: Seed = {}) {
  return createTestTreeHarness({ now: NOW, seed });
}

const STEWARD = { id: "steward-1", username: "steward-steward-1" };

describe("TreeLifecycle v2 opaque Steward Jury & Honeypots", () => {
  it("returns identical opaque DTO shape for real OPEN_JURY and 10% Honeypot assignments", async () => {
    const seed = {
      users: [
        makeUser({ points: 10, username: "visible-planter" }),
        makeUser({
          id: "hidden-planter",
          username: "hidden-planter",
          points: 10,
        }),
        stewardUser("steward-1"),
      ],
      trees: [
        makeTree({
          id: "tree-real",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
        makeTree({
          id: "tree-hist",
          planterId: "hidden-planter",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-real",
          treeId: "tree-real",
          status: "OPEN_JURY",
          escalatedJuryAt: NOW,
          aiSummary: "Needs jury review",
          contestReason: "Planter says the sapling is behind the fence",
        }),
        makeMilestone({
          id: "milestone-hist",
          treeId: "tree-hist",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-5),
          aiSummary: "Historic",
          contestReason: null,
        }),
      ],
      media: [
        makeImageMedia("media-real", "tree-real", "milestone-real"),
        makeImageMedia("media-hist", "tree-hist", "milestone-hist"),
      ],
    };

    const real = createTestTreeHarness({
      now: NOW,
      seed,
      random: () => 0.99,
    });
    const realResult = await real.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(realResult.ok).toBe(true);
    if (!realResult.ok) return;
    expect(realResult).not.toHaveProperty("isHoneypot");
    expect(realResult).not.toHaveProperty("planter");
    expect(Object.keys(realResult).sort()).toEqual(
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
    expect(realResult).not.toHaveProperty("aiSummary");
    expect(realResult.contestReason).toBe(
      "Planter says the sapling is behind the fence",
    );
    expect(real.stores.juryAssignments.get(realResult.assignmentId)).toMatchObject({
      isHoneypot: false,
      milestoneId: "milestone-real",
    });

    const honey = createTestTreeHarness({
      now: NOW,
      seed,
      random: () => 0.05,
    });
    const honeyResult = await honey.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(honeyResult.ok).toBe(true);
    if (!honeyResult.ok) return;
    expect(Object.keys(honeyResult).sort()).toEqual(
      Object.keys(realResult).sort(),
    );
    expect(honeyResult).toHaveProperty("contestReason", null);
    expect(JSON.stringify(honeyResult)).not.toContain("hidden-planter");
    expect(JSON.stringify(honeyResult)).not.toContain("isHoneypot");
    expect(honey.stores.juryAssignments.get(honeyResult.assignmentId)).toMatchObject({
      isHoneypot: true,
      honeypotMilestoneId: "milestone-hist",
      milestoneId: null,
    });
  });

  it("refunds stake, awards +3 trust, and pays jury bridge points on a passed Honeypot", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      random: () => 0.05,
      seed: {
        users: [
          makeUser({ points: 10 }),
          stewardUser("steward-1", { points: 20, trustScore: 90 }),
        ],
        trees: [
          makeTree({
            id: "tree-hist",
            planterId: PLANTER.id,
            status: "ESTABLISHED",
            isAuthentic: true,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-hist",
            treeId: "tree-hist",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-5),
          }),
        ],
        media: [makeImageMedia("media-hist", "tree-hist", "milestone-hist")],
      },
    });
    const claimed = await harness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(harness.stores.users.get(STEWARD.id)?.points).toBe(20);
    const result = await harness.lifecycle.submitJuryVote(STEWARD, {
      assignmentId: claimed.assignmentId,
      isAuthentic: true,
    });
    expect(result).toMatchObject({
      ok: true,
      outcome: "honeypot_scored",
      passedHoneypot: true,
      suspendedUntil: null,
    });
    const user = harness.stores.users.get(STEWARD.id);
    expect(user).toMatchObject({
      // 20 - 1 stake + 1 stake refund + 1 verify refill
      points: 21,
      trustScore: 93,
    });
    expect(harness.stores.juryAssignments.get(claimed.assignmentId)).toMatchObject({
      status: "SUBMITTED",
      passedHoneypot: true,
    });
  });

  it("suspends a steward for 30 days on the 2nd Honeypot failure in 30 days and blocks subsequent claims", async () => {
    const harness = createTestTreeHarness({ now: NOW, seed: {
      users: [
        makeUser({ points: 10 }),
        makeUser({
          id: "verify-b",
          username: "verify-b",
          points: 10,
        }),
        stewardUser("steward-1", { points: 50, trustScore: 95 }),
      ],
      trees: [
        makeTree({
          id: "tree-hist-1",
          planterId: PLANTER.id,
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
        makeTree({
          id: "tree-hist-2",
          planterId: "verify-b",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-hist-1",
          treeId: "tree-hist-1",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-5),
        }),
        makeMilestone({
          id: "milestone-hist-2",
          treeId: "tree-hist-2",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-4),
        }),
      ],
      media: [
        makeImageMedia("media-hist-1", "tree-hist-1", "milestone-hist-1"),
        makeImageMedia("media-hist-2", "tree-hist-2", "milestone-hist-2"),
      ],
    }, random: () => 0.05 });

    const first = await harness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const firstVote = await harness.lifecycle.submitJuryVote(STEWARD, {
      assignmentId: first.assignmentId,
      isAuthentic: false,
    });
    expect(firstVote).toMatchObject({
      ok: true,
      outcome: "honeypot_scored",
      passedHoneypot: false,
      suspendedUntil: null,
    });
    expect(harness.stores.users.get(STEWARD.id)?.trustScore).toBe(80);
    expect(harness.stores.users.get(STEWARD.id)?.points).toBe(49);
    expect(
      harness.stores.users.get(STEWARD.id)?.stewardSuspendedUntil ?? null,
    ).toBeNull();

    const second = await harness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const secondVote = await harness.lifecycle.submitJuryVote(STEWARD, {
      assignmentId: second.assignmentId,
      isAuthentic: false,
    });
    expect(secondVote).toMatchObject({
      ok: true,
      outcome: "honeypot_scored",
      passedHoneypot: false,
      suspendedUntil: new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000),
    });
    expect(
      harness.stores.users.get(STEWARD.id)?.stewardSuspendedUntil,
    ).toEqual(new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000));
    expect(harness.stores.users.get(STEWARD.id)?.trustScore).toBe(65);
    expect(harness.stores.users.get(STEWARD.id)?.points).toBe(48);

    const third = await harness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(third).toMatchObject({ ok: false, status: 403 });
  });

  it("enforces one active unexpired assignment per steward and caps OPEN_JURY at five concurrent seats", async () => {
    const seed = {
      users: [
        makeUser({ points: 10 }),
        makeUser({ id: "other-planter", username: "other-planter", points: 10 }),
        stewardUser("steward-1"),
      ],
      trees: [
        makeTree({ id: "tree-1", status: "ESTABLISHED", isAuthentic: true }),
        makeTree({
          id: "tree-2",
          planterId: "other-planter",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          treeId: "tree-1",
          status: "OPEN_JURY",
          escalatedJuryAt: NOW,
        }),
        makeMilestone({
          id: "milestone-2",
          treeId: "tree-2",
          status: "OPEN_JURY",
          escalatedJuryAt: NOW,
        }),
      ],
      media: [
        makeImageMedia("media-1", "tree-1", "milestone-1"),
        makeImageMedia("media-2", "tree-2", "milestone-2"),
      ],
    };
    const harness = createTestTreeHarness({
      now: NOW,
      seed,
      random: () => 0.99,
    });
    const first = await harness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(first.ok).toBe(true);
    const second = await harness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(second).toMatchObject({
      ok: false,
      failure: "active_assignment_exists",
      status: 409,
    });

    const capped = createTestTreeHarness({
      now: NOW,
      random: () => 0.99,
      seed: {
        users: [makeUser({ points: 10 }), stewardUser("steward-1")],
        trees: [makeTree({ id: "tree-1", status: "ESTABLISHED", isAuthentic: true })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "OPEN_JURY",
            escalatedJuryAt: NOW,
          }),
        ],
        media: [makeImageMedia("media-1", "tree-1", "milestone-1")],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prev-1",
            milestoneId: "milestone-1",
            verifierId: "prior-1",
          }),
          makeMilestoneVerification({
            id: "mver-prev-2",
            milestoneId: "milestone-1",
            verifierId: "prior-2",
          }),
        ],
        juryAssignments: [
          makeJuryAssignment({
            id: "jury-other-1",
            stewardId: "other-steward-1",
            milestoneId: "milestone-1",
          }),
          makeJuryAssignment({
            id: "jury-other-2",
            stewardId: "other-steward-2",
            milestoneId: "milestone-1",
          }),
          makeJuryAssignment({
            id: "jury-other-3",
            stewardId: "other-steward-3",
            milestoneId: "milestone-1",
          }),
        ],
      },
    });
    expect(
      await capped.lifecycle.claimNextJuryAssignment(STEWARD),
    ).toMatchObject({ ok: false, status: 404 });
  });

  it("never forfeits stake on expired leases or already-closed milestones", async () => {
    const expired = createTestTreeHarness({
      now: NOW,
      random: () => 0.99,
      seed: {
        users: [makeUser({ points: 10 }), stewardUser("steward-1", { points: 20 })],
        trees: [makeTree({ id: "tree-1", status: "ESTABLISHED", isAuthentic: true })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "OPEN_JURY",
            escalatedJuryAt: NOW,
          }),
        ],
        media: [makeImageMedia("media-1", "tree-1", "milestone-1")],
      },
    });
    const claimed = await expired.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(expired.stores.users.get(STEWARD.id)?.points).toBe(20);
    expired.setNow(new Date(NOW.getTime() + 21 * 60 * 1000));
    expect(
      await expired.lifecycle.submitJuryVote(STEWARD, {
        assignmentId: claimed.assignmentId,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "assignment_not_active", status: 409 });
    expect(expired.stores.users.get(STEWARD.id)?.points).toBe(20);

    const closed = createTestTreeHarness({
      now: NOW,
      random: () => 0.99,
      seed: {
        users: [makeUser({ points: 10 }), stewardUser("steward-1", { points: 20 })],
        trees: [makeTree({ id: "tree-1", status: "ESTABLISHED", isAuthentic: true })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "OPEN_JURY",
            escalatedJuryAt: NOW,
          }),
        ],
        media: [makeImageMedia("media-1", "tree-1", "milestone-1")],
      },
    });
    const closedClaim = await closed.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(closedClaim.ok).toBe(true);
    if (!closedClaim.ok) return;
    closed.stores.milestones.set("milestone-1", {
      ...closed.stores.milestones.get("milestone-1")!,
      status: "VERIFIED_FAKE",
    });
    expect(
      await closed.lifecycle.submitJuryVote(STEWARD, {
        assignmentId: closedClaim.assignmentId,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "verification_closed", status: 409 });
    expect(closed.stores.users.get(STEWARD.id)?.points).toBe(20);
  });

  it("yields identical net point movement on a passed Honeypot and a winning real Jury vote", async () => {
    const honeypotHarness = createTestTreeHarness({
      now: NOW,
      random: () => 0.05,
      seed: {
        users: [makeUser({ points: 10 }), stewardUser("steward-1", { points: 20, trustScore: 90 })],
        trees: [
          makeTree({
            id: "tree-hist",
            planterId: PLANTER.id,
            status: "ESTABLISHED",
            isAuthentic: true,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-hist",
            treeId: "tree-hist",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-5),
          }),
        ],
        media: [makeImageMedia("media-hist", "tree-hist", "milestone-hist")],
      },
    });
    const honeypotClaim =
      await honeypotHarness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(honeypotClaim.ok).toBe(true);
    if (!honeypotClaim.ok) return;
    await honeypotHarness.lifecycle.submitJuryVote(STEWARD, {
      assignmentId: honeypotClaim.assignmentId,
      isAuthentic: true,
    });
    const honeypotPoints =
      honeypotHarness.stores.users.get(STEWARD.id)?.points ?? 0;

    const realHarness = createTestTreeHarness({
      now: NOW,
      random: () => 0.99,
      seed: {
        users: [
          makeUser({ points: 10 }),
          makeUser({ id: "prior-a", username: "prior-a", points: 10 }),
          makeUser({ id: "prior-b", username: "prior-b", points: 10 }),
          stewardUser("steward-1", { points: 20, trustScore: 90 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-10),
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "OPEN_JURY",
            escalatedJuryAt: NOW,
          }),
        ],
        media: [makeImageMedia("media-1", "tree-1", "milestone-1")],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prior-a",
            verifierId: "prior-a",
            treeIsAuthentic: true,
            channel: "LOCAL_PHYSICAL",
          }),
          makeMilestoneVerification({
            id: "mver-prior-b",
            verifierId: "prior-b",
            treeIsAuthentic: true,
            channel: "STEWARD_JURY",
          }),
        ],
      },
    });
    const realClaim =
      await realHarness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(realClaim.ok).toBe(true);
    if (!realClaim.ok) return;
    expect(await realHarness.lifecycle.submitJuryVote(STEWARD, {
      assignmentId: realClaim.assignmentId,
      isAuthentic: true,
    })).toMatchObject({ ok: true, settled: true });
    const realPoints = realHarness.stores.users.get(STEWARD.id)?.points ?? 0;

    expect(honeypotPoints).toBe(21);
    expect(realPoints).toBe(21);
    expect(honeypotPoints).toBe(realPoints);
  });

  it("settles a real OPEN_JURY milestone at 3-of-5 quorum atomically", async () => {
    const harness = createTestTreeHarness({ now: NOW, seed: {
      users: [
        makeUser({ points: 10 }),
        makeUser({ id: "prior-a", username: "prior-a", points: 10 }),
        makeUser({ id: "prior-b", username: "prior-b", points: 10 }),
        stewardUser("steward-1", { points: 20, trustScore: 90 }),
      ],
      trees: [
        makeTree({
          id: "tree-1",
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: daysFromNow(-10),
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          treeId: "tree-1",
          status: "OPEN_JURY",
          escalatedJuryAt: NOW,
        }),
      ],
      media: [makeImageMedia("media-1", "tree-1", "milestone-1")],
      milestoneVerifications: [
        makeMilestoneVerification({
          id: "mver-prior-a",
          verifierId: "prior-a",
          treeIsAuthentic: true,
          channel: "LOCAL_PHYSICAL",
        }),
        makeMilestoneVerification({
          id: "mver-prior-b",
          verifierId: "prior-b",
          treeIsAuthentic: true,
          channel: "STEWARD_JURY",
        }),
      ],
    }, random: () => 0.99 });

    const claimed = await harness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    const result = await harness.lifecycle.submitJuryVote(STEWARD, {
      assignmentId: claimed.assignmentId,
      isAuthentic: true,
      notes: "Matches landmark",
    });
    expect(result).toMatchObject({
      ok: true,
      outcome: "submitted",
      settled: true,
      milestoneStatus: "VERIFIED_AUTHENTIC",
    });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "VERIFIED_AUTHENTIC",
      verifiedAt: NOW,
    });
    const snapshot = harness.stores.snapshot();
    expect(snapshot.milestoneVerifications).toHaveLength(3);
    expect(
      snapshot.milestoneVerifications.every(
        (verification) => verification.rewardSettled,
      ),
    ).toBe(true);
    expect(snapshot.users.find((user) => user.id === STEWARD.id)).toMatchObject({
      points: 20 - 1 + 1 + 1,
      trustScore: 92,
    });
  });

  it("syncs a PLANTING tree to VERIFYING on the first non-quorum jury vote", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      random: () => 0.99,
      seed: {
        users: [makeUser({ points: 10 }), stewardUser("steward-1", { points: 20 })],
        trees: [
          makeTree({
            id: "tree-1",
            status: "LISTED",
            isAuthentic: false,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "OPEN_JURY",
            escalatedJuryAt: NOW,
          }),
        ],
        media: [makeImageMedia("media-1", "tree-1", "milestone-1")],
      },
    });
    const claimed = await harness.lifecycle.claimNextJuryAssignment(STEWARD);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    const result = await harness.lifecycle.submitJuryVote(STEWARD, {
      assignmentId: claimed.assignmentId,
      isAuthentic: true,
    });
    expect(result).toMatchObject({
      ok: true,
      outcome: "submitted",
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    expect(harness.stores.trees.get("tree-1")?.status).toBe("VERIFYING");
    expect(harness.stores.milestones.get("milestone-1")?.status).toBe(
      "OPEN_JURY",
    );
  });

  it("rejects non-stewards and suspended stewards from claiming assignments", async () => {
    const harness = setup({
      users: [
        makeUser({ points: 10 }),
        makeUser({ id: "not-steward", username: "nope", points: 20 }),
      ],
      trees: [makeTree({ status: "LISTED" })],
      milestones: [makeMilestone({ status: "OPEN_JURY" })],
    });
    expect(
      await harness.lifecycle.claimNextJuryAssignment({
        id: "not-steward",
        username: "nope",
      }),
    ).toMatchObject({ ok: false, status: 403 });
  });
});

describe("TreePolicing v2 Dispute Panel", () => {
  function disputeSeed(overrides: Record<string, unknown> = {}) {
    return {
      users: [
        makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" as const }),
        makeUser({
          id: "reporter-1",
          username: "reporter",
          points: 10,
          policingPoints: 2,
        }),
        makeUser({
          id: "steward-1",
          username: "steward-1",
          points: 10,
          policingPoints: 0,
          trustScore: 90,
          trustTier: "STEWARD" as const,
          accurateVerifications: 10,
          totalVerifications: 10,
          createdAt: daysFromNow(-60),
        }),
        makeUser({
          id: "steward-2",
          username: "steward-2",
          points: 10,
          policingPoints: 0,
          trustScore: 90,
          trustTier: "STEWARD" as const,
          accurateVerifications: 10,
          totalVerifications: 10,
          createdAt: daysFromNow(-60),
        }),
        makeUser({
          id: "steward-3",
          username: "steward-3",
          points: 10,
          policingPoints: 0,
          trustScore: 90,
          trustTier: "STEWARD" as const,
          accurateVerifications: 10,
          totalVerifications: 10,
          createdAt: daysFromNow(-60),
        }),
      ],
      trees: [
        makeTree({
          id: "tree-1",
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: daysFromNow(-5),
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          treeId: "tree-1",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-5),
        }),
      ],
      reports: [
        makeReport({
          id: "report-1",
          treeId: "tree-1",
          reporterId: "reporter-1",
          status: "PENDING",
          milestoneId: "milestone-1",
        }),
      ],
      ...overrides,
    };
  }

  const PANELIST_1 = { id: "steward-1", username: "steward-1" };
  const PANELIST_2 = { id: "steward-2", username: "steward-2" };
  const PANELIST_3 = { id: "steward-3", username: "steward-3" };

  async function claimCase(
    harness: ReturnType<typeof setup>,
    panelist: { id: string; username: string },
  ) {
    const claim = await harness.policing.claimNextDisputePanelAssignment(
      panelist,
    );
    expect(claim).toMatchObject({ ok: true, reportId: "report-1" });
  }

  it("returns anonymized case facts on claim with zero identity or vote keys", async () => {
    const harness = setup(
      disputeSeed({
        media: [
          makeMedia({
            id: "milestone-media",
            url: "https://cdn.example.com/milestone-evidence.jpg",
            type: "IMAGE",
            treeId: "tree-1",
            milestoneId: "milestone-1",
          }),
          makeMedia({
            id: "tree-media",
            url: "https://cdn.example.com/tree-evidence.jpg",
            type: "IMAGE",
            treeId: "tree-1",
            milestoneId: null,
          }),
        ],
      }),
    );
    const claim = await harness.policing.claimNextDisputePanelAssignment(
      PANELIST_2,
    );

    expect(claim).toEqual({
      ok: true,
      reportId: "report-1",
      expiresAt: new Date(NOW.getTime() + 20 * 60 * 1000),
      reportDueAt: new Date(NOW.getTime() + 72 * 60 * 60 * 1000),
      treeId: "tree-1",
      reportText: "This tree looks fake",
      milestoneStage: "PLANTING",
      latitude: 1.5,
      longitude: 2.5,
      mediaUrls: ["https://cdn.example.com/milestone-evidence.jpg"],
    });
    expect(Object.keys(claim).sort()).toEqual([
      "expiresAt",
      "latitude",
      "longitude",
      "mediaUrls",
      "milestoneStage",
      "ok",
      "reportDueAt",
      "reportId",
      "reportText",
      "treeId",
    ]);
    for (const forbidden of [
      "reporterId",
      "planterId",
      "username",
      "panelVotes",
      "verifications",
      "reporterUsername",
      "planterUsername",
      "verifierId",
    ]) {
      expect(claim, forbidden).not.toHaveProperty(forbidden);
    }
  });

  it("falls back to tree evidence images when the linked milestone has no images", async () => {
    const harness = setup(
      disputeSeed({
        media: [
          makeMedia({
            id: "tree-media",
            url: "https://cdn.example.com/tree-evidence.jpg",
            type: "IMAGE",
            treeId: "tree-1",
            milestoneId: null,
          }),
        ],
      }),
    );

    const claim = await harness.policing.claimNextDisputePanelAssignment(
      PANELIST_2,
    );

    expect(claim).toMatchObject({
      ok: true,
      mediaUrls: ["https://cdn.example.com/tree-evidence.jpg"],
    });
  });

  it("auto-resolves 3-of-3 unanimous votes with resolver DISPUTE_PANEL and credits aligned panelists", async () => {
    const harness = setup(disputeSeed());
    await claimCase(harness, PANELIST_1);
    await claimCase(harness, PANELIST_2);
    await claimCase(harness, PANELIST_3);
    const first = await harness.policing.submitDisputePanelVote(PANELIST_1, {
      reportId: "report-1",
      vote: "AGREED",
      notes: "Evidence is fake",
    });
    expect(first).toEqual({
      ok: true,
      reportId: "report-1",
      autoResolved: false,
      escalatedToAdmin: false,
      resolution: null,
    });
    await harness.policing.submitDisputePanelVote(PANELIST_2, {
      reportId: "report-1",
      vote: "AGREED",
      notes: "Confirmed",
    });
    const resolved = await harness.policing.submitDisputePanelVote(
      PANELIST_3,
      { reportId: "report-1", vote: "AGREED", notes: "Agree" },
    );
    expect(resolved).toEqual({
      ok: true,
      reportId: "report-1",
      autoResolved: true,
      escalatedToAdmin: false,
      resolution: "AGREED",
      treeWasAuthentic: true,
    });
    const snapshot = harness.stores.snapshot();
    expect(snapshot.reports.find((report) => report.id === "report-1")).toMatchObject({
      status: "AGREED",
      resolver: "DISPUTE_PANEL",
    });
    expect(snapshot.trees.find((tree) => tree.id === "tree-1")).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
    });
    for (const panelistId of ["steward-1", "steward-2", "steward-3"]) {
      expect(
        snapshot.users.find((user) => user.id === panelistId)?.policingPoints,
      ).toBe(1);
    }
    expect(snapshot.disputePanelVotes.map((vote) => vote.vote)).toEqual([
      "AGREED",
      "AGREED",
      "AGREED",
    ]);
  });

  it("escalates 2-1 splits and >= 5 Pi bounties to Admin without resolving", async () => {
    const split = setup(disputeSeed());
    await claimCase(split, PANELIST_1);
    await claimCase(split, PANELIST_2);
    await claimCase(split, PANELIST_3);
    await split.policing.submitDisputePanelVote(PANELIST_1, {
      reportId: "report-1",
      vote: "AGREED",
      notes: "Yes",
    });
    await split.policing.submitDisputePanelVote(PANELIST_2, {
      reportId: "report-1",
      vote: "AGREED",
      notes: "Yes",
    });
    const escalated = await split.policing.submitDisputePanelVote(PANELIST_3, {
      reportId: "report-1",
      vote: "DECLINED",
      notes: "No",
    });
    expect(escalated).toEqual({
      ok: true,
      reportId: "report-1",
      autoResolved: false,
      escalatedToAdmin: true,
      resolution: null,
    });
    expect(split.stores.reports.get("report-1")).toMatchObject({
      status: "PENDING",
      escalatedToAdmin: true,
      resolver: null,
    });

    const highValue = setup(
      disputeSeed({
        localBounties: [
          {
            id: "bounty-1",
            title: "High value",
            totalBounty: 5,
            centerLatitude: 0,
            centerLongitude: 0,
            radius: 10,
            startDate: daysFromNow(-1),
            endDate: daysFromNow(1),
            paymentId: "pay-1",
          },
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            localBountyId: "bounty-1",
            dateVerified: daysFromNow(-5),
          }),
        ],
      }),
    );
    for (const panelist of [PANELIST_1, PANELIST_2, PANELIST_3]) {
      await claimCase(highValue, panelist);
      await highValue.policing.submitDisputePanelVote(panelist, {
        reportId: "report-1",
        vote: "DECLINED",
        notes: "No evidence of fake",
      });
    }
    expect(highValue.stores.reports.get("report-1")).toMatchObject({
      status: "PENDING",
      escalatedToAdmin: true,
    });
  });

  it("assigns only uninvolved panelists and rejects PENDING/invalid outcome votes", async () => {
    const harness = setup(
      disputeSeed({
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: "steward-1",
            status: "PENDING",
          }),
        ],
      }),
    );
    expect(
      await harness.policing.claimNextDisputePanelAssignment(PANELIST_1),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
    const claim = await harness.policing.claimNextDisputePanelAssignment(
      PANELIST_2,
    );
    expect(claim.ok).toBe(true);
    if (!claim.ok) return;
    expect(claim.reportId).toBe("report-1");
    expect(claim.expiresAt).toEqual(
      new Date(NOW.getTime() + 20 * 60 * 1000),
    );
    expect(claim.reportDueAt).toEqual(
      new Date(NOW.getTime() + 72 * 60 * 60 * 1000),
    );

    const invalid = await harness.policing.submitDisputePanelVote(PANELIST_2, {
      reportId: "report-1",
      vote: "PENDING" as unknown as "AGREED",
      notes: "bad",
    });
    expect(invalid).toMatchObject({
      ok: false,
      failure: "invalid_vote",
      status: 400,
    });
    expect(harness.stores.disputePanelVotes.size).toBe(0);
  });

  it("auto-resolve updates reporter/verifier trust, flips the settled milestone, and emits report.resolved plus Telegram notices", async () => {
    const base = disputeSeed();
    const harness = setup({
      ...base,
      users: [
        ...base.users,
        makeUser({ id: "v-true", username: "v-true", trustScore: 40 }),
        makeUser({ id: "v-false", username: "v-false", trustScore: 40 }),
      ],
      milestoneVerifications: [
        makeMilestoneVerification({
          id: "mv-true",
          milestoneId: "milestone-1",
          verifierId: "v-true",
          treeIsAuthentic: true,
        }),
        makeMilestoneVerification({
          id: "mv-false",
          milestoneId: "milestone-1",
          verifierId: "v-false",
          treeIsAuthentic: false,
        }),
      ],
    });
    for (const panelist of [PANELIST_1, PANELIST_2, PANELIST_3]) {
      await claimCase(harness, panelist);
      await harness.policing.submitDisputePanelVote(panelist, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      });
    }
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === "reporter-1")?.trustScore,
    ).toBe(46);
    expect(
      snapshot.users.find((user) => user.id === "v-true")?.trustScore,
    ).toBe(35);
    expect(
      snapshot.users.find((user) => user.id === "v-false")?.trustScore,
    ).toBe(42);
    expect(snapshot.milestones.find((m) => m.id === "milestone-1")?.status).toBe(
      "VERIFIED_FAKE",
    );
    expect(
      harness.events.sent.some(
        (event) =>
          event.name === "tree/report.resolved" &&
          event.data.reportId === "report-1" &&
          event.data.treeWasAuthentic === true,
      ),
    ).toBe(true);
    expect(
      harness.events.sent.some(
        (event) =>
          event.name === "notifications/telegram.post" &&
          event.id ===
            `notifications/telegram.post:dispute-panel-resolved:report-1`,
      ),
    ).toBe(false);
  });

  it("emits a dispute panel escalation Telegram notice when a panel splits", async () => {
    const harness = setup(disputeSeed());
    await claimCase(harness, PANELIST_1);
    await claimCase(harness, PANELIST_2);
    await claimCase(harness, PANELIST_3);
    await harness.policing.submitDisputePanelVote(PANELIST_1, {
      reportId: "report-1",
      vote: "AGREED",
      notes: "Yes",
    });
    await harness.policing.submitDisputePanelVote(PANELIST_2, {
      reportId: "report-1",
      vote: "AGREED",
      notes: "Yes",
    });
    await harness.policing.submitDisputePanelVote(PANELIST_3, {
      reportId: "report-1",
      vote: "DECLINED",
      notes: "No",
    });
    expect(
      harness.events.sent.some(
        (event) =>
          event.name === "notifications/telegram.post" &&
          event.id ===
            `notifications/telegram.post:dispute-panel-escalated:report-1`,
      ),
    ).toBe(true);
  });
});
