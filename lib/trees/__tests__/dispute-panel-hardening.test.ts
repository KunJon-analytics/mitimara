import { describe, expect, it } from "vitest";

import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";

import {
  ADMIN,
  NOW,
  PLANTER,
  daysFromNow,
  makeBounty,
  makeDisputePanelAssignment,
  makeDisputePanelVote,
  makeJuryAssignment,
  makeMilestone,
  makeMilestoneVerification,
  makeReport,
  makeTree,
  makeUser,
} from "./fixtures";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const PANELIST_1 = { id: "steward-1", username: "steward-1" };
const PANELIST_2 = { id: "steward-2", username: "steward-2" };
const PANELIST_3 = { id: "steward-3", username: "steward-3" };
const PANELIST_4 = { id: "steward-4", username: "steward-4" };

function stewardUser(
  id: string,
  overrides: Record<string, unknown> = {},
) {
  return makeUser({
    id,
    username: id,
    points: 10,
    policingPoints: 0,
    trustScore: 90,
    trustTier: "STEWARD",
    accurateVerifications: 10,
    totalVerifications: 10,
    createdAt: daysFromNow(-60),
    ...overrides,
  });
}

function disputeSeed(overrides: Record<string, unknown> = {}) {
  return {
    users: [
      makeUser({
        id: PLANTER.id,
        username: PLANTER.username,
        points: 10,
        trustScore: 40,
        trustTier: "SEEDLING",
      }),
      makeUser({
        id: "reporter-1",
        username: "reporter",
        points: 10,
        policingPoints: 2,
      }),
      stewardUser(PANELIST_1.id),
      stewardUser(PANELIST_2.id),
      stewardUser(PANELIST_3.id),
      stewardUser(PANELIST_4.id),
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

function setup(seed: Record<string, unknown> = {}) {
  return createTestTreeHarness({
    now: NOW,
    seed: disputeSeed(seed) as never,
  });
}

async function claim(
  harness: ReturnType<typeof setup>,
  panelist: { id: string; username: string },
) {
  const result = await harness.policing.claimNextDisputePanelAssignment(
    panelist,
  );
  expect(result).toMatchObject({ ok: true, reportId: "report-1" });
  return result;
}

function assignmentsFor(
  harness: ReturnType<typeof setup>,
  reportId: string,
) {
  return [...harness.stores.disputePanelAssignments.values()].filter(
    (assignment) => assignment.reportId === reportId,
  );
}

describe("Dispute Panel hardening — persisted leases, blinding, and collusion", () => {
  it("persists a bounded dispute panel lease and returns a blind DTO with reportDueAt", async () => {
    const harness = setup();

    const claimResult = await harness.policing.claimNextDisputePanelAssignment(
      PANELIST_2,
    );

    expect(claimResult).toEqual({
      ok: true,
      reportId: "report-1",
      expiresAt: new Date(NOW.getTime() + 20 * MINUTE_MS),
      reportDueAt: new Date(NOW.getTime() + 72 * HOUR_MS),
      treeId: "tree-1",
      reportText: "This tree looks fake",
      milestoneStage: "PLANTING",
      latitude: 1.5,
      longitude: 2.5,
      mediaUrls: [],
    });
    expect(Object.keys(claimResult).sort()).toEqual([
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
    expect(claimResult).not.toHaveProperty("treeIsAuthentic");

    const [assignment] = assignmentsFor(harness, "report-1");
    expect(assignment).toMatchObject({
      reportId: "report-1",
      panelistId: PANELIST_2.id,
      status: "ASSIGNED",
      assignedAt: NOW,
      expiresAt: new Date(NOW.getTime() + 20 * MINUTE_MS),
      submittedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it("caps the lease expiry at the 72h report deadline and skips timed-out reports", async () => {
    const nearDeadline = setup({
      reports: [
        makeReport({
          id: "report-1",
          treeId: "tree-1",
          reporterId: "reporter-1",
          status: "PENDING",
          milestoneId: "milestone-1",
          createdAt: new Date(NOW.getTime() - 71 * HOUR_MS - 55 * MINUTE_MS),
          updatedAt: new Date(NOW.getTime() - 71 * HOUR_MS - 55 * MINUTE_MS),
        }),
      ],
    });
    const claimResult =
      await nearDeadline.policing.claimNextDisputePanelAssignment(PANELIST_2);
    expect(claimResult).toMatchObject({
      ok: true,
      expiresAt: new Date(NOW.getTime() + 5 * MINUTE_MS),
      reportDueAt: new Date(NOW.getTime() + 5 * MINUTE_MS),
    });

    const timedOut = setup({
      reports: [
        makeReport({
          id: "report-1",
          treeId: "tree-1",
          reporterId: "reporter-1",
          status: "PENDING",
          milestoneId: "milestone-1",
          createdAt: new Date(NOW.getTime() - 73 * HOUR_MS),
          updatedAt: new Date(NOW.getTime() - 73 * HOUR_MS),
        }),
      ],
    });
    expect(
      await timedOut.policing.claimNextDisputePanelAssignment(PANELIST_2),
    ).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
    expect(timedOut.stores.disputePanelAssignments.size).toBe(0);
  });

  it("allows one active lease per panelist and enforces the 3-seat cap", async () => {
    const harness = setup();
    await claim(harness, PANELIST_1);

    expect(
      await harness.policing.claimNextDisputePanelAssignment(PANELIST_1),
    ).toMatchObject({
      ok: false,
      failure: "active_assignment_exists",
      status: 409,
    });
    expect(assignmentsFor(harness, "report-1")).toHaveLength(1);

    await claim(harness, PANELIST_2);
    await claim(harness, PANELIST_3);
    expect(
      await harness.policing.claimNextDisputePanelAssignment(PANELIST_4),
    ).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
    expect(assignmentsFor(harness, "report-1")).toHaveLength(3);

    const votedOut = setup({
      disputePanelVotes: [
        makeDisputePanelVote({
          id: "vote-1",
          reportId: "report-1",
          panelistId: PANELIST_1.id,
          vote: "AGREED",
        }),
        makeDisputePanelVote({
          id: "vote-2",
          reportId: "report-1",
          panelistId: PANELIST_2.id,
          vote: "AGREED",
        }),
        makeDisputePanelVote({
          id: "vote-3",
          reportId: "report-1",
          panelistId: PANELIST_3.id,
          vote: "AGREED",
        }),
      ],
    });
    expect(
      await votedOut.policing.claimNextDisputePanelAssignment(PANELIST_4),
    ).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("does not re-assign a report to a panelist who previously held a lease", async () => {
    const harness = setup();
    await claim(harness, PANELIST_1);

    const released = await harness.policing.releaseDisputePanelAssignment(
      PANELIST_1,
      { reportId: "report-1" },
    );
    expect(released).toEqual({ ok: true, reportId: "report-1" });
    expect(assignmentsFor(harness, "report-1")[0]).toMatchObject({
      status: "EXPIRED",
      updatedAt: NOW,
    });

    expect(
      await harness.policing.claimNextDisputePanelAssignment(PANELIST_1),
    ).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("releases an active lease cleanly, is idempotent when already expired, and rejects submitted/missing releases", async () => {
    const harness = setup();
    await claim(harness, PANELIST_1);

    expect(
      await harness.policing.releaseDisputePanelAssignment(PANELIST_1, {
        reportId: "report-1",
      }),
    ).toEqual({ ok: true, reportId: "report-1" });
    expect(assignmentsFor(harness, "report-1")[0]?.status).toBe("EXPIRED");

    expect(
      await harness.policing.releaseDisputePanelAssignment(PANELIST_1, {
        reportId: "report-1",
      }),
    ).toEqual({ ok: true, reportId: "report-1" });

    expect(
      await harness.policing.releaseDisputePanelAssignment(PANELIST_2, {
        reportId: "report-1",
      }),
    ).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });

    const submitted = setup();
    await claim(submitted, PANELIST_1);
    await submitted.policing.submitDisputePanelVote(PANELIST_1, {
      reportId: "report-1",
      vote: "AGREED",
      notes: "Evidence is fake",
    });
    expect(
      await submitted.policing.releaseDisputePanelAssignment(PANELIST_1, {
        reportId: "report-1",
      }),
    ).toMatchObject({
      ok: false,
      failure: "assignment_not_active",
      status: 409,
    });
  });

  it("rejects votes with missing, expired, or released leases", async () => {
    const missing = setup();
    expect(
      await missing.policing.submitDisputePanelVote(PANELIST_1, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      }),
    ).toMatchObject({
      ok: false,
      failure: "assignment_not_active",
      status: 409,
    });
    expect(missing.stores.disputePanelVotes.size).toBe(0);

    const expired = setup();
    await claim(expired, PANELIST_1);
    expired.setNow(new Date(NOW.getTime() + 21 * MINUTE_MS));
    expect(
      await expired.policing.submitDisputePanelVote(PANELIST_1, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      }),
    ).toMatchObject({
      ok: false,
      failure: "assignment_not_active",
      status: 409,
    });
    expect(expired.stores.disputePanelVotes.size).toBe(0);

    const released = setup();
    await claim(released, PANELIST_1);
    await released.policing.releaseDisputePanelAssignment(PANELIST_1, {
      reportId: "report-1",
    });
    expect(
      await released.policing.submitDisputePanelVote(PANELIST_1, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      }),
    ).toMatchObject({
      ok: false,
      failure: "assignment_not_active",
      status: 409,
    });
  });

  it("rejects votes on timed-out reports with 409 report_escalated", async () => {
    const harness = setup();
    await claim(harness, PANELIST_1);
    harness.setNow(new Date(NOW.getTime() + 72 * HOUR_MS));

    expect(
      await harness.policing.submitDisputePanelVote(PANELIST_1, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      }),
    ).toMatchObject({
      ok: false,
      failure: "report_escalated",
      status: 409,
    });
    expect(harness.stores.disputePanelVotes.size).toBe(0);
  });

  it("rejects demoted or suspended panelists with 403 even with an active lease", async () => {
    const demoted = setup();
    await claim(demoted, PANELIST_1);
    const demotedUser = demoted.stores.users.get(PANELIST_1.id)!;
    demoted.stores.users.set(PANELIST_1.id, {
      ...demotedUser,
      trustTier: "SEEDLING",
    });
    expect(
      await demoted.policing.submitDisputePanelVote(PANELIST_1, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      }),
    ).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });

    const suspended = setup();
    await claim(suspended, PANELIST_1);
    const suspendedUser = suspended.stores.users.get(PANELIST_1.id)!;
    suspended.stores.users.set(PANELIST_1.id, {
      ...suspendedUser,
      stewardSuspendedUntil: daysFromNow(1),
    });
    expect(
      await suspended.policing.submitDisputePanelVote(PANELIST_1, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      }),
    ).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
    expect(suspended.stores.disputePanelVotes.size).toBe(0);
  });

  it("blocks bounty creators, planter referrals, reporter referrals, and 30d pairwise collusion", async () => {
    const bountySeed = {
      localBounties: [
        makeBounty({
          id: "bounty-1",
          creatorId: PANELIST_2.id,
        }),
      ],
      trees: [
        makeTree({
          id: "tree-1",
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: daysFromNow(-5),
          localBountyId: "bounty-1",
        }),
      ],
    };
    const bountyClaim = setup(bountySeed);
    expect(
      await bountyClaim.policing.claimNextDisputePanelAssignment(PANELIST_2),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
    const bountyCreator = setup({
      ...bountySeed,
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-assignment-1",
          reportId: "report-1",
          panelistId: PANELIST_2.id,
        }),
      ],
    });
    expect(
      await bountyCreator.policing.submitDisputePanelVote(PANELIST_2, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });

    const planterReferralSeed = {
      users: [
        makeUser({
          id: PLANTER.id,
          username: PLANTER.username,
          points: 10,
          referrer: PANELIST_2.username,
        }),
        makeUser({
          id: "reporter-1",
          username: "reporter",
          points: 10,
          policingPoints: 2,
        }),
        stewardUser(PANELIST_1.id),
        stewardUser(PANELIST_2.id),
        stewardUser(PANELIST_3.id, { referrer: PLANTER.username }),
      ],
    };
    const planterReferralClaim = setup(planterReferralSeed);
    for (const panelist of [PANELIST_2, PANELIST_3]) {
      expect(
        await planterReferralClaim.policing.claimNextDisputePanelAssignment(
          panelist,
        ),
      ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
    }
    const planterReferral = setup({
      ...planterReferralSeed,
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-assignment-1",
          reportId: "report-1",
          panelistId: PANELIST_2.id,
        }),
        makeDisputePanelAssignment({
          id: "panel-assignment-2",
          reportId: "report-1",
          panelistId: PANELIST_3.id,
        }),
      ],
    });
    for (const panelist of [PANELIST_2, PANELIST_3]) {
      expect(
        await planterReferral.policing.submitDisputePanelVote(panelist, {
          reportId: "report-1",
          vote: "AGREED",
          notes: "Evidence is fake",
        }),
      ).toMatchObject({
        ok: false,
        failure: "referral_collusion_blocked",
        status: 403,
      });
    }

    const reporterReferralSeed = {
      users: [
        makeUser({
          id: PLANTER.id,
          username: PLANTER.username,
          points: 10,
        }),
        makeUser({
          id: "reporter-1",
          username: "reporter",
          points: 10,
          policingPoints: 2,
          referrer: PANELIST_2.username,
        }),
        stewardUser(PANELIST_1.id),
        stewardUser(PANELIST_2.id),
      ],
    };
    const reporterReferralClaim = setup(reporterReferralSeed);
    expect(
      await reporterReferralClaim.policing.claimNextDisputePanelAssignment(
        PANELIST_2,
      ),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
    const reporterReferral = setup({
      ...reporterReferralSeed,
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-assignment-1",
          reportId: "report-1",
          panelistId: PANELIST_2.id,
        }),
      ],
    });
    expect(
      await reporterReferral.policing.submitDisputePanelVote(PANELIST_2, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      }),
    ).toMatchObject({
      ok: false,
      failure: "referral_collusion_blocked",
      status: 403,
    });

    const pairwiseStructure = {
      trees: [
        makeTree({
          id: "tree-1",
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: daysFromNow(-5),
        }),
        makeTree({
          id: "tree-2",
          planterId: PLANTER.id,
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
        makeMilestone({
          id: "milestone-2",
          treeId: "tree-2",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-5),
        }),
      ],
    };
    const pairwiseSeed = {
      ...pairwiseStructure,
      milestoneVerifications: [
        makeMilestoneVerification({
          id: "mver-pair-1",
          milestoneId: "milestone-2",
          verifierId: PANELIST_2.id,
          createdAt: daysFromNow(-1),
        }),
        makeMilestoneVerification({
          id: "mver-pair-2",
          milestoneId: "milestone-2",
          verifierId: PANELIST_2.id,
          createdAt: daysFromNow(-2),
        }),
        makeMilestoneVerification({
          id: "mver-pair-3",
          milestoneId: "milestone-2",
          verifierId: PANELIST_2.id,
          createdAt: daysFromNow(-3),
        }),
      ],
    };
    const pairwiseClaim = setup(pairwiseSeed);
    expect(
      await pairwiseClaim.policing.claimNextDisputePanelAssignment(PANELIST_2),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
    const pairwise = setup({
      ...pairwiseSeed,
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-assignment-1",
          reportId: "report-1",
          panelistId: PANELIST_2.id,
        }),
      ],
    });
    expect(
      await pairwise.policing.submitDisputePanelVote(PANELIST_2, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Evidence is fake",
      }),
    ).toMatchObject({
      ok: false,
      failure: "collusion_pair_limit",
      status: 409,
    });

    const oldPairwise = setup({
      ...pairwiseStructure,
      milestoneVerifications: [
        makeMilestoneVerification({
          id: "mver-old-1",
          milestoneId: "milestone-2",
          verifierId: PANELIST_2.id,
          createdAt: new Date(NOW.getTime() - 40 * DAY_MS),
        }),
        makeMilestoneVerification({
          id: "mver-old-2",
          milestoneId: "milestone-2",
          verifierId: PANELIST_2.id,
          createdAt: new Date(NOW.getTime() - 41 * DAY_MS),
        }),
        makeMilestoneVerification({
          id: "mver-old-3",
          milestoneId: "milestone-2",
          verifierId: PANELIST_2.id,
          createdAt: new Date(NOW.getTime() - 42 * DAY_MS),
        }),
      ],
    });
    await claim(oldPairwise, PANELIST_2);
  });

  it("marks the submitter's lease SUBMITTED and expires remaining leases on auto-resolve", async () => {
    const harness = setup({
      disputePanelVotes: [
        makeDisputePanelVote({
          id: "vote-1",
          reportId: "report-1",
          panelistId: PANELIST_1.id,
          vote: "AGREED",
        }),
        makeDisputePanelVote({
          id: "vote-2",
          reportId: "report-1",
          panelistId: PANELIST_2.id,
          vote: "AGREED",
        }),
      ],
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-assignment-1",
          reportId: "report-1",
          panelistId: PANELIST_3.id,
        }),
        makeDisputePanelAssignment({
          id: "panel-assignment-2",
          reportId: "report-1",
          panelistId: PANELIST_4.id,
        }),
      ],
    });

    const result = await harness.policing.submitDisputePanelVote(PANELIST_3, {
      reportId: "report-1",
      vote: "AGREED",
      notes: "Evidence is fake",
    });
    expect(result).toEqual({
      ok: true,
      reportId: "report-1",
      autoResolved: true,
      escalatedToAdmin: false,
      resolution: "AGREED",
      treeWasAuthentic: true,
    });
    const assignments = assignmentsFor(harness, "report-1");
    expect(assignments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          panelistId: PANELIST_3.id,
          status: "SUBMITTED",
          submittedAt: NOW,
        }),
        expect.objectContaining({
          panelistId: PANELIST_4.id,
          status: "EXPIRED",
          updatedAt: NOW,
        }),
      ]),
    );
  });

  it("emits treeWasAuthentic true when auto-resolve overturns an authentic SURVIVAL_90D", async () => {
    const harness = setup({
      milestones: [
        makeMilestone({
          id: "milestone-planting",
          treeId: "tree-1",
          stage: "PLANTING",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-100),
        }),
        makeMilestone({
          id: "milestone-90",
          treeId: "tree-1",
          stage: "SURVIVAL_90D",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-10),
        }),
      ],
      reports: [
        makeReport({
          id: "report-1",
          treeId: "tree-1",
          reporterId: "reporter-1",
          status: "PENDING",
          milestoneId: "milestone-90",
        }),
      ],
    });

    for (const panelist of [PANELIST_1, PANELIST_2, PANELIST_3]) {
      await claim(harness, panelist);
      await harness.policing.submitDisputePanelVote(panelist, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Survival evidence is fake",
      });
    }

    expect(harness.events.sent).toContainEqual(
      expect.objectContaining({
        name: "tree/report.resolved",
        data: expect.objectContaining({
          reportId: "report-1",
          resolution: "AGREED",
          treeWasAuthentic: true,
        }),
      }),
    );
  });

  it("emits treeWasAuthentic false when auto-resolve restores a VERIFIED_FAKE SURVIVAL_90D on an authentic tree", async () => {
    const harness = setup({
      milestones: [
        makeMilestone({
          id: "milestone-planting",
          treeId: "tree-1",
          stage: "PLANTING",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-100),
        }),
        makeMilestone({
          id: "milestone-90",
          treeId: "tree-1",
          stage: "SURVIVAL_90D",
          status: "VERIFIED_FAKE",
          verifiedAt: daysFromNow(-10),
        }),
      ],
      reports: [
        makeReport({
          id: "report-1",
          treeId: "tree-1",
          reporterId: "reporter-1",
          status: "PENDING",
          milestoneId: "milestone-90",
        }),
      ],
    });

    for (const panelist of [PANELIST_1, PANELIST_2, PANELIST_3]) {
      await claim(harness, panelist);
      await harness.policing.submitDisputePanelVote(panelist, {
        reportId: "report-1",
        vote: "AGREED",
        notes: "Survival evidence was misclassified",
      });
    }

    expect(
      harness.stores.milestones.get("milestone-90")?.status,
    ).toBe("VERIFIED_AUTHENTIC");
    expect(harness.events.sent).toContainEqual(
      expect.objectContaining({
        name: "tree/report.resolved",
        data: expect.objectContaining({
          reportId: "report-1",
          resolution: "AGREED",
          treeWasAuthentic: false,
        }),
      }),
    );
  });

  it("marks the submitter's lease SUBMITTED and expires remaining leases on escalation", async () => {
    const harness = setup({
      disputePanelVotes: [
        makeDisputePanelVote({
          id: "vote-1",
          reportId: "report-1",
          panelistId: PANELIST_1.id,
          vote: "AGREED",
        }),
        makeDisputePanelVote({
          id: "vote-2",
          reportId: "report-1",
          panelistId: PANELIST_2.id,
          vote: "AGREED",
        }),
      ],
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-assignment-1",
          reportId: "report-1",
          panelistId: PANELIST_3.id,
        }),
        makeDisputePanelAssignment({
          id: "panel-assignment-2",
          reportId: "report-1",
          panelistId: PANELIST_4.id,
        }),
      ],
    });

    const result = await harness.policing.submitDisputePanelVote(PANELIST_3, {
      reportId: "report-1",
      vote: "DECLINED",
      notes: "Tree is real",
    });
    expect(result).toEqual({
      ok: true,
      reportId: "report-1",
      autoResolved: false,
      escalatedToAdmin: true,
      resolution: null,
    });
    expect(harness.stores.reports.get("report-1")?.escalatedToAdmin).toBe(
      true,
    );
    const assignments = assignmentsFor(harness, "report-1");
    expect(assignments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          panelistId: PANELIST_3.id,
          status: "SUBMITTED",
          submittedAt: NOW,
        }),
        expect.objectContaining({
          panelistId: PANELIST_4.id,
          status: "EXPIRED",
        }),
      ]),
    );
  });

  it("expires remaining leases on admin resolveReport and grants +1 policing point to aligned panelists when no epoch is open", async () => {
    const harness = setup({
      disputePanelVotes: [
        makeDisputePanelVote({
          id: "vote-1",
          reportId: "report-1",
          panelistId: PANELIST_1.id,
          vote: "AGREED",
        }),
        makeDisputePanelVote({
          id: "vote-2",
          reportId: "report-1",
          panelistId: PANELIST_2.id,
          vote: "DECLINED",
        }),
      ],
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-assignment-1",
          reportId: "report-1",
          panelistId: PANELIST_3.id,
        }),
      ],
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Confirmed fake by admin",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === PANELIST_1.id)
        ?.policingPoints,
    ).toBe(1);
    expect(
      snapshot.users.find((user) => user.id === PANELIST_2.id)
        ?.policingPoints,
    ).toBe(0);
    expect(
      snapshot.users.find((user) => user.id === PANELIST_3.id)
        ?.policingPoints,
    ).toBe(0);
    expect(
      snapshot.disputePanelAssignments.find(
        (assignment) => assignment.id === "panel-assignment-1",
      )?.status,
    ).toBe("EXPIRED");
  });

  it("expireStaleJuryAssignments also expires stale dispute panel leases", async () => {
    const harness = setup({
      juryAssignments: [
        makeJuryAssignment({
          id: "jury-stale",
          stewardId: "steward-1",
          expiresAt: new Date(NOW.getTime() - MINUTE_MS),
        }),
      ],
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-stale",
          reportId: "report-1",
          panelistId: PANELIST_1.id,
          expiresAt: new Date(NOW.getTime() - MINUTE_MS),
        }),
        makeDisputePanelAssignment({
          id: "panel-active",
          reportId: "report-1",
          panelistId: PANELIST_2.id,
          expiresAt: new Date(NOW.getTime() + 10 * MINUTE_MS),
        }),
      ],
    });

    const result = await harness.workers.expireStaleJuryAssignments(
      createSimulatedTreeStepPort(),
    );
    expect(result).toEqual({ expiredCount: 2 });
    expect(harness.stores.disputePanelAssignments.get("panel-stale")?.status).toBe(
      "EXPIRED",
    );
    expect(
      harness.stores.disputePanelAssignments.get("panel-active")?.status,
    ).toBe("ASSIGNED");
  });

  it("escalateTimedOutDisputes expires active leases on timed-out reports", async () => {
    const harness = setup({
      reports: [
        makeReport({
          id: "report-old",
          treeId: "tree-1",
          reporterId: "reporter-1",
          status: "PENDING",
          milestoneId: "milestone-1",
          escalatedToAdmin: false,
          createdAt: new Date(NOW.getTime() - 73 * HOUR_MS),
          updatedAt: new Date(NOW.getTime() - 73 * HOUR_MS),
        }),
        makeReport({
          id: "report-recent",
          treeId: "tree-1",
          reporterId: "reporter-1",
          status: "PENDING",
          milestoneId: "milestone-1",
          escalatedToAdmin: false,
          createdAt: new Date(NOW.getTime() - HOUR_MS),
          updatedAt: new Date(NOW.getTime() - HOUR_MS),
        }),
      ],
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-old",
          reportId: "report-old",
          panelistId: PANELIST_1.id,
          expiresAt: new Date(NOW.getTime() + 10 * MINUTE_MS),
        }),
        makeDisputePanelAssignment({
          id: "panel-recent",
          reportId: "report-recent",
          panelistId: PANELIST_2.id,
          expiresAt: new Date(NOW.getTime() + 10 * MINUTE_MS),
        }),
      ],
    });

    const result = await harness.workers.escalateTimedOutDisputes(
      createSimulatedTreeStepPort(),
    );
    expect(result).toEqual({ escalatedCount: 1 });
    expect(harness.stores.reports.get("report-old")?.escalatedToAdmin).toBe(
      true,
    );
    expect(harness.stores.disputePanelAssignments.get("panel-old")?.status).toBe(
      "EXPIRED",
    );
    expect(harness.stores.reports.get("report-recent")?.escalatedToAdmin).toBe(
      false,
    );
    expect(
      harness.stores.disputePanelAssignments.get("panel-recent")?.status,
    ).toBe("ASSIGNED");
  });
});
