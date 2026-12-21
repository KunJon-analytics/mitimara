
import { describe, expect, it } from "vitest";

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
      policingDelta: 1,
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
      {
        userId: "verifier-false",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      },
      {
        userId: "verifier-false-missing",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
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
      policingDelta: 1,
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
});
