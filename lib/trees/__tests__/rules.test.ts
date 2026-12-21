import { describe, expect, it } from "vitest";

import {
  buildTreeEventId,
  checkVerificationComplete,
  EDITABLE_TREE_STATUSES,
  evaluateTreeReportEligibility,
  formatReportResolvedNotice,
  formatTreeMaturedNotice,
  getTreeEvidenceAuthorization,
  getTreeReportAuthorization,
  isTreeVerificationEnded,
  matchesTreeCode,
  planReportResolution,
  planVerificationMaturity,
  VERIFIABLE_TREE_STATUSES,
} from "@/lib/trees/rules";
import type {
  EvidenceAuthSnapshot,
  ReportableTree,
  ReportResolutionSnapshot,
  Reporter,
  TreeFailure,
  VerificationMaturitySnapshot,
} from "@/lib/trees/types";

const PLANTER: Reporter = { id: "planter-1", policingPoints: 5 };
const VERIFIER: Reporter = { id: "verifier-1", policingPoints: 5 };
const OUTSIDER: Reporter = { id: "outsider-1", policingPoints: 5 };

function makeReportableTree(
  overrides: Partial<ReportableTree> = {},
): ReportableTree {
  return {
    isAuthentic: true,
    planter: { id: "planter-1" },
    verifications: [{ verifierId: "verifier-1" }],
    report: null,
    ...overrides,
  };
}

describe("status constants and verification end predicate", () => {
  it("exposes the editable and verifiable status lists", () => {
    expect(EDITABLE_TREE_STATUSES).toEqual(["PLANTED", "LISTED"]);
    expect(VERIFIABLE_TREE_STATUSES).toEqual(["LISTED", "VERIFYING"]);
  });

  it("treats VERIFIED, PLANTERS_PAID, VERIFIERS_PAID, and MATURED as ended", () => {
    for (const status of [
      "VERIFIED",
      "PLANTERS_PAID",
      "VERIFIERS_PAID",
      "MATURED",
    ] as const) {
      expect(isTreeVerificationEnded(status)).toBe(true);
    }
  });

  it("treats earlier statuses as not ended", () => {
    for (const status of ["PLANTED", "LISTED", "VERIFYING"] as const) {
      expect(isTreeVerificationEnded(status)).toBe(false);
    }
  });
});

describe("checkVerificationComplete", () => {
  it("never mutates the existing submissions array", () => {
    const submissions = Object.freeze([true]) as readonly boolean[];

    expect(() => checkVerificationComplete(submissions, false)).not.toThrow();
    expect(() => checkVerificationComplete(submissions, true)).not.toThrow();
    expect(submissions).toEqual([true]);
  });

  describe("default max = 3", () => {
    it("completes authentic on a second matching true vote", () => {
      expect(checkVerificationComplete([true], true)).toEqual({
        status: "complete",
        result: true,
      });
    });

    it("completes fake on a second matching false vote", () => {
      expect(checkVerificationComplete([false], false)).toEqual({
        status: "complete",
        result: false,
      });
    });

    it("keeps a 1-1 tie incomplete when new vote is false", () => {
      expect(checkVerificationComplete([true], false)).toEqual({
        status: "incomplete",
      });
    });

    it("keeps a 1-1 tie incomplete when new vote is true", () => {
      expect(checkVerificationComplete([false], true)).toEqual({
        status: "incomplete",
      });
    });

    it("completes authentic when a third vote breaks the tie to true", () => {
      expect(checkVerificationComplete([true, false], true)).toEqual({
        status: "complete",
        result: true,
      });
    });

    it("completes fake when a third vote breaks the tie to false", () => {
      expect(checkVerificationComplete([true, false], false)).toEqual({
        status: "complete",
        result: false,
      });
    });
  });

  describe("custom VerificationPolicy", () => {
    it("requires 3 matching votes under maxVerifications = 4", () => {
      expect(
        checkVerificationComplete([true], true, { maxVerifications: 4 }),
      ).toEqual({ status: "incomplete" });
      expect(
        checkVerificationComplete([true, false, true], false, {
          maxVerifications: 4,
        }),
      ).toEqual({ status: "incomplete" });
      expect(
        checkVerificationComplete([true, false, true], true, {
          maxVerifications: 4,
        }),
      ).toEqual({ status: "complete", result: true });
    });

    it("keeps concurrent overflow 2-2 tie incomplete under default max = 3", () => {
      expect(checkVerificationComplete([true, true, false], false)).toEqual({
        status: "incomplete",
      });
    });

    it("rejects invalid maxVerifications with RangeError", () => {
      expect(() =>
        checkVerificationComplete([], true, { maxVerifications: 0 }),
      ).toThrow(RangeError);
    });
  });
});

