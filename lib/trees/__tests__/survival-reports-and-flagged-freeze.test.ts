import { describe, expect, it } from "vitest";

import {
  evaluateTreeReportEligibility,
  getTreeEvidenceAuthorization,
  getTreeReportAuthorization,
  getTreeVerificationUploadAuthorization,
} from "@/lib/trees/rules";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import type {
  EvidenceAuthSnapshot,
  ReportableTree,
  ReportableTargetMilestone,
  VerificationUploadAuthSnapshot,
} from "@/lib/trees/types";

import {
  ADMIN,
  NOW,
  OUTSIDER,
  OUTSIDER_REPORTER,
  PLANTER,
  PLANTER_REPORTER,
  VERIFIER,
  VERIFIER_REPORTER,
  daysFromNow,
  makeJuryAssignment,
  makeMedia,
  makeMilestone,
  makeReport,
  makeReportableTree,
  makeTree,
  makeUser,
} from "./fixtures";

function targetMilestone(
  overrides: Partial<ReportableTargetMilestone> = {},
): ReportableTargetMilestone {
  return {
    id: "milestone-90",
    stage: "SURVIVAL_90D",
    status: "VERIFIED_FAKE",
    verifications: [{ verifierId: "target-verifier" }],
    ...overrides,
  };
}

describe("Tree report target milestone authorization", () => {
  it("rejects an unsettled target milestone", () => {
    const tree = makeReportableTree({
      targetMilestone: targetMilestone({ status: "AWAITING_EVIDENCE" }),
    });
    expect(getTreeReportAuthorization(tree, OUTSIDER_REPORTER)).toEqual({
      canReport: false,
      reason: "Only settled milestones can be reported",
    });
    expect(
      evaluateTreeReportEligibility(
        { ...tree, status: "ESTABLISHED", archivedAt: null },
        OUTSIDER_REPORTER,
      ),
    ).toEqual({
      ok: false,
      failure: "invalid_milestone",
      status: 400,
      message: "Only settled milestones can be reported",
    });
  });

  it("allows the planter to contest a VERIFIED_FAKE survival milestone even when the tree is authentic", () => {
    const tree: ReportableTree = makeReportableTree({
      isAuthentic: true,
      targetMilestone: targetMilestone({ status: "VERIFIED_FAKE" }),
    });
    expect(getTreeReportAuthorization(tree, PLANTER_REPORTER)).toEqual({
      canReport: true,
      reason: null,
    });
    expect(
      evaluateTreeReportEligibility(
        { ...tree, status: "ESTABLISHED", archivedAt: null },
        PLANTER_REPORTER,
      ),
    ).toEqual({ ok: true, kind: "planter_contest" });
  });

  it("denies outsiders from contesting a fake survival milestone", () => {
    const tree = makeReportableTree({
      isAuthentic: true,
      targetMilestone: targetMilestone({ status: "VERIFIED_FAKE" }),
    });
    expect(getTreeReportAuthorization(tree, OUTSIDER_REPORTER)).toEqual({
      canReport: false,
      reason: "Only the tree planter can contest a tree marked as fake",
    });
  });

  it("blocks verifiers of the target milestone from reporting it", () => {
    const tree = makeReportableTree({
      isAuthentic: true,
      verifications: [],
      targetMilestone: targetMilestone({
        status: "VERIFIED_AUTHENTIC",
        verifications: [{ verifierId: VERIFIER.id }],
      }),
    });
    expect(getTreeReportAuthorization(tree, VERIFIER_REPORTER)).toEqual({
      canReport: false,
      reason: "You cannot report a tree you planted or verified",
    });
    expect(getTreeReportAuthorization(tree, OUTSIDER_REPORTER)).toEqual({
      canReport: true,
      reason: null,
    });
  });

  it("allows an outsider to report a VERIFIED_AUTHENTIC survival milestone", () => {
    const tree = makeReportableTree({
      isAuthentic: true,
      targetMilestone: targetMilestone({ status: "VERIFIED_AUTHENTIC" }),
    });
    expect(
      evaluateTreeReportEligibility(
        { ...tree, status: "ESTABLISHED", archivedAt: null },
        OUTSIDER_REPORTER,
      ),
    ).toEqual({ ok: true, kind: "outsider_report" });
  });
});

