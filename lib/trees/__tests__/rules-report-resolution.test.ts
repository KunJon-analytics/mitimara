
import { describe, expect, it } from "vitest";

import {
  MIN_POLICING_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
} from "@/config/rules";
import { planReportResolution } from "@/lib/trees/rules";

import {
  REPORT_RESOLUTION_VERIFICATIONS as VERIFICATIONS,
  RESOLUTION_NOTES as NOTES,
  RESOLUTION_NOW as NOW,
  byUser,
  makeReportResolutionSnapshot as makeSnapshot,
} from "./fixtures";

describe("planReportResolution", () => {
  it("handles DECLINED + REAL with no tree, point, or bounty changes but logs the admin action", () => {
    const plan = planReportResolution(
      makeSnapshot({ isAuthentic: true }, VERIFICATIONS),
      "DECLINED",
      "admin-1",
      NOTES,
      NOW,
    );

    expect(plan.resolution).toBe("DECLINED");
    expect(plan.treeId).toBe("tree-1");
    expect(plan.reportPatch).toEqual({
      status: "DECLINED",
      resolver: "admin-1",
    });
    expect(plan.treePatch).toEqual({});
    expect(plan.userPoints).toEqual([]);
    expect(plan.verifierRewards).toEqual([]);
    expect(plan.bountyRewards).toEqual([]);
    expect(plan.adminLog).toEqual({
      action: "REPORT_RESOLUTION_report-1",
      reason: NOTES,
      admin: "admin-1",
    });
  });

  it("handles DECLINED + FAKE by archiving the tree with no point or bounty changes", () => {
    const plan = planReportResolution(
      makeSnapshot({ isAuthentic: false }, VERIFICATIONS),
      "DECLINED",
      "admin-1",
      NOTES,
      NOW,
    );

    expect(plan.reportPatch).toEqual({
      status: "DECLINED",
      resolver: "admin-1",
    });
    expect(plan.treePatch).toEqual({ archivedAt: NOW });
    expect(plan.userPoints).toEqual([]);
    expect(plan.verifierRewards).toEqual([]);
    expect(plan.bountyRewards).toEqual([]);
    expect(plan.adminLog.action).toBe("REPORT_RESOLUTION_report-1");
  });

  it("handles AGREED + FAKE by restoring the tree, rewarding true verifiers, and penalizing false verifiers", () => {
    const plan = planReportResolution(
      makeSnapshot({ isAuthentic: false }, VERIFICATIONS),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );

    expect(plan.reportPatch).toEqual({
      status: "AGREED",
      resolver: "admin-1",
    });
    expect(plan.treePatch).toEqual({
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
    });

    const points = byUser(plan.userPoints) as Record<
      string,
      { userId: string; ecosystemDelta: number; policingDelta: number }
    >;
    expect(points["planter-1"]).toEqual({
      userId: "planter-1",
      ecosystemDelta: 30,
      policingDelta: 0,
    });
    expect(points["verifier-true"]).toEqual({
      userId: "verifier-true",
      ecosystemDelta: 6,
      policingDelta: 0,
    });
    expect(points["verifier-false"]).toEqual({
      userId: "verifier-false",
      ecosystemDelta: -2,
      policingDelta: 0,
    });
    expect(points["verifier-false-missing"]).toEqual({
      userId: "verifier-false-missing",
      ecosystemDelta: -5,
      policingDelta: 0,
    });
    expect(points["verifier-false-claimed"]).toEqual({
      userId: "verifier-false-claimed",
      ecosystemDelta: -5,
      policingDelta: 0,
    });
    expect(points["reporter-1"]).toBeUndefined();

    expect(plan.verifierRewards).toEqual([
      {
        verificationId: "verification-true",
        verifierId: "verifier-true",
        rewardClaimed: true,
      },
      {
        verificationId: "verification-false",
        verifierId: "verifier-false",
        rewardClaimed: false,
      },
      {
        verificationId: "verification-false-missing",
        verifierId: "verifier-false-missing",
        rewardClaimed: false,
      },
      {
        verificationId: "verification-false-claimed",
        verifierId: "verifier-false-claimed",
        rewardClaimed: false,
      },
    ]);

    expect(plan.bountyRewards).toEqual([
      {
        userId: "planter-1",
        localBountyId: "bounty-1",
        field: "treesPlanted",
        delta: 1,
        createIfMissing: true,
      },
      {
        userId: "verifier-true",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      },
      {
        userId: "verifier-false",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: -1,
        createIfMissing: false,
      },
    ]);
  });

  it("handles AGREED + REAL by archiving the tree, rewarding the reporter, clamping planter points, and flipping verifiers", () => {
    const plan = planReportResolution(
      makeSnapshot({ isAuthentic: true, planterPoints: 10 }, VERIFICATIONS),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );

    expect(plan.reportPatch).toEqual({
      status: "AGREED",
      resolver: "admin-1",
    });
    expect(plan.treePatch).toEqual({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });

    const points = byUser(plan.userPoints) as Record<
      string,
      { userId: string; ecosystemDelta: number; policingDelta: number }
    >;
    expect(points["reporter-1"]).toEqual({
      userId: "reporter-1",
      ecosystemDelta: 0,
      policingDelta: 2,
    });
    expect(points["planter-1"]).toEqual({
      userId: "planter-1",
      ecosystemDelta: -10,
      policingDelta: 0,
    });
    expect(points["verifier-false"]).toEqual({
      userId: "verifier-false",
      ecosystemDelta: 6,
      policingDelta: 0,
    });
    expect(points["verifier-true"]).toEqual({
      userId: "verifier-true",
      ecosystemDelta: -6,
      policingDelta: 0,
    });

    expect(plan.verifierRewards).toEqual([
      {
        verificationId: "verification-true",
        verifierId: "verifier-true",
        rewardClaimed: false,
      },
      {
        verificationId: "verification-false",
        verifierId: "verifier-false",
        rewardClaimed: true,
      },
      {
        verificationId: "verification-false-missing",
        verifierId: "verifier-false-missing",
        rewardClaimed: true,
      },
      {
        verificationId: "verification-false-claimed",
        verifierId: "verifier-false-claimed",
        rewardClaimed: true,
      },
    ]);

    expect(plan.bountyRewards).toEqual([
      {
        userId: "planter-1",
        localBountyId: "bounty-1",
        field: "treesPlanted",
        delta: -1,
        createIfMissing: false,
      },
      {
        userId: "verifier-true",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: -1,
        createIfMissing: false,
      },
    ]);
  });

  it("never produces a negative point delta or decrements an isClaimed bounty", () => {
    const plan = planReportResolution(
      makeSnapshot(
        {
          isAuthentic: false,
          planterPoints: 0,
          planterBountyReward: { isClaimed: true, treesPlanted: 4 },
        },
        [
          {
            id: "verification-false",
            verifierId: "verifier-false",
            treeIsAuthentic: false,
            rewardClaimed: false,
            verifierPoints: 0,
            bountyReward: { isClaimed: true, treesVerified: 4 },
          },
        ],
      ),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );

    const planter = plan.userPoints.find(
      (item) => item.userId === "planter-1",
    );
    expect(planter).toEqual({
      userId: "planter-1",
      ecosystemDelta: 30,
      policingDelta: 0,
    });
    const verifier = plan.userPoints.find(
      (item) => item.userId === "verifier-false",
    );
    expect(verifier).toEqual({
      userId: "verifier-false",
      ecosystemDelta: 0,
      policingDelta: 0,
    });
    expect(plan.bountyRewards).toEqual([]);
  });

  it("clamps planter point decrement at zero on AGREED + REAL", () => {
    const plan = planReportResolution(
      makeSnapshot({ isAuthentic: true, planterPoints: 10 }, []),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );

    const planter = plan.userPoints.find(
      (item) => item.userId === "planter-1",
    );
    expect(planter).toEqual({
      userId: "planter-1",
      ecosystemDelta: -10,
      policingDelta: 0,
    });
  });

  it("emits bounty decrements for negative legacy counts on AGREED + REAL and keeps zero as a no-op", () => {
    const plan = planReportResolution(
      makeSnapshot(
        {
          isAuthentic: true,
          planterBountyReward: { isClaimed: false, treesPlanted: -2 },
        },
        [
          {
            id: "verification-negative",
            verifierId: "verifier-negative",
            treeIsAuthentic: true,
            rewardClaimed: true,
            verifierPoints: 10,
            bountyReward: { isClaimed: false, treesVerified: -1 },
          },
          {
            id: "verification-zero",
            verifierId: "verifier-zero",
            treeIsAuthentic: true,
            rewardClaimed: true,
            verifierPoints: 10,
            bountyReward: { isClaimed: false, treesVerified: 0 },
          },
        ],
      ),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );

    expect(plan.bountyRewards).toEqual([
      {
        userId: "planter-1",
        localBountyId: "bounty-1",
        field: "treesPlanted",
        delta: -1,
        createIfMissing: false,
      },
      {
        userId: "verifier-negative",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: -1,
        createIfMissing: false,
      },
    ]);
  });

  it("emits a decrement for negative treesVerified on AGREED + FAKE and skips zero", () => {
    const plan = planReportResolution(
      makeSnapshot(
        {
          isAuthentic: false,
          planterBountyReward: { isClaimed: false, treesPlanted: 1 },
        },
        [
          {
            id: "verification-negative",
            verifierId: "verifier-negative",
            treeIsAuthentic: false,
            rewardClaimed: false,
            verifierPoints: 5,
            bountyReward: { isClaimed: false, treesVerified: -1 },
          },
          {
            id: "verification-zero",
            verifierId: "verifier-zero",
            treeIsAuthentic: false,
            rewardClaimed: false,
            verifierPoints: 5,
            bountyReward: { isClaimed: false, treesVerified: 0 },
          },
        ],
      ),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );

    expect(plan.bountyRewards).toEqual([
      {
        userId: "planter-1",
        localBountyId: "bounty-1",
        field: "treesPlanted",
        delta: 1,
        createIfMissing: true,
      },
      {
        userId: "verifier-negative",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: -1,
        createIfMissing: false,
      },
    ]);
  });

  it("refunds the planter policing point on AGREED + FAKE only when the planter filed the report", () => {
    const base = makeSnapshot({ isAuthentic: false }, VERIFICATIONS);

    const planterReport = planReportResolution(
      {
        ...base,
        report: { ...base.report, reporterId: "planter-1" },
      },
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );
    expect(
      planterReport.userPoints.find((item) => item.userId === "planter-1"),
    ).toEqual({
      userId: "planter-1",
      ecosystemDelta: PLANTER_ECOSYSTEM_REWARD,
      policingDelta: MIN_POLICING_POINTS,
    });

    const thirdPartyReport = planReportResolution(
      {
        ...base,
        report: { ...base.report, reporterId: "outsider-1" },
      },
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );
    expect(
      thirdPartyReport.userPoints.find((item) => item.userId === "planter-1"),
    ).toEqual({
      userId: "planter-1",
      ecosystemDelta: PLANTER_ECOSYSTEM_REWARD,
      policingDelta: 0,
    });
  });

  it("soft-caps AGREED + FAKE planter restoration and true-verifier credits at the 500 activity cap", () => {
    const nearCapPlan = planReportResolution(
      makeSnapshot(
        { isAuthentic: false, planterPoints: 480 },
        [
          {
            id: "verification-true-near-cap",
            verifierId: "verifier-true-near-cap",
            treeIsAuthentic: true,
            rewardClaimed: false,
            verifierPoints: 497,
            bountyReward: null,
          },
        ],
      ),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );
    const nearCapPoints = byUser(nearCapPlan.userPoints) as Record<
      string,
      { userId: string; ecosystemDelta: number; policingDelta: number }
    >;
    expect(nearCapPoints["planter-1"]).toEqual({
      userId: "planter-1",
      ecosystemDelta: 20,
      policingDelta: 0,
    });
    expect(nearCapPoints["verifier-true-near-cap"]).toEqual({
      userId: "verifier-true-near-cap",
      ecosystemDelta: 3,
      policingDelta: 0,
    });

    const atCapPlan = planReportResolution(
      makeSnapshot(
        { isAuthentic: false, planterPoints: 500 },
        [
          {
            id: "verification-true-at-cap",
            verifierId: "verifier-true-at-cap",
            treeIsAuthentic: true,
            rewardClaimed: false,
            verifierPoints: 500,
            bountyReward: null,
          },
        ],
      ),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );
    const atCapPoints = byUser(atCapPlan.userPoints) as Record<
      string,
      { userId: string; ecosystemDelta: number; policingDelta: number }
    >;
    expect(atCapPoints["planter-1"]).toEqual({
      userId: "planter-1",
      ecosystemDelta: 0,
      policingDelta: 0,
    });
    expect(atCapPoints["verifier-true-at-cap"]).toEqual({
      userId: "verifier-true-at-cap",
      ecosystemDelta: 0,
      policingDelta: 0,
    });
  });

  it("reverses unclaimed additional tranches on AGREED + REAL SURVIVAL_ESCROW and skips claimed, non-authentic, zero, and duplicate-stage rows", () => {
    const base = makeSnapshot(
      {
        isAuthentic: true,
        localBountyId: "bounty-1",
        bountyMode: "SURVIVAL_ESCROW",
        planterTrancheReward: { isClaimed: false, treesPlanted: 2 },
      },
      [],
    );
    const plan = planReportResolution(
      {
        ...base,
        report: {
          ...base.report,
          milestoneStage: "PLANTING",
        },
        additionalTrancheReversals: [
          {
            stage: "PLANTING",
            planterTrancheReward: { isClaimed: false, treesPlanted: 5 },
            verifications: [
              {
                verifierId: "duplicate-verifier",
                treeIsAuthentic: true,
                trancheReward: { isClaimed: false, treesVerified: 1 },
              },
            ],
          },
          {
            stage: "SURVIVAL_90D",
            planterTrancheReward: { isClaimed: false, treesPlanted: 1 },
            verifications: [
              {
                verifierId: "verifier-90-unclaimed",
                treeIsAuthentic: true,
                trancheReward: { isClaimed: false, treesVerified: 1 },
              },
              {
                verifierId: "verifier-90-claimed",
                treeIsAuthentic: true,
                trancheReward: { isClaimed: true, treesVerified: 3 },
              },
              {
                verifierId: "verifier-90-fake",
                treeIsAuthentic: false,
                trancheReward: { isClaimed: false, treesVerified: 1 },
              },
              {
                verifierId: "verifier-90-zero",
                treeIsAuthentic: true,
                trancheReward: { isClaimed: false, treesVerified: 0 },
              },
              {
                verifierId: "verifier-90-null",
                treeIsAuthentic: true,
                trancheReward: null,
              },
            ],
          },
          {
            stage: "SURVIVAL_365D",
            planterTrancheReward: { isClaimed: true, treesPlanted: 4 },
            verifications: [
              {
                verifierId: "verifier-365-unclaimed",
                treeIsAuthentic: true,
                trancheReward: { isClaimed: false, treesVerified: 2 },
              },
            ],
          },
        ],
      },
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );

    expect(plan.trancheRewards).toEqual([
      {
        userId: "planter-1",
        localBountyId: "bounty-1",
        stage: "PLANTING",
        field: "treesPlanted",
        delta: -1,
        createIfMissing: false,
      },
      {
        userId: "planter-1",
        localBountyId: "bounty-1",
        stage: "SURVIVAL_90D",
        field: "treesPlanted",
        delta: -1,
        createIfMissing: false,
      },
      {
        userId: "verifier-90-unclaimed",
        localBountyId: "bounty-1",
        stage: "SURVIVAL_90D",
        field: "treesVerified",
        delta: -1,
        createIfMissing: false,
      },
      {
        userId: "verifier-365-unclaimed",
        localBountyId: "bounty-1",
        stage: "SURVIVAL_365D",
        field: "treesVerified",
        delta: -1,
        createIfMissing: false,
      },
    ]);
  });

  it("soft-caps positive verifier credits on AGREED + REAL at the 500 activity cap", () => {
    const nearCapPlan = planReportResolution(
      makeSnapshot({ isAuthentic: true }, [
        {
          id: "verification-false-near-cap",
          verifierId: "verifier-false-near-cap",
          treeIsAuthentic: false,
          rewardClaimed: false,
          verifierPoints: 497,
          bountyReward: null,
        },
      ]),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );
    expect(
      nearCapPlan.userPoints.find(
        (item) => item.userId === "verifier-false-near-cap",
      ),
    ).toEqual({
      userId: "verifier-false-near-cap",
      ecosystemDelta: 3,
      policingDelta: 0,
    });

    const atCapPlan = planReportResolution(
      makeSnapshot({ isAuthentic: true }, [
        {
          id: "verification-false-at-cap",
          verifierId: "verifier-false-at-cap",
          treeIsAuthentic: false,
          rewardClaimed: false,
          verifierPoints: 500,
          bountyReward: null,
        },
      ]),
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );
    expect(
      atCapPlan.userPoints.find(
        (item) => item.userId === "verifier-false-at-cap",
      ),
    ).toEqual({
      userId: "verifier-false-at-cap",
      ecosystemDelta: 0,
      policingDelta: 0,
    });
  });

  it("branches on targetWasAuthentic instead of global tree authenticity", () => {
    const base = makeSnapshot({ isAuthentic: true }, []);
    const plan = planReportResolution(
      {
        ...base,
        report: {
          ...base.report,
          milestoneId: "milestone-1",
          milestoneStage: "PLANTING",
          milestoneStatus: "VERIFIED_FAKE",
        },
      },
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );
    expect(plan.treePatch).toEqual({
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
    });
  });

  it.each(["SURVIVAL_90D", "SURVIVAL_365D"] as const)(
    "preserves PLANTING authenticity and skips QUICK_PLANTING bounty rewards on AGREED + %s authentic->fake",
    (stage) => {
      const base = makeSnapshot(
        {
          isAuthentic: true,
          status: "FLAGGED",
          rewardClaimed: true,
          planterPoints: 10,
          localBountyId: "bounty-1",
          bountyMode: "QUICK_PLANTING",
          planterBountyReward: { isClaimed: false, treesPlanted: 2 },
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
            {
              stage: "SURVIVAL_90D",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
            ...(stage === "SURVIVAL_365D"
              ? [
                  {
                    stage: "SURVIVAL_365D" as const,
                    status: "VERIFIED_AUTHENTIC" as const,
                    legacyGrandfathered: false,
                  },
                ]
              : []),
          ],
        },
        [
          {
            id: "verification-true",
            verifierId: "verifier-true",
            treeIsAuthentic: true,
            rewardClaimed: true,
            verifierPoints: 10,
            bountyReward: { isClaimed: false, treesVerified: 1 },
          },
        ],
      );
      const plan = planReportResolution(
        {
          ...base,
          openEpochId: "epoch-1",
          report: {
            ...base.report,
            milestoneId: "milestone-survival",
            milestoneStage: stage,
            milestoneStatus: "VERIFIED_AUTHENTIC",
          },
        },
        "AGREED",
        "admin-1",
        NOTES,
        NOW,
      );

      expect(plan.treePatch).toEqual({ status: "ESTABLISHED" });
      expect(plan.treePatch).not.toHaveProperty("isAuthentic");
      expect(plan.treePatch).not.toHaveProperty("archivedAt");
      expect(plan.treePatch).not.toHaveProperty("rewardClaimed");
      expect(plan.bountyRewards).toEqual([]);
      expect(
        plan.epochShares.some(
          (share) =>
            share.sourceType === "POLICING_REPORT" &&
            share.userId === "reporter-1",
        ),
      ).toBe(true);
    },
  );

  it("matures to MATURED and skips QUICK_PLANTING rewards when SURVIVAL_365D flips fake->authentic", () => {
    const base = makeSnapshot(
      {
        isAuthentic: true,
        status: "FLAGGED",
        rewardClaimed: true,
        localBountyId: null,
        planterBountyReward: null,
        milestones: [
          {
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
          {
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
          {
            stage: "SURVIVAL_365D",
            status: "VERIFIED_FAKE",
            legacyGrandfathered: false,
          },
        ],
      },
      [],
    );
    const plan = planReportResolution(
      {
        ...base,
        openEpochId: "epoch-1",
        report: {
          ...base.report,
          reporterId: "planter-1",
          milestoneId: "milestone-365",
          milestoneStage: "SURVIVAL_365D",
          milestoneStatus: "VERIFIED_FAKE",
        },
      },
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );

    expect(plan.treePatch).toEqual({ status: "MATURED" });
    expect(plan.treePatch).not.toHaveProperty("isAuthentic");
    expect(plan.treePatch).not.toHaveProperty("archivedAt");
    expect(plan.treePatch).not.toHaveProperty("rewardClaimed");
    expect(plan.bountyRewards).toEqual([]);
    expect(
      plan.epochShares.some(
        (share) =>
          share.sourceType === "MILESTONE_365D" &&
          share.sourceId === "milestone-365",
      ),
    ).toBe(true);
  });

  it("skips QUICK_PLANTING bounty rewards when a fake survival milestone flips authentic", () => {
    const base = makeSnapshot(
      {
        isAuthentic: true,
        status: "FLAGGED",
        rewardClaimed: true,
        localBountyId: "bounty-1",
        bountyMode: "QUICK_PLANTING",
        planterBountyReward: { isClaimed: false, treesPlanted: 2 },
        milestones: [
          {
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
          {
            stage: "SURVIVAL_90D",
            status: "VERIFIED_FAKE",
            legacyGrandfathered: false,
          },
        ],
      },
      [],
    );
    const plan = planReportResolution(
      {
        ...base,
        report: {
          ...base.report,
          reporterId: "planter-1",
          milestoneId: "milestone-90",
          milestoneStage: "SURVIVAL_90D",
          milestoneStatus: "VERIFIED_FAKE",
        },
      },
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );
    expect(plan.treePatch).toEqual({ status: "ESTABLISHED" });
    expect(plan.bountyRewards).toEqual([]);
  });

  it.each(["SURVIVAL_90D", "SURVIVAL_365D"] as const)(
    "preserves PLANTING authenticity on DECLINED + %s VERIFIED_FAKE",
    (stage) => {
      const base = makeSnapshot(
        {
          isAuthentic: true,
          status: "FLAGGED",
          rewardClaimed: true,
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
            {
              stage: "SURVIVAL_90D",
              status: stage === "SURVIVAL_90D" ? "VERIFIED_FAKE" : "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
            {
              stage: "SURVIVAL_365D",
              status:
                stage === "SURVIVAL_365D" ? "VERIFIED_FAKE" : "AWAITING_EVIDENCE",
              legacyGrandfathered: false,
            },
          ],
        },
        [],
      );
      const plan = planReportResolution(
        {
          ...base,
          report: {
            ...base.report,
            reporterId: "planter-1",
            milestoneId: "milestone-survival",
            milestoneStage: stage,
            milestoneStatus: "VERIFIED_FAKE",
          },
        },
        "DECLINED",
        "admin-1",
        NOTES,
        NOW,
      );

      expect(plan.treePatch).toEqual({ status: "ESTABLISHED" });
      expect(plan.treePatch).not.toHaveProperty("isAuthentic");
      expect(plan.treePatch).not.toHaveProperty("archivedAt");
      expect(plan.treePatch).not.toHaveProperty("rewardClaimed");
      expect(plan.bountyRewards).toEqual([]);
    },
  );

  it("reverts FLAGGED to ESTABLISHED when SURVIVAL_365D flips authentic->fake", () => {
    const base = makeSnapshot(
      {
        isAuthentic: true,
        status: "FLAGGED",
        rewardClaimed: true,
        milestones: [
          {
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
          {
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
          {
            stage: "SURVIVAL_365D",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
        ],
      },
      [],
    );
    const plan = planReportResolution(
      {
        ...base,
        report: {
          ...base.report,
          milestoneId: "milestone-365",
          milestoneStage: "SURVIVAL_365D",
          milestoneStatus: "VERIFIED_AUTHENTIC",
        },
      },
      "AGREED",
      "admin-1",
      NOTES,
      NOW,
    );
    expect(plan.treePatch).toEqual({ status: "ESTABLISHED" });
  });
});