describe("matchesTreeCode", () => {
  const UUID = "123e4567-e89b-12d3-a456-426614174abc";
  const SUFFIX = "174abc";

  it("accepts a trimmed exact six-character suffix in any case", () => {
    expect(matchesTreeCode(UUID, SUFFIX)).toBe(true);
    expect(matchesTreeCode(UUID, SUFFIX.toUpperCase())).toBe(true);
    expect(matchesTreeCode(UUID, `  ${SUFFIX}  `)).toBe(true);
    expect(matchesTreeCode(UUID.toUpperCase(), ` ${SUFFIX} `)).toBe(true);
  });

  it("accepts the full UUID in any case", () => {
    expect(matchesTreeCode(UUID, UUID)).toBe(true);
    expect(matchesTreeCode(UUID, UUID.toUpperCase())).toBe(true);
    expect(matchesTreeCode(UUID, ` ${UUID.toUpperCase()} `)).toBe(true);
  });

  it("rejects empty, whitespace-only, 1-5 char suffixes, 7-char partials, and wrong chars", () => {
    expect(matchesTreeCode(UUID, "")).toBe(false);
    expect(matchesTreeCode(UUID, "   ")).toBe(false);
    expect(matchesTreeCode(UUID, "a")).toBe(false);
    expect(matchesTreeCode(UUID, "abc")).toBe(false);
    expect(matchesTreeCode(UUID, "4abc")).toBe(false);
    expect(matchesTreeCode(UUID, "74abc")).toBe(false);
    expect(matchesTreeCode(UUID, "6174abc")).toBe(false);
    expect(matchesTreeCode(UUID, UUID.slice(-7))).toBe(false);
    expect(matchesTreeCode(UUID, "174abd")).toBe(false);
    expect(matchesTreeCode("", SUFFIX)).toBe(false);
  });
});