describe("FLAGGED tree freeze — rules", () => {
  it("freezes getTreeEvidenceAuthorization for FLAGGED snapshots even with an uploadable milestone", () => {
    const snapshot: EvidenceAuthSnapshot = {
      treeId: "tree-1",
      planterId: PLANTER.id,
      status: "FLAGGED",
      archivedAt: null,
      mediaCount: 0,
      hasUploadableMilestone: true,
    };
    expect(getTreeEvidenceAuthorization(snapshot, PLANTER.id)).toEqual({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
      message: "This tree is flagged under dispute review",
    });
  });

  it("freezes getTreeVerificationUploadAuthorization for FLAGGED trees", () => {
    const snapshot: VerificationUploadAuthSnapshot = {
      treeId: "tree-1",
      planterId: PLANTER.id,
      archivedAt: null,
      callerId: VERIFIER.id,
      callerTrustTier: "SEEDLING",
      hasOpenLocalMilestone: true,
      alreadyVerifiedByCaller: false,
      treeStatus: "FLAGGED",
    };
    expect(getTreeVerificationUploadAuthorization(snapshot, VERIFIER.id)).toEqual(
      {
        ok: false,
        failure: "verification_closed",
        status: 409,
        message: "This tree is flagged under dispute review",
      },
    );
  });
});