describe("getTreeEvidenceAuthorization", () => {
  const snapshot: EvidenceAuthSnapshot = {
    treeId: "tree-1",
    planterId: "planter-1",
    status: "PLANTED",
    archivedAt: null,
    mediaCount: 0,
  };

  it("rejects a missing tree with 404 not_found", () => {
    expect(getTreeEvidenceAuthorization(null, "planter-1")).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("rejects a non-planter with 403 forbidden before editability checks", () => {
    const result = getTreeEvidenceAuthorization(
      { ...snapshot, archivedAt: new Date(), mediaCount: 2 },
      "outsider-1",
    );
    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
  });

  it("rejects archived trees with 409 tree_not_editable", () => {
    expect(
      getTreeEvidenceAuthorization(
        { ...snapshot, archivedAt: new Date() },
        "planter-1",
      ),
    ).toMatchObject({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
    });
  });

  it("rejects VERIFYING trees with 409 tree_not_editable", () => {
    for (const status of [
      "VERIFYING",
      "VERIFIED",
      "PLANTERS_PAID",
      "VERIFIERS_PAID",
      "MATURED",
    ] as const) {
      expect(
        getTreeEvidenceAuthorization(
          { ...snapshot, status },
          "planter-1",
        ),
      ).toMatchObject({
        ok: false,
        failure: "tree_not_editable",
        status: 409,
      });
    }
  });

  it("rejects mediaCount >= 2 with 409 max_evidence_reached", () => {
    expect(
      getTreeEvidenceAuthorization({ ...snapshot, mediaCount: 2 }, "planter-1"),
    ).toMatchObject({
      ok: false,
      failure: "max_evidence_reached",
      status: 409,
    });
    expect(
      getTreeEvidenceAuthorization({ ...snapshot, mediaCount: 3 }, "planter-1"),
    ).toMatchObject({
      ok: false,
      failure: "max_evidence_reached",
      status: 409,
    });
  });

  it("allows PLANTED and LISTED trees with fewer than 2 evidence items", () => {
    for (const status of ["PLANTED", "LISTED"] as const) {
      for (const mediaCount of [0, 1]) {
        expect(
          getTreeEvidenceAuthorization(
            { ...snapshot, status, mediaCount },
            "planter-1",
          ),
        ).toEqual({ ok: true, treeId: "tree-1" });
      }
    }
  });
});

describe("getTreeReportAuthorization precedence", () => {
  it("denies a missing tree before checking the user", () => {
    expect(getTreeReportAuthorization(null, null)).toEqual({
      canReport: false,
      reason: "Tree not found",
    });
  });

  it("denies an already reported tree before checking the user", () => {
    expect(
      getTreeReportAuthorization(
        makeReportableTree({ report: { id: "report-1" } }),
        null,
      ),
    ).toEqual({
      canReport: false,
      reason: "This tree has already been reported",
    });
  });

  it("denies a missing user before checking policing points", () => {
    expect(getTreeReportAuthorization(makeReportableTree(), null)).toEqual({
      canReport: false,
      reason: "User not found",
    });
  });

  it("denies a user with insufficient policing points", () => {
    expect(
      getTreeReportAuthorization(makeReportableTree(), {
        id: "outsider-1",
        policingPoints: 0,
      }),
    ).toEqual({
      canReport: false,
      reason: "You don't have enough policing points (minimum 1 required)",
    });
  });
});

describe("getTreeReportAuthorization authentic trees", () => {
  it("denies the planter", () => {
    expect(getTreeReportAuthorization(makeReportableTree(), PLANTER)).toEqual({
      canReport: false,
      reason: "You cannot report a tree you planted or verified",
    });
  });

  it("denies a verifier", () => {
    expect(getTreeReportAuthorization(makeReportableTree(), VERIFIER)).toEqual({
      canReport: false,
      reason: "You cannot report a tree you planted or verified",
    });
  });

  it("allows an unrelated user", () => {
    expect(getTreeReportAuthorization(makeReportableTree(), OUTSIDER)).toEqual({
      canReport: true,
      reason: null,
    });
  });
});

describe("getTreeReportAuthorization fake trees", () => {
  it("allows the planter to contest", () => {
    expect(
      getTreeReportAuthorization(
        makeReportableTree({ isAuthentic: false }),
        PLANTER,
      ),
    ).toEqual({
      canReport: true,
      reason: null,
    });
  });

  it("denies a verifier", () => {
    expect(
      getTreeReportAuthorization(
        makeReportableTree({ isAuthentic: false }),
        VERIFIER,
      ),
    ).toEqual({
      canReport: false,
      reason: "Only the tree planter can contest a tree marked as fake",
    });
  });

  it("denies an unrelated user", () => {
    expect(
      getTreeReportAuthorization(
        makeReportableTree({ isAuthentic: false }),
        OUTSIDER,
      ),
    ).toEqual({
      canReport: false,
      reason: "Only the tree planter can contest a tree marked as fake",
    });
  });
});

describe("evaluateTreeReportEligibility", () => {
  it("rejects a missing tree with a typed 404 failure", () => {
    const result = evaluateTreeReportEligibility(null, OUTSIDER);
    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("rejects non-MATURED trees with a typed failure", () => {
    const result = evaluateTreeReportEligibility(
      { ...makeReportableTree(), status: "LISTED" },
      OUTSIDER,
    );
    expect(result).toEqual({
      ok: false,
      failure: "forbidden",
      status: 403,
      message: "Only matured trees can be reported",
    } satisfies TreeFailure);
  });

  it("rejects archived trees with a typed failure", () => {
    const result = evaluateTreeReportEligibility(
      {
        ...makeReportableTree(),
        status: "MATURED",
        archivedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
      OUTSIDER,
    );
    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("accepts a matured authentic tree reported by an outsider", () => {
    expect(
      evaluateTreeReportEligibility(
        { ...makeReportableTree(), status: "MATURED", archivedAt: null },
        OUTSIDER,
      ),
    ).toEqual({ ok: true, kind: "outsider_report" });
  });

  it("accepts a matured fake tree contested by its planter", () => {
    expect(
      evaluateTreeReportEligibility(
        {
          ...makeReportableTree({ isAuthentic: false }),
          status: "MATURED",
          archivedAt: null,
        },
        PLANTER,
      ),
    ).toEqual({ ok: true, kind: "planter_contest" });
  });

  it("propagates authorization denials with typed failures and exact copy", () => {
    expect(
      evaluateTreeReportEligibility(
        {
          ...makeReportableTree(),
          status: "MATURED",
          archivedAt: null,
          report: { id: "report-1" },
        },
        OUTSIDER,
      ),
    ).toEqual({
      ok: false,
      failure: "already_reported",
      status: 409,
      message: "This tree has already been reported",
    } satisfies TreeFailure);

    expect(
      evaluateTreeReportEligibility(
        { ...makeReportableTree(), status: "MATURED", archivedAt: null },
        { id: "outsider-1", policingPoints: 0 },
      ),
    ).toEqual({
      ok: false,
      failure: "insufficient_policing_points",
      status: 400,
      message: "You don't have enough policing points (minimum 1 required)",
    } satisfies TreeFailure);

    expect(
      evaluateTreeReportEligibility(
        { ...makeReportableTree(), status: "MATURED", archivedAt: null },
        VERIFIER,
      ),
    ).toEqual({
      ok: false,
      failure: "forbidden",
      status: 403,
      message: "You cannot report a tree you planted or verified",
    } satisfies TreeFailure);
  });
});

describe("planVerificationMaturity", () => {
  function makeSnapshot(
    overrides: Partial<VerificationMaturitySnapshot["tree"]> = {},
    verifications: VerificationMaturitySnapshot["verifications"] = [],
  ): VerificationMaturitySnapshot {
    return {
      tree: {
        id: "tree-1",
        status: "VERIFIED",
        isAuthentic: true,
        planterId: "planter-1",
        localBountyId: "bounty-1",
        rewardClaimed: false,
        mediaEvidence: [],
        planterBountyReward: { isClaimed: false, treesPlanted: 0 },
        ...overrides,
      },
      verifications,
    };
  }

  it("returns null when the tree is not VERIFIED", () => {
    expect(
      planVerificationMaturity(makeSnapshot({ status: "VERIFYING" })),
    ).toBeNull();
    expect(
      planVerificationMaturity(makeSnapshot({ status: "MATURED" })),
    ).toBeNull();
  });

  it("credits an authentic planter and winning verifiers with bounty guards", () => {
    const plan = planVerificationMaturity(
      makeSnapshot({}, [
        {
          id: "verification-1",
          verifierId: "verifier-1",
          treeIsAuthentic: true,
          rewardClaimed: false,
          bountyReward: { isClaimed: false, treesVerified: 0 },
        },
        {
          id: "verification-2",
          verifierId: "verifier-2",
          treeIsAuthentic: true,
          rewardClaimed: false,
          bountyReward: { isClaimed: true, treesVerified: 2 },
        },
        {
          id: "verification-3",
          verifierId: "verifier-3",
          treeIsAuthentic: false,
          rewardClaimed: false,
          bountyReward: null,
        },
      ]),
    );

    expect(plan).not.toBeNull();
    expect(plan!.treeId).toBe("tree-1");
    expect(plan!.status).toBe("MATURED");
    expect(plan!.treeRewardClaimed).toBe(true);

    expect(plan!.userPoints).toEqual([
      { userId: "planter-1", ecosystemDelta: 30, policingDelta: 0 },
      { userId: "verifier-1", ecosystemDelta: 6, policingDelta: 0 },
      { userId: "verifier-2", ecosystemDelta: 6, policingDelta: 0 },
    ]);
    expect(plan!.verifierRewards).toEqual([
      {
        verificationId: "verification-1",
        verifierId: "verifier-1",
        rewardClaimed: true,
      },
      {
        verificationId: "verification-2",
        verifierId: "verifier-2",
        rewardClaimed: true,
      },
    ]);
    expect(plan!.bountyRewards).toEqual([
      {
        userId: "planter-1",
        localBountyId: "bounty-1",
        field: "treesPlanted",
        delta: 1,
        createIfMissing: true,
      },
      {
        userId: "verifier-1",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      },
    ]);
  });

  it("skips planter rewards for a fake tree and rewards only false verifiers", () => {
    const plan = planVerificationMaturity(
      makeSnapshot(
        {
          isAuthentic: false,
          planterBountyReward: { isClaimed: false, treesPlanted: 1 },
        },
        [
          {
            id: "verification-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            rewardClaimed: false,
            bountyReward: { isClaimed: false, treesVerified: 1 },
          },
          {
            id: "verification-2",
            verifierId: "verifier-2",
            treeIsAuthentic: false,
            rewardClaimed: false,
            bountyReward: null,
          },
        ],
      ),
    );

    expect(plan).not.toBeNull();
    expect(plan!.treeRewardClaimed).toBe(false);
    expect(plan!.userPoints).toEqual([
      { userId: "verifier-2", ecosystemDelta: 6, policingDelta: 0 },
    ]);
    expect(plan!.verifierRewards).toEqual([
      {
        verificationId: "verification-2",
        verifierId: "verifier-2",
        rewardClaimed: true,
      },
    ]);
    expect(plan!.bountyRewards).toEqual([
      {
        userId: "verifier-2",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      },
    ]);
  });

  it("skips planter bounty when the planter reward is already claimed", () => {
    const plan = planVerificationMaturity(
      makeSnapshot({
        planterBountyReward: { isClaimed: true, treesPlanted: 3 },
      }),
    );
    expect(plan!.bountyRewards).toEqual([]);
  });

  it("produces no bounty adjustments without a local bounty", () => {
    const plan = planVerificationMaturity(
      makeSnapshot(
        { localBountyId: null },
        [
          {
            id: "verification-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            rewardClaimed: false,
            bountyReward: null,
          },
        ],
      ),
    );
    expect(plan!.bountyRewards).toEqual([]);
  });
});

describe("planReportResolution", () => {
  const NOW = new Date("2026-12-21T12:00:00.000Z");
  const NOTES = "Reviewed the evidence and community reports.";

  function makeSnapshot(
    treeOverrides: Partial<ReportResolutionSnapshot["tree"]> = {},
    verifications: ReportResolutionSnapshot["verifications"] = [],
  ): ReportResolutionSnapshot {
    return {
      report: {
        id: "report-1",
        status: "PENDING",
        reporterId: "reporter-1",
        reporterPolicingPoints: 1,
      },
      tree: {
        id: "tree-1",
        isAuthentic: true,
        archivedAt: null,
        planterId: "planter-1",
        planterPoints: 10,
        localBountyId: "bounty-1",
        rewardClaimed: true,
        planterBountyReward: { isClaimed: false, treesPlanted: 1 },
        ...treeOverrides,
      },
      verifications,
    };
  }

  const VERIFICATIONS: ReportResolutionSnapshot["verifications"] = [
    {
      id: "verification-true",
      verifierId: "verifier-true",
      treeIsAuthentic: true,
      rewardClaimed: true,
      verifierPoints: 12,
      bountyReward: { isClaimed: false, treesVerified: 1 },
    },
    {
      id: "verification-false",
      verifierId: "verifier-false",
      treeIsAuthentic: false,
      rewardClaimed: false,
      verifierPoints: 2,
      bountyReward: { isClaimed: false, treesVerified: 1 },
    },
    {
      id: "verification-false-missing",
      verifierId: "verifier-false-missing",
      treeIsAuthentic: false,
      rewardClaimed: false,
      verifierPoints: 5,
      bountyReward: null,
    },
    {
      id: "verification-false-claimed",
      verifierId: "verifier-false-claimed",
      treeIsAuthentic: false,
      rewardClaimed: false,
      verifierPoints: 5,
      bountyReward: { isClaimed: true, treesVerified: 2 },
    },
  ];

  function byUser(
    adjustments: readonly { userId: string }[],
  ): Record<string, { userId: string }> {
    return Object.fromEntries(adjustments.map((item) => [item.userId, item]));
  }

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

describe("buildTreeEventId", () => {
  const t1 = new Date("2026-12-21T10:00:00.000Z");
  const t2 = new Date("2026-12-21T10:00:01.000Z");

  it("changes infoUpdated IDs for distinct updatedAt timestamps", () => {
    expect(buildTreeEventId.infoUpdated("tree-1", t1)).not.toBe(
      buildTreeEventId.infoUpdated("tree-1", t2),
    );
    expect(buildTreeEventId.infoUpdated("tree-1", t1)).toBe(
      buildTreeEventId.infoUpdated("tree-1", new Date(t1.getTime())),
    );
  });

  it("is deterministic across all event and Telegram IDs", () => {
    const ids = {
      treePlanted: () => buildTreeEventId.treePlanted("tree-1"),
      infoUpdated: () => buildTreeEventId.infoUpdated("tree-1", t1),
      evidenceAdded: () => buildTreeEventId.evidenceAdded("evidence-1"),
      verificationAdded: () =>
        buildTreeEventId.verificationAdded("verification-1"),
      verificationCompleted: () =>
        buildTreeEventId.verificationCompleted("tree-1"),
      treeReported: () => buildTreeEventId.treeReported("report-1"),
      reportResolved: () => buildTreeEventId.reportResolved("report-1"),
      deleteCloudinary: () => buildTreeEventId.deleteCloudinary("handle-1"),
      deleteUploadthing: () => buildTreeEventId.deleteUploadthing("handle-2"),
      tgTreePlanted: () => buildTreeEventId.tgTreePlanted("tree-1"),
      tgTreeInfoUpdated: () => buildTreeEventId.tgTreeInfoUpdated("tree-1", t1),
      tgEvidenceAdded: () => buildTreeEventId.tgEvidenceAdded("evidence-1"),
      tgVerificationAdded: () =>
        buildTreeEventId.tgVerificationAdded("verification-1"),
      tgTreeMatured: () => buildTreeEventId.tgTreeMatured("tree-1"),
      tgTreeReported: () => buildTreeEventId.tgTreeReported("report-1"),
      tgReportResolved: () => buildTreeEventId.tgReportResolved("report-1"),
    };

    for (const buildId of Object.values(ids)) {
      const first = buildId();
      expect(typeof first).toBe("string");
      expect(first.length).toBeGreaterThan(0);
      expect(buildId()).toBe(first);
    }
  });
});

describe("Telegram HTML formatters", () => {
  const config = { appUrl: "https://example.com/", siteName: "MitiMara" };

  it("renders formatReportResolvedNotice with the pre-resolution verdict for all 4 combinations", () => {
    const base = {
      reportId: "report-123456",
      treeId: "tree-abcdef",
      resolver: "admin-1",
      notes: "Checked all evidence carefully.",
    };

    const agreedReal = formatReportResolvedNotice(
      { ...base, resolution: "AGREED", treeWasAuthentic: true },
      config,
    );
    expect(agreedReal).toContain("❌");
    expect(agreedReal).toContain("REPORT RESOLUTION");
    expect(agreedReal).toContain(
      "Tree marked as FAKE. Reporter +2 policing points. Planter -30.00 points. Verifiers adjusted.",
    );
    expect(agreedReal).toContain("https://example.com/app/reports/report-123456");
    expect(agreedReal).toContain("https://example.com/app/tree/tree-abcdef");
    expect(agreedReal).toContain("AGREED");
    expect(agreedReal).toContain("admin-1");

    const agreedFake = formatReportResolvedNotice(
      { ...base, resolution: "AGREED", treeWasAuthentic: false },
      config,
    );
    expect(agreedFake).toContain("✅");
    expect(agreedFake).toContain(
      "Tree restored as REAL. Planter +30.00 points. Verifiers adjusted.",
    );

    const declinedReal = formatReportResolvedNotice(
      { ...base, resolution: "DECLINED", treeWasAuthentic: true },
      config,
    );
    expect(declinedReal).toContain("✅");
    expect(declinedReal).toContain("Tree remains REAL. No point changes.");
    expect(declinedReal).toContain("DECLINED");

    const declinedFake = formatReportResolvedNotice(
      { ...base, resolution: "DECLINED", treeWasAuthentic: false },
      config,
    );
    expect(declinedFake).toContain("🗑️");
    expect(declinedFake).toContain("Fake tree archived. No point changes.");
  });

  it("truncates long report resolution notes to 100 characters", () => {
    const notes = "x".repeat(120);
    const message = formatReportResolvedNotice(
      {
        reportId: "report-123456",
        treeId: "tree-abcdef",
        resolution: "DECLINED",
        resolver: "admin-1",
        notes,
        treeWasAuthentic: true,
      },
      config,
    );
    expect(message).toContain(`${"x".repeat(100)}...`);
    expect(message).not.toContain("x".repeat(101));
  });

  it("renders formatTreeMaturedNotice with evidence links and report URL only for authentic trees", () => {
    const authentic = formatTreeMaturedNotice(
      {
        treeId: "tree-1",
        isAuthentic: true,
        mediaEvidence: [
          { url: "https://cdn.example.com/one.jpg", type: "IMAGE" },
          { url: "https://cdn.example.com/two.jpg", type: "IMAGE" },
        ],
      },
      config,
    );
    expect(authentic).toContain("https://example.com/app/tree/tree-1");
    expect(authentic).toContain("<i>REAL</i>");
    expect(authentic).toContain(
      "<a href='https://cdn.example.com/one.jpg'>Evidence 1</a>",
    );
    expect(authentic).toContain(
      "<a href='https://cdn.example.com/two.jpg'>Evidence 2</a>",
    );
    expect(authentic).toContain(
      "https://example.com/app/tree/tree-1/report",
    );

    const fake = formatTreeMaturedNotice(
      {
        treeId: "tree-1",
        isAuthentic: false,
        mediaEvidence: [
          { url: "https://cdn.example.com/one.jpg", type: "IMAGE" },
        ],
      },
      config,
    );
    expect(fake).toContain("<i>FAKE</i>");
    expect(fake).not.toContain("https://cdn.example.com/one.jpg");
    expect(fake).not.toContain("/report");
  });
});