describe("FLAGGED tree freeze — stores and lifecycle", () => {
  it("hides uploadable milestones and blocks evidence authorization/snapshots", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "FLAGGED" })],
        milestones: [makeMilestone({ status: "AWAITING_EVIDENCE" })],
      },
    });
    const snapshot = await harness.stores.ports.lifecycle.getEvidenceAuthSnapshot(
      "tree-1",
      NOW,
    );
    expect(snapshot).toMatchObject({
      status: "FLAGGED",
      hasUploadableMilestone: false,
    });
    expect(
      await harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-1"),
    ).toMatchObject({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
      message: "This tree is flagged under dispute review",
    });
  });

  it("blocks verification upload authorization for FLAGGED trees", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            trustTier: "SEEDLING",
            points: 10,
          }),
        ],
        trees: [makeTree({ status: "FLAGGED" })],
        milestones: [makeMilestone({ status: "OPEN_LOCAL", openedLocalAt: NOW })],
      },
    });
    const snapshot =
      await harness.stores.ports.lifecycle.getVerificationUploadAuthSnapshot(
        "tree-1",
        VERIFIER.id,
      );
    expect(snapshot).toMatchObject({ treeStatus: "FLAGGED" });
    expect(
      await harness.lifecycle.authorizeVerificationUpload(VERIFIER, "tree-1"),
    ).toMatchObject({
      ok: false,
      failure: "verification_closed",
      status: 409,
      message: "This tree is flagged under dispute review",
    });
  });

  it("blocks submitMilestoneEvidence and attachMilestoneEvidence while FLAGGED", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "FLAGGED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "AWAITING_EVIDENCE",
          }),
        ],
      },
    });
    const submitted = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
    });
    expect(submitted).toEqual({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
      message: "This tree is flagged under dispute review",
    });
    expect(harness.stores.media.size).toBe(0);

    const attached =
      await harness.stores.ports.lifecycle.attachMilestoneEvidence(
        {
          callerId: PLANTER.id,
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
        },
        NOW,
      );
    expect(attached).toEqual({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
      message: "This tree is flagged under dispute review",
    });
    expect(harness.stores.media.size).toBe(0);
  });

  it("freezes contestAiRejection while FLAGGED without debiting policing points", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ policingPoints: 1 })],
        trees: [makeTree({ status: "FLAGGED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "AI_REJECTED",
            updatedAt: new Date(NOW.getTime() - 60 * 60 * 1000),
          }),
        ],
        media: [
          makeMedia({
            id: "media-1",
            treeId: "tree-1",
            milestoneId: "milestone-1",
            type: "IMAGE",
          }),
        ],
      },
    });
    const result = await harness.lifecycle.contestAiRejection(PLANTER, {
      milestoneId: "milestone-1",
      reason: "The sapling is clearly visible.",
    });
    expect(result).toEqual({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
      message: "This tree is flagged under dispute review",
    });
    expect(harness.stores.users.get(PLANTER.id)?.policingPoints).toBe(1);
    expect(harness.stores.milestones.get("milestone-1")?.status).toBe(
      "AI_REJECTED",
    );
  });

  it("freezes submitLocalVerification while FLAGGED at both core and store boundaries", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
        ],
        trees: [makeTree({ status: "FLAGGED" })],
        milestones: [makeMilestone({ status: "OPEN_LOCAL", openedLocalAt: NOW })],
      },
    });
    const result = await harness.lifecycle.submitLocalVerification(
      VERIFIER,
      {
        milestoneId: "milestone-1",
        latitude: 1.5,
        longitude: 2.5,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      },
    );
    expect(result).toEqual({
      ok: false,
      failure: "verification_closed",
      status: 409,
      message: "This tree is flagged under dispute review",
    });
    expect(harness.stores.milestoneVerifications.size).toBe(0);
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(20);

    const storeResult =
      await harness.stores.ports.lifecycle.submitLocalVerification(
        {
          callerId: VERIFIER.id,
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
          distanceMeters: 0,
        },
        NOW,
      );
    expect(storeResult).toEqual({
      ok: false,
      failure: "verification_closed",
      status: 409,
      message: "This tree is flagged under dispute review",
    });
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(20);
  });

  it("excludes FLAGGED trees from claimNextJuryAssignment and blocks non-honeypot votes", async () => {
    const steward = makeUser({
      id: "steward-1",
      username: "steward-1",
      points: 20,
      policingPoints: 0,
      trustScore: 90,
      trustTier: "STEWARD",
      accurateVerifications: 10,
      totalVerifications: 10,
      createdAt: daysFromNow(-60),
    });

    const honeypotOnly = createTestTreeHarness({
      now: NOW,
      random: () => 0,
      seed: {
        users: [steward],
        trees: [makeTree({ id: "tree-1", status: "FLAGGED", isAuthentic: true })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "VERIFIED_AUTHENTIC",
          }),
        ],
        media: [
          makeMedia({
            id: "media-1",
            treeId: "tree-1",
            milestoneId: "milestone-1",
            type: "IMAGE",
          }),
        ],
      },
    });
    expect(
      await honeypotOnly.lifecycle.claimNextJuryAssignment({
        id: steward.id,
        username: steward.username,
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });

    const openJury = createTestTreeHarness({
      now: NOW,
      random: () => 1,
      seed: {
        users: [steward],
        trees: [
          makeTree({ id: "tree-flagged", status: "FLAGGED", latitude: 9 }),
          makeTree({ id: "tree-open", status: "LISTED", latitude: 1.5 }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-flagged",
            treeId: "tree-flagged",
            status: "OPEN_JURY",
            createdAt: daysFromNow(-1),
          }),
          makeMilestone({
            id: "milestone-open",
            treeId: "tree-open",
            status: "OPEN_JURY",
            createdAt: NOW,
          }),
        ],
      },
    });
    const claim = await openJury.lifecycle.claimNextJuryAssignment({
      id: steward.id,
      username: steward.username,
    });
    expect(claim).toMatchObject({ ok: true, latitude: 1.5 });

    const voteHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [steward],
        trees: [makeTree({ id: "tree-1", status: "FLAGGED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "OPEN_JURY",
          }),
        ],
        juryAssignments: [
          makeJuryAssignment({
            id: "jury-1",
            stewardId: steward.id,
            milestoneId: "milestone-1",
          }),
        ],
      },
    });
    const vote = await voteHarness.lifecycle.submitJuryVote(
      { id: steward.id, username: steward.username },
      { assignmentId: "jury-1", isAuthentic: true },
    );
    expect(vote).toEqual({
      ok: false,
      failure: "verification_closed",
      status: 409,
      message: "This tree is flagged under dispute review",
    });
    expect(voteHarness.stores.juryAssignments.get("jury-1")?.status).toBe(
      "ASSIGNED",
    );
    expect(voteHarness.stores.milestoneVerifications.size).toBe(0);
  });

  it("excludes FLAGGED trees from escalateUnverifiedMilestones", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({ id: "tree-flagged", status: "FLAGGED" }),
          makeTree({ id: "tree-open", status: "LISTED" }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-flagged",
            treeId: "tree-flagged",
            status: "OPEN_LOCAL",
            openedLocalAt: daysFromNow(-30),
          }),
          makeMilestone({
            id: "milestone-open",
            treeId: "tree-open",
            status: "OPEN_LOCAL",
            openedLocalAt: daysFromNow(-30),
          }),
        ],
      },
    });
    const result = await harness.workers.escalateUnverifiedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(result).toEqual({ escalatedCount: 1 });
    expect(harness.stores.milestones.get("milestone-flagged")?.status).toBe(
      "OPEN_LOCAL",
    );
    expect(harness.stores.milestones.get("milestone-open")?.status).toBe(
      "OPEN_JURY",
    );
  });
});

describe("Survival milestone report resolution — integration", () => {
  it("preserves planting authenticity and revokes downstream survival shares when PLANTING flips fake", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
          makeUser({ id: ADMIN.id, username: ADMIN.username, points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "FLAGGED",
            isAuthentic: true,
            rewardClaimed: true,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-planting",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-90),
          }),
          makeMilestone({
            id: "milestone-90",
            treeId: "tree-1",
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-30),
          }),
          makeMilestone({
            id: "milestone-365",
            treeId: "tree-1",
            stage: "SURVIVAL_365D",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-1),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            milestoneId: "milestone-planting",
          }),
        ],
        rewardEpochs: [
          {
            id: "epoch-1",
            epochNumber: 1,
            status: "OPEN",
            startsAt: daysFromNow(-10),
            endsAt: daysFromNow(10),
            workBudgetPi: 100,
            policingBudgetPi: 10,
            referralBudgetPi: 10,
            createdAt: daysFromNow(-10),
            updatedAt: daysFromNow(-10),
          },
        ],
        epochShares: [
          {
            id: "share-planting",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_PLANTING",
            sourceId: "milestone-planting",
            shares: 10,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-90",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_90D",
            sourceId: "milestone-90",
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-365",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_365D",
            sourceId: "milestone-365",
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Planting evidence is fake",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });
    const snapshot = harness.stores.snapshot();
    expect(snapshot.trees.find((tree) => tree.id === "tree-1")).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });
    expect(
      snapshot.epochShares.find((share) => share.id === "share-planting")
        ?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.epochShares.find((share) => share.id === "share-90")?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.epochShares.find((share) => share.id === "share-365")?.status,
    ).toBe("REVOKED");
  });

  it("revokes downstream SURVIVAL_365D WORK shares when SURVIVAL_90D flips fake while preserving PLANTING shares and REFERRAL_ACTIVATE", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            points: 10,
            referralActivatedAt: daysFromNow(-20),
            referralSurvivalBonusAt: daysFromNow(-2),
          }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
          makeUser({ id: ADMIN.id, username: ADMIN.username, points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            rewardClaimed: true,
            localBountyId: null,
          }),
        ],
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
          makeMilestone({
            id: "milestone-365",
            treeId: "tree-1",
            stage: "SURVIVAL_365D",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-1),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            milestoneId: "milestone-90",
          }),
        ],
        rewardEpochs: [
          {
            id: "epoch-1",
            epochNumber: 1,
            status: "OPEN",
            startsAt: daysFromNow(-10),
            endsAt: daysFromNow(10),
            workBudgetPi: 100,
            policingBudgetPi: 10,
            referralBudgetPi: 10,
            createdAt: daysFromNow(-10),
            updatedAt: daysFromNow(-10),
          },
        ],
        epochShares: [
          {
            id: "share-planting",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_PLANTING",
            sourceId: "milestone-planting",
            shares: 10,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-90",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_90D",
            sourceId: "milestone-90",
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-365",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_365D",
            sourceId: "milestone-365",
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-referral-activate",
            epochId: "epoch-1",
            userId: "referrer-1",
            pool: "REFERRAL",
            sourceType: "REFERRAL_ACTIVATE",
            sourceId: PLANTER.id,
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-referral-90",
            epochId: "epoch-1",
            userId: "referrer-1",
            pool: "REFERRAL",
            sourceType: "REFERRAL_90D",
            sourceId: PLANTER.id,
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "90-day evidence is fake",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.milestones.find((milestone) => milestone.id === "milestone-90")
        ?.status,
    ).toBe("VERIFIED_FAKE");
    expect(
      snapshot.epochShares.find((share) => share.id === "share-planting")
        ?.status,
    ).toBe("ACTIVE");
    expect(
      snapshot.epochShares.find((share) => share.id === "share-90")?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.epochShares.find((share) => share.id === "share-365")?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.epochShares.find(
        (share) => share.id === "share-referral-activate",
      )?.status,
    ).toBe("ACTIVE");
    expect(
      snapshot.epochShares.find((share) => share.id === "share-referral-90")
        ?.status,
    ).toBe("REVOKED");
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

  it("emits pre-flip treeWasAuthentic false when resolveReport restores a VERIFIED_FAKE SURVIVAL_90D on an authentic tree", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, policingPoints: 2 }),
          makeUser({ id: ADMIN.id, username: ADMIN.username, points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            rewardClaimed: true,
          }),
        ],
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
            reporterId: PLANTER.id,
            milestoneId: "milestone-90",
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "90-day evidence was misclassified",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });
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

  it("revokes REFERRAL_90D and clears referralSurvivalBonusAt when PLANTING flips fake on an open-world tree", async () => {
    const referralSurvivalBonusAt = daysFromNow(-2);
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            points: 10,
            referralActivatedAt: daysFromNow(-5),
            referralSurvivalBonusAt,
          }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
          makeUser({ id: ADMIN.id, username: ADMIN.username, points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "FLAGGED",
            isAuthentic: true,
            rewardClaimed: true,
            localBountyId: null,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-planting",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-90),
          }),
          makeMilestone({
            id: "milestone-90",
            treeId: "tree-1",
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-30),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            milestoneId: "milestone-planting",
          }),
        ],
        rewardEpochs: [
          {
            id: "epoch-1",
            epochNumber: 1,
            status: "OPEN",
            startsAt: daysFromNow(-10),
            endsAt: daysFromNow(10),
            workBudgetPi: 100,
            policingBudgetPi: 10,
            referralBudgetPi: 10,
            createdAt: daysFromNow(-10),
            updatedAt: daysFromNow(-10),
          },
        ],
        epochShares: [
          {
            id: "share-planting",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_PLANTING",
            sourceId: "milestone-planting",
            shares: 10,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-90",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_90D",
            sourceId: "milestone-90",
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-referral-activate",
            epochId: "epoch-1",
            userId: "referrer-1",
            pool: "REFERRAL",
            sourceType: "REFERRAL_ACTIVATE",
            sourceId: PLANTER.id,
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-referral-90",
            epochId: "epoch-1",
            userId: "referrer-1",
            pool: "REFERRAL",
            sourceType: "REFERRAL_90D",
            sourceId: PLANTER.id,
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Planting evidence is fake",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.find((share) => share.id === "share-planting")
        ?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.epochShares.find((share) => share.id === "share-90")?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.epochShares.find(
        (share) => share.id === "share-referral-activate",
      )?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.epochShares.find((share) => share.id === "share-referral-90")
        ?.status,
    ).toBe("REVOKED");
    const planter = snapshot.users.find((user) => user.id === PLANTER.id);
    expect(planter?.referralSurvivalBonusAt).toBeNull();
    expect(planter?.referralActivatedAt).toBeNull();
  });

  it("preserves REFERRAL_90D and referralSurvivalBonusAt when another open-world tree has authentic SURVIVAL_90D", async () => {
    const referralSurvivalBonusAt = daysFromNow(-2);
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            points: 10,
            referralActivatedAt: daysFromNow(-5),
            referralSurvivalBonusAt,
          }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
          makeUser({ id: ADMIN.id, username: ADMIN.username, points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "FLAGGED",
            isAuthentic: true,
            rewardClaimed: true,
            localBountyId: null,
          }),
          makeTree({
            id: "tree-2",
            planterId: PLANTER.id,
            status: "ESTABLISHED",
            isAuthentic: true,
            rewardClaimed: false,
            localBountyId: null,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-planting",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-90),
          }),
          makeMilestone({
            id: "milestone-90",
            treeId: "tree-1",
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-30),
          }),
          makeMilestone({
            id: "milestone-2-planting",
            treeId: "tree-2",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-120),
          }),
          makeMilestone({
            id: "milestone-2-90",
            treeId: "tree-2",
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-60),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            milestoneId: "milestone-planting",
          }),
        ],
        rewardEpochs: [
          {
            id: "epoch-1",
            epochNumber: 1,
            status: "OPEN",
            startsAt: daysFromNow(-10),
            endsAt: daysFromNow(10),
            workBudgetPi: 100,
            policingBudgetPi: 10,
            referralBudgetPi: 10,
            createdAt: daysFromNow(-10),
            updatedAt: daysFromNow(-10),
          },
        ],
        epochShares: [
          {
            id: "share-planting",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_PLANTING",
            sourceId: "milestone-planting",
            shares: 10,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-90",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_90D",
            sourceId: "milestone-90",
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-referral-activate",
            epochId: "epoch-1",
            userId: "referrer-1",
            pool: "REFERRAL",
            sourceType: "REFERRAL_ACTIVATE",
            sourceId: PLANTER.id,
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            id: "share-referral-90",
            epochId: "epoch-1",
            userId: "referrer-1",
            pool: "REFERRAL",
            sourceType: "REFERRAL_90D",
            sourceId: PLANTER.id,
            shares: 5,
            status: "ACTIVE",
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Planting evidence is fake",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.find((share) => share.id === "share-90")?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.epochShares.find((share) => share.id === "share-referral-90")
        ?.status,
    ).toBe("ACTIVE");
    const planter = snapshot.users.find((user) => user.id === PLANTER.id);
    expect(planter?.referralSurvivalBonusAt).toEqual(referralSurvivalBonusAt);
  });

  it("preserves planting authenticity when an authentic survival milestone flips fake", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
          makeUser({ id: ADMIN.id, username: ADMIN.username, points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-100),
            rewardClaimed: true,
          }),
        ],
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
            reporterId: OUTSIDER.id,
            milestoneId: "milestone-90",
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Survival photo was not the planted tree",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });
    const snapshot = harness.stores.snapshot();
    expect(snapshot.trees.find((tree) => tree.id === "tree-1")).toMatchObject({
      status: "ESTABLISHED",
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
    });
    expect(
      snapshot.milestones.find((milestone) => milestone.id === "milestone-90")
        ?.status,
    ).toBe("VERIFIED_FAKE");
  });

  it("allows the planter to contest a fake survival milestone while the tree stays authentic", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, policingPoints: 2 }),
          makeUser({ id: ADMIN.id, username: ADMIN.username, points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            rewardClaimed: true,
          }),
        ],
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
      },
    });

    const created = await harness.policing.createTreeReport(PLANTER, {
      treeId: "tree-1",
      report: "The 90-day photo was misclassified.",
      milestoneId: "milestone-90",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(harness.stores.reports.get(created.reportId)?.milestoneId).toBe(
      "milestone-90",
    );
  });
});
