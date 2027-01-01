import { describe, expect, it } from "vitest";

import {
  AI_SCREEN_RETRY_BACKOFF_MINUTES,
  buildTreeEventId,
  checkMilestoneQuorum,
  checkPhysicalProximity,
  clampTrustScore,
  computeEffectiveStake,
  computeSurvivalWindow,
  computeTrustTier,
  evaluateCollusionGuards,
  evaluateDisputePanelVote,
  evaluateHoneypotOutcome,
  evaluateTreeReportEligibility,
  getAiScreenRetryDelayMs,
  getDailyPlantCap,
  planR1MilestoneSettlement,
  resolveMaxPhysicalVerifyMeters,
} from "@/lib/trees/rules";
import type {
  Coords,
  MilestoneSettlementSnapshot,
  TrustTier,
} from "@/lib/trees/types";

const NOW = new Date("2026-12-27T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

function daysBefore(days: number, from: Date = NOW): Date {
  return new Date(from.getTime() - days * DAY_MS);
}

function latOffsetMeters(meters: number): number {
  return (meters / 1000 / 6371) * (180 / Math.PI);
}

describe("AI screening retry schedule", () => {
  it("uses only 2-minute and 5-minute backoff before escalating the 3rd failure", () => {
    expect([...AI_SCREEN_RETRY_BACKOFF_MINUTES]).toEqual([2, 5]);
    expect(getAiScreenRetryDelayMs(1, 3)).toBe(2 * 60 * 1000);
    expect(getAiScreenRetryDelayMs(2, 3)).toBe(5 * 60 * 1000);
    expect(getAiScreenRetryDelayMs(3, 3)).toBeNull();
  });
});

describe("clampTrustScore", () => {
  it("clamps finite scores into 0..100 and falls back to the default for non-finite input", () => {
    expect(clampTrustScore(-10)).toBe(0);
    expect(clampTrustScore(0)).toBe(0);
    expect(clampTrustScore(40)).toBe(40);
    expect(clampTrustScore(100)).toBe(100);
    expect(clampTrustScore(140)).toBe(100);
    expect(clampTrustScore(Number.NaN)).toBe(40);
    expect(clampTrustScore(Number.POSITIVE_INFINITY)).toBe(40);
  });
});

describe("computeTrustTier", () => {
  const base = {
    accountCreatedAt: daysBefore(365),
    stewardSuspendedUntil: null,
    now: NOW,
  };

  it("maps score bands to RESTRICTED, SEEDLING, PLANTER, STEWARD, and GUARDIAN", () => {
    expect(
      computeTrustTier({
        ...base,
        trustScore: 0,
        accurateVerifications: 0,
        totalVerifications: 0,
        verifiedTrees: 0,
      }),
    ).toBe<TrustTier>("RESTRICTED");
    expect(
      computeTrustTier({
        ...base,
        trustScore: 24,
        accurateVerifications: 0,
        totalVerifications: 0,
        verifiedTrees: 0,
      }),
    ).toBe("RESTRICTED");
    expect(
      computeTrustTier({
        ...base,
        trustScore: 25,
        accurateVerifications: 0,
        totalVerifications: 0,
        verifiedTrees: 0,
      }),
    ).toBe("SEEDLING");
    expect(
      computeTrustTier({
        ...base,
        trustScore: 49,
        accurateVerifications: 0,
        totalVerifications: 0,
        verifiedTrees: 0,
      }),
    ).toBe("SEEDLING");
    expect(
      computeTrustTier({
        ...base,
        trustScore: 50,
        accurateVerifications: 0,
        totalVerifications: 0,
        verifiedTrees: 0,
      }),
    ).toBe("PLANTER");
    expect(
      computeTrustTier({
        ...base,
        trustScore: 74,
        accurateVerifications: 0,
        totalVerifications: 0,
        verifiedTrees: 0,
      }),
    ).toBe("PLANTER");
  });

  it("grants STEWARD with >=5 accurate verifications, >=85% accuracy, >=14d age, and no suspension", () => {
    expect(
      computeTrustTier({
        trustScore: 75,
        accurateVerifications: 5,
        totalVerifications: 5,
        verifiedTrees: 0,
        accountCreatedAt: daysBefore(14),
        stewardSuspendedUntil: null,
        now: NOW,
      }),
    ).toBe("STEWARD");
  });

  it("grants STEWARD via >=3 verified trees when totalVerifications is 0", () => {
    expect(
      computeTrustTier({
        trustScore: 80,
        accurateVerifications: 0,
        totalVerifications: 0,
        verifiedTrees: 3,
        accountCreatedAt: daysBefore(14),
        stewardSuspendedUntil: null,
        now: NOW,
      }),
    ).toBe("STEWARD");
  });

  it("demotes STEWARD candidates that fail accuracy, age, verification-count, or suspension gates", () => {
    const candidate = {
      trustScore: 80,
      accurateVerifications: 5,
      totalVerifications: 5,
      verifiedTrees: 0,
      accountCreatedAt: daysBefore(14),
      stewardSuspendedUntil: null as Date | null,
      now: NOW,
    };

    // 4/5 = 80% < 85%
    expect(
      computeTrustTier({
        ...candidate,
        accurateVerifications: 4,
        totalVerifications: 5,
      }),
    ).toBe("PLANTER");

    // 13d < 14d
    expect(
      computeTrustTier({ ...candidate, accountCreatedAt: daysBefore(13) }),
    ).toBe("PLANTER");

    // neither >=5 accurate nor >=3 verified trees
    expect(
      computeTrustTier({
        ...candidate,
        accurateVerifications: 4,
        totalVerifications: 5,
        verifiedTrees: 2,
      }),
    ).toBe("PLANTER");

    // active suspension demotes below score 75 even with otherwise good history
    expect(
      computeTrustTier({
        ...candidate,
        stewardSuspendedUntil: new Date(NOW.getTime() + DAY_MS),
      }),
    ).toBe("PLANTER");
  });

  it("grants GUARDIAN at score >=90 with >=15 accurate verifications, >=92% accuracy, >=30d age, and no suspension", () => {
    expect(
      computeTrustTier({
        trustScore: 95,
        accurateVerifications: 15,
        totalVerifications: 16,
        verifiedTrees: 0,
        accountCreatedAt: daysBefore(30),
        stewardSuspendedUntil: null,
        now: NOW,
      }),
    ).toBe("GUARDIAN");
    expect(
      computeTrustTier({
        trustScore: 90,
        accurateVerifications: 15,
        totalVerifications: 15,
        verifiedTrees: 0,
        accountCreatedAt: daysBefore(45),
        stewardSuspendedUntil: null,
        now: NOW,
      }),
    ).toBe("GUARDIAN");
  });

  it("falls back to STEWARD when a high-score user fails GUARDIAN gates but passes STEWARD gates", () => {
    expect(
      computeTrustTier({
        trustScore: 92,
        accurateVerifications: 14,
        totalVerifications: 15,
        verifiedTrees: 0,
        accountCreatedAt: daysBefore(40),
        stewardSuspendedUntil: null,
        now: NOW,
      }),
    ).toBe("STEWARD");
    expect(
      computeTrustTier({
        trustScore: 95,
        accurateVerifications: 15,
        totalVerifications: 17, // 88.2% < 92%
        verifiedTrees: 0,
        accountCreatedAt: daysBefore(40),
        stewardSuspendedUntil: null,
        now: NOW,
      }),
    ).toBe("STEWARD");
    expect(
      computeTrustTier({
        trustScore: 95,
        accurateVerifications: 15,
        totalVerifications: 15,
        verifiedTrees: 0,
        accountCreatedAt: daysBefore(29),
        stewardSuspendedUntil: null,
        now: NOW,
      }),
    ).toBe("STEWARD");
  });

  it("demotes a suspended GUARDIAN all the way to PLANTER", () => {
    expect(
      computeTrustTier({
        trustScore: 95,
        accurateVerifications: 20,
        totalVerifications: 20,
        verifiedTrees: 5,
        accountCreatedAt: daysBefore(400),
        stewardSuspendedUntil: new Date(NOW.getTime() + DAY_MS),
        now: NOW,
      }),
    ).toBe("PLANTER");
  });

  it("treats a suspension expiring at now as inactive", () => {
    expect(
      computeTrustTier({
        trustScore: 95,
        accurateVerifications: 20,
        totalVerifications: 20,
        verifiedTrees: 5,
        accountCreatedAt: daysBefore(400),
        stewardSuspendedUntil: NOW,
        now: NOW,
      }),
    ).toBe("GUARDIAN");
  });
});

describe("computeEffectiveStake and getDailyPlantCap", () => {
  it("returns 0 for zero base stake and scales with min 1", () => {
    for (const tier of [
      "RESTRICTED",
      "SEEDLING",
      "PLANTER",
      "STEWARD",
      "GUARDIAN",
    ] as const) {
      expect(computeEffectiveStake(0, tier)).toBe(0);
    }
    expect(computeEffectiveStake(5, "RESTRICTED")).toBe(10);
    expect(computeEffectiveStake(5, "SEEDLING")).toBe(5);
    expect(computeEffectiveStake(5, "PLANTER")).toBe(5);
    expect(computeEffectiveStake(5, "STEWARD")).toBe(3);
    expect(computeEffectiveStake(5, "GUARDIAN")).toBe(2);
    expect(computeEffectiveStake(3, "STEWARD")).toBe(2);
    expect(computeEffectiveStake(3, "GUARDIAN")).toBe(1);
    expect(computeEffectiveStake(2, "GUARDIAN")).toBe(1);
  });

  it("exposes the configured daily plant caps", () => {
    expect(getDailyPlantCap("RESTRICTED")).toBe(1);
    expect(getDailyPlantCap("SEEDLING")).toBe(3);
    expect(getDailyPlantCap("PLANTER")).toBe(5);
    expect(getDailyPlantCap("STEWARD")).toBe(10);
    expect(getDailyPlantCap("GUARDIAN")).toBe(20);
  });
});

describe("evaluateHoneypotOutcome", () => {
  it("rewards a pass with +3, clamped score, stake refund, and no suspension", () => {
    expect(
      evaluateHoneypotOutcome({
        passed: true,
        currentScore: 40,
        recentFails30d: 3,
        now: NOW,
      }),
    ).toEqual({
      trustDelta: 3,
      nextScore: 43,
      suspendUntil: null,
      refundStake: true,
    });
    expect(
      evaluateHoneypotOutcome({
        passed: true,
        currentScore: 99,
        recentFails30d: 0,
        now: NOW,
      }).nextScore,
    ).toBe(100);
  });

  it("applies -15 and no suspension on the first fail in 30d", () => {
    expect(
      evaluateHoneypotOutcome({
        passed: false,
        currentScore: 40,
        recentFails30d: 0,
        now: NOW,
      }),
    ).toEqual({
      trustDelta: -15,
      nextScore: 25,
      suspendUntil: null,
      refundStake: false,
    });
  });

  it("suspends for 30 days on the second fail in 30d", () => {
    const outcome = evaluateHoneypotOutcome({
      passed: false,
      currentScore: 40,
      recentFails30d: 1,
      now: NOW,
    });
    expect(outcome).toEqual({
      trustDelta: -15,
      nextScore: 25,
      suspendUntil: new Date(NOW.getTime() + 30 * DAY_MS),
      refundStake: false,
    });
  });

  it("clamps the score at 0 on failure", () => {
    expect(
      evaluateHoneypotOutcome({
        passed: false,
        currentScore: 5,
        recentFails30d: 0,
        now: NOW,
      }).nextScore,
    ).toBe(0);
  });
});

describe("checkPhysicalProximity", () => {
  const tree: Coords = { latitude: 0, longitude: 0 };

  it("uses the 50 m standard gate at 49.9 m / 50.1 m with 8 m GPS accuracy", () => {
    const pass = checkPhysicalProximity(
      tree,
      { latitude: latOffsetMeters(49.9), longitude: 0 },
      { gpsAccuracyMeters: 8 },
    );
    expect(pass).toMatchObject({
      ok: true,
      appliedMaxDistanceMeters: 50,
    });
    if (pass.ok) {
      expect(pass.distanceMeters).toBeCloseTo(49.9, 4);
    }

    const fail = checkPhysicalProximity(
      tree,
      { latitude: latOffsetMeters(50.1), longitude: 0 },
      { gpsAccuracyMeters: 8 },
    );
    expect(fail).toMatchObject({
      ok: false,
      failure: "outside_physical_radius",
      appliedMaxDistanceMeters: 50,
    });
  });

  it("adapts the gate to 100 m only when finite gpsAccuracyMeters > 25", () => {
    const pass = checkPhysicalProximity(
      tree,
      { latitude: latOffsetMeters(75), longitude: 0 },
      { gpsAccuracyMeters: 35 },
    );
    expect(pass).toMatchObject({
      ok: true,
      appliedMaxDistanceMeters: 100,
    });

    for (const gpsAccuracyMeters of [8, null, undefined, 25, Number.NaN, Number.POSITIVE_INFINITY]) {
      const fail = checkPhysicalProximity(
        tree,
        { latitude: latOffsetMeters(75), longitude: 0 },
        { gpsAccuracyMeters },
      );
      expect(fail).toMatchObject({
        ok: false,
        failure: "outside_physical_radius",
        appliedMaxDistanceMeters: 50,
      });
    }

    const stillOutside = checkPhysicalProximity(
      tree,
      { latitude: latOffsetMeters(100.1), longitude: 0 },
      { gpsAccuracyMeters: 40 },
    );
    expect(stillOutside).toMatchObject({
      ok: false,
      failure: "outside_physical_radius",
      appliedMaxDistanceMeters: 100,
    });
  });

  it("respects an explicit numeric maxMeters and zero-distance matches", () => {
    expect(checkPhysicalProximity(tree, tree)).toMatchObject({
      ok: true,
      appliedMaxDistanceMeters: 50,
    });
    expect(
      checkPhysicalProximity(
        tree,
        { latitude: latOffsetMeters(60), longitude: 0 },
        50,
      ),
    ).toMatchObject({
      ok: false,
      failure: "outside_physical_radius",
      appliedMaxDistanceMeters: 50,
    });
    expect(
      checkPhysicalProximity(
        tree,
        { latitude: latOffsetMeters(60), longitude: 0 },
        70,
      ),
    ).toMatchObject({
      ok: true,
      appliedMaxDistanceMeters: 70,
    });
  });

  it("rejects non-finite coordinates", () => {
    for (const bad of [
      { latitude: Number.NaN, longitude: 0 },
      { latitude: 0, longitude: Number.POSITIVE_INFINITY },
    ]) {
      expect(checkPhysicalProximity(bad, tree)).toMatchObject({
        ok: false,
        failure: "outside_physical_radius",
      });
      expect(checkPhysicalProximity(tree, bad)).toMatchObject({
        ok: false,
        failure: "outside_physical_radius",
      });
    }
  });
});

describe("resolveMaxPhysicalVerifyMeters", () => {
  it("returns 50 by default and 100 only for finite accuracy above 25 m", () => {
    expect(resolveMaxPhysicalVerifyMeters()).toBe(50);
    expect(resolveMaxPhysicalVerifyMeters(null)).toBe(50);
    expect(resolveMaxPhysicalVerifyMeters(Number.NaN)).toBe(50);
    expect(resolveMaxPhysicalVerifyMeters(8)).toBe(50);
    expect(resolveMaxPhysicalVerifyMeters(25)).toBe(50);
    expect(resolveMaxPhysicalVerifyMeters(25.1)).toBe(100);
    expect(resolveMaxPhysicalVerifyMeters(35)).toBe(100);
    expect(resolveMaxPhysicalVerifyMeters(Number.POSITIVE_INFINITY)).toBe(50);
  });
});

describe("evaluateCollusionGuards", () => {
  const base = {
    planterId: "planter-1",
    planterUsername: "PlanterOne",
    planterReferrer: null as string | null,
    verifierId: "verifier-1",
    verifierUsername: "VerifierOne",
    verifierReferrer: null as string | null,
    pairwiseCount30d: 0,
  };

  it("allows unrelated pairs under the pairwise cap", () => {
    expect(evaluateCollusionGuards(base)).toEqual({ ok: true });
    expect(
      evaluateCollusionGuards({ ...base, pairwiseCount30d: 2 }),
    ).toEqual({ ok: true });
  });

  it("blocks self verification", () => {
    expect(
      evaluateCollusionGuards({
        ...base,
        verifierId: base.planterId,
      }),
    ).toMatchObject({
      ok: false,
      failure: "self_verification",
      status: 403,
    });
  });

  it("blocks direct referrer and referee links case-insensitively after trimming", () => {
    expect(
      evaluateCollusionGuards({
        ...base,
        planterReferrer: "  verifierone  ",
      }),
    ).toMatchObject({
      ok: false,
      failure: "referral_collusion_blocked",
      status: 403,
    });

    expect(
      evaluateCollusionGuards({
        ...base,
        verifierReferrer: " planterONE ",
      }),
    ).toMatchObject({
      ok: false,
      failure: "referral_collusion_blocked",
      status: 403,
    });
  });

  it("blocks the 3rd pair in 30 days but allows the 2nd", () => {
    expect(
      evaluateCollusionGuards({ ...base, pairwiseCount30d: 2 }),
    ).toEqual({ ok: true });
    expect(
      evaluateCollusionGuards({ ...base, pairwiseCount30d: 3 }),
    ).toMatchObject({
      ok: false,
      failure: "collusion_pair_limit",
      status: 409,
    });
  });
});

describe("computeSurvivalWindow", () => {
  it("computes Day 75–120 and Day 335–410 windows without mutating the anchor", () => {
    const anchor = new Date("2026-01-01T00:00:00.000Z");
    const copy = new Date(anchor.getTime());

    expect(computeSurvivalWindow(anchor, "SURVIVAL_90D")).toEqual({
      opensAt: new Date(anchor.getTime() + 75 * DAY_MS),
      closesAt: new Date(anchor.getTime() + 120 * DAY_MS),
    });
    expect(computeSurvivalWindow(anchor, "SURVIVAL_365D")).toEqual({
      opensAt: new Date(anchor.getTime() + 335 * DAY_MS),
      closesAt: new Date(anchor.getTime() + 410 * DAY_MS),
    });
    expect(anchor.getTime()).toBe(copy.getTime());
  });
});

describe("checkMilestoneQuorum", () => {
  it("resolves OPEN_LOCAL at 2-of-3", () => {
    expect(checkMilestoneQuorum([], true, "OPEN_LOCAL")).toEqual({
      status: "incomplete",
    });
    expect(checkMilestoneQuorum([true], true, "OPEN_LOCAL")).toEqual({
      status: "complete",
      result: true,
    });
    expect(
      checkMilestoneQuorum([true, false], true, "OPEN_LOCAL"),
    ).toEqual({
      status: "complete",
      result: true,
    });
    expect(
      checkMilestoneQuorum([true, false], false, "OPEN_LOCAL"),
    ).toEqual({
      status: "complete",
      result: false,
    });
    expect(checkMilestoneQuorum([false], false, "OPEN_LOCAL")).toEqual({
      status: "complete",
      result: false,
    });
  });

  it("resolves OPEN_JURY at 3-of-5 including a preserved prior local vote", () => {
    // 1 prior local true + 1 Steward true = 2-0, still incomplete
    expect(checkMilestoneQuorum([true], true, "OPEN_JURY")).toEqual({
      status: "incomplete",
    });
    // 1 prior local true + 2 Steward true = 3-0 -> true
    expect(
      checkMilestoneQuorum([true, true], true, "OPEN_JURY"),
    ).toEqual({
      status: "complete",
      result: true,
    });
    // 1 prior local true + 3 Steward false = 1-3 -> false
    expect(
      checkMilestoneQuorum([true, false, false], false, "OPEN_JURY"),
    ).toEqual({
      status: "complete",
      result: false,
    });
    // 3-of-5 strict majority
    expect(
      checkMilestoneQuorum([true, true, false, false], true, "OPEN_JURY"),
    ).toEqual({ status: "complete", result: true });
    expect(
      checkMilestoneQuorum([true, true, false, false], false, "OPEN_JURY"),
    ).toEqual({ status: "complete", result: false });
  });
});

describe("evaluateDisputePanelVote", () => {
  it("stays pending until 3 votes are cast", () => {
    expect(
      evaluateDisputePanelVote({
        votes: [],
        newVote: "AGREED",
        localBountyTotalPi: null,
      }),
    ).toEqual({ action: "pending" });
    expect(
      evaluateDisputePanelVote({
        votes: ["AGREED"],
        newVote: "AGREED",
        localBountyTotalPi: null,
      }),
    ).toEqual({ action: "pending" });
  });

  it("auto-resolves unanimous panels when there is no high-value bounty", () => {
    expect(
      evaluateDisputePanelVote({
        votes: ["AGREED", "AGREED"],
        newVote: "AGREED",
        localBountyTotalPi: null,
      }),
    ).toEqual({ action: "auto_resolve", resolution: "AGREED" });
    expect(
      evaluateDisputePanelVote({
        votes: ["DECLINED", "DECLINED"],
        newVote: "DECLINED",
        localBountyTotalPi: 4.99,
      }),
    ).toEqual({ action: "auto_resolve", resolution: "DECLINED" });
  });

  it("escalates unanimous panels on a bounty with >= 5 Pi", () => {
    expect(
      evaluateDisputePanelVote({
        votes: ["AGREED", "AGREED"],
        newVote: "AGREED",
        localBountyTotalPi: 5,
      }),
    ).toEqual({ action: "escalate_admin", reason: "high_value_bounty" });
    expect(
      evaluateDisputePanelVote({
        votes: ["DECLINED", "DECLINED"],
        newVote: "DECLINED",
        localBountyTotalPi: 12,
      }),
    ).toEqual({ action: "escalate_admin", reason: "high_value_bounty" });
  });

  it("escalates 2-1 splits to admin before bounty value rules", () => {
    expect(
      evaluateDisputePanelVote({
        votes: ["AGREED", "DECLINED"],
        newVote: "AGREED",
        localBountyTotalPi: null,
      }),
    ).toEqual({ action: "escalate_admin", reason: "panel_split" });
    expect(
      evaluateDisputePanelVote({
        votes: ["AGREED", "AGREED"],
        newVote: "DECLINED",
        localBountyTotalPi: 10,
      }),
    ).toEqual({ action: "escalate_admin", reason: "panel_split" });
  });
});

describe("evaluateTreeReportEligibility v2", () => {
  const baseTree = {
    isAuthentic: true,
    planter: { id: "planter-1" },
    verifications: [{ verifierId: "verifier-1" }],
    report: null,
  };
  const outsider = { id: "outsider-1", policingPoints: 5 };

  it("allows an outsider report on an ESTABLISHED tree with a verified milestone and no pending report", () => {
    expect(
      evaluateTreeReportEligibility(
        {
          ...baseTree,
          status: "ESTABLISHED",
          archivedAt: null,
          verifiedMilestoneCount: 1,
        },
        outsider,
      ),
    ).toEqual({ ok: true, kind: "outsider_report" });
  });

  it("rejects trees with no verified milestone when a count is supplied", () => {
    expect(
      evaluateTreeReportEligibility(
        {
          ...baseTree,
          status: "ESTABLISHED",
          archivedAt: null,
          verifiedMilestoneCount: 0,
        },
        outsider,
      ),
    ).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
  });

  it("rejects any tree that has an active PENDING report even with a prior DECLINED history", () => {
    expect(
      evaluateTreeReportEligibility(
        {
          ...baseTree,
          status: "ESTABLISHED",
          archivedAt: null,
          verifiedMilestoneCount: 1,
          report: { id: "report-pending" },
        },
        outsider,
      ),
    ).toEqual({
      ok: false,
      failure: "already_reported",
      status: 409,
      message: "This tree has already been reported",
    });
  });

  it("allows a repeat report after a DECLINED report when no PENDING report exists", () => {
    expect(
      evaluateTreeReportEligibility(
        {
          ...baseTree,
          status: "MATURED",
          archivedAt: null,
          verifiedMilestoneCount: 2,
          report: null,
        },
        outsider,
      ),
    ).toEqual({ ok: true, kind: "outsider_report" });
  });
});

describe("notices v2 event IDs", () => {
  it("adds deterministic milestoneScreen and milestone/panel notification IDs without altering existing IDs", () => {
    expect(buildTreeEventId.milestoneScreen("m-1", "media-1")).toBe(
      "tree/milestone.screen:m-1:media-1",
    );
    expect(buildTreeEventId.milestoneScreen("m-1", "media-1")).toBe(
      buildTreeEventId.milestoneScreen("m-1", "media-1"),
    );
    expect(buildTreeEventId.milestoneScreen("m-1", "media-1")).not.toBe(
      buildTreeEventId.milestoneScreen("m-1", "media-2"),
    );
    expect(buildTreeEventId.milestoneScreen("m-1", "media-1")).not.toBe(
      buildTreeEventId.milestoneScreen("m-2", "media-1"),
    );

    expect(buildTreeEventId.treePlanted("tree-1")).toBe(
      "tree/tree.planted:tree-1",
    );

    const tgBuilders = [
      () => buildTreeEventId.tgMilestoneVerified("m-1"),
      () => buildTreeEventId.tgMilestoneRejected("m-1"),
      () => buildTreeEventId.tgDisputePanelEscalated("report-1"),
    ];
    for (const buildId of tgBuilders) {
      const first = buildId();
      expect(first.startsWith("notifications/telegram.post:")).toBe(true);
      expect(buildId()).toBe(first);
    }
  });
});

describe("planR1MilestoneSettlement", () => {
  function makeSnapshot(
    overrides: {
      milestone?: Partial<MilestoneSettlementSnapshot["milestone"]>;
      tree?: Partial<MilestoneSettlementSnapshot["tree"]>;
      verifications?: MilestoneSettlementSnapshot["verifications"];
    } = {},
  ): MilestoneSettlementSnapshot {
    return {
      milestone: {
        id: "milestone-1",
        treeId: "tree-1",
        stage: "PLANTING",
        status: "VERIFIED_AUTHENTIC",
        ...overrides.milestone,
      },
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        isAuthentic: false,
        dateVerified: null,
        localBountyId: "bounty-1",
        bountyMode: "QUICK_PLANTING",
        ...overrides.tree,
      },
      verifications: overrides.verifications ?? [],
    };
  }

  it("settles an authentic PLANTING milestone with bridge points, trust, QUICK_PLANTING rewards, ESTABLISHED status, and the Day-90 window", () => {
    const plan = planR1MilestoneSettlement(
      makeSnapshot({
        verifications: [
          {
            id: "v-true-local",
            verifierId: "verifier-true",
            treeIsAuthentic: true,
            channel: "LOCAL_PHYSICAL",
            rewardSettled: false,
            stakeDebited: 3,
            verifierPoints: 20,
          },
          {
            id: "v-true-jury",
            verifierId: "verifier-jury",
            treeIsAuthentic: true,
            channel: "STEWARD_JURY",
            rewardSettled: false,
            stakeDebited: 2,
            verifierPoints: 10,
          },
          {
            id: "v-false",
            verifierId: "verifier-false",
            treeIsAuthentic: false,
            channel: "LOCAL_PHYSICAL",
            rewardSettled: false,
          },
        ],
      }),
      NOW,
    );

    expect(plan.milestoneId).toBe("milestone-1");
    expect(plan.treeId).toBe("tree-1");
    expect(plan.milestonePatch).toEqual({
      status: "VERIFIED_AUTHENTIC",
      verifiedAt: NOW,
    });
    expect(plan.treePatch).toEqual({
      status: "ESTABLISHED",
      isAuthentic: true,
      dateVerified: NOW,
    });
    expect(plan.userPoints).toEqual([
      { userId: "planter-1", ecosystemDelta: 10, policingDelta: 0 },
      { userId: "verifier-true", ecosystemDelta: 4, policingDelta: 0 },
      { userId: "verifier-jury", ecosystemDelta: 3, policingDelta: 0 },
    ]);
    expect(plan.trustUpdates).toEqual([
      { userId: "planter-1", delta: 4 },
      { userId: "verifier-true", delta: 2 },
      { userId: "verifier-jury", delta: 2 },
      { userId: "verifier-false", delta: -5 },
    ]);
    expect(plan.verifierRewards).toEqual([
      {
        verificationId: "v-true-local",
        verifierId: "verifier-true",
        rewardSettled: true,
      },
      {
        verificationId: "v-true-jury",
        verifierId: "verifier-jury",
        rewardSettled: true,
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
        userId: "verifier-jury",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      },
    ]);
    expect(plan.nextMilestoneWindow).toEqual({
      stage: "SURVIVAL_90D",
      opensAt: new Date(NOW.getTime() + 75 * DAY_MS),
      closesAt: new Date(NOW.getTime() + 120 * DAY_MS),
    });
  });

  it("does not create QUICK_PLANTING participant rewards for SURVIVAL_ESCROW bounties", () => {
    const plan = planR1MilestoneSettlement(
      makeSnapshot({
        tree: { bountyMode: "SURVIVAL_ESCROW" },
        verifications: [
          {
            id: "v-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            channel: "LOCAL_PHYSICAL",
            rewardSettled: false,
          },
        ],
      }),
      NOW,
    );
    expect(plan.bountyRewards).toEqual([]);
  });

  it("settles a fake PLANTING milestone with planter -25, colluding verifier penalties, no rewards, MATURED fake, and no survival window", () => {
    const plan = planR1MilestoneSettlement(
      makeSnapshot({
        milestone: { status: "VERIFIED_FAKE" },
        tree: { isAuthentic: false },
        verifications: [
          {
            id: "v-true",
            verifierId: "verifier-true",
            treeIsAuthentic: true,
            channel: "LOCAL_PHYSICAL",
            rewardSettled: false,
          },
          {
            id: "v-false",
            verifierId: "verifier-false",
            treeIsAuthentic: false,
            channel: "LOCAL_PHYSICAL",
            rewardSettled: false,
            stakeDebited: 3,
            verifierPoints: 10,
          },
        ],
      }),
      NOW,
    );

    expect(plan.milestonePatch).toEqual({
      status: "VERIFIED_FAKE",
      verifiedAt: NOW,
    });
    expect(plan.treePatch).toEqual({
      status: "MATURED",
      isAuthentic: false,
    });
    expect(plan.userPoints).toEqual([
      { userId: "verifier-false", ecosystemDelta: 4, policingDelta: 0 },
    ]);
    expect(plan.trustUpdates).toEqual([
      { userId: "planter-1", delta: -25 },
      // colluding authentic verifier receives only -12 (no stacked -5 miss)
      { userId: "verifier-true", delta: -12 },
      { userId: "verifier-false", delta: 2 },
    ]);
    expect(plan.verifierRewards).toEqual([
      {
        verificationId: "v-false",
        verifierId: "verifier-false",
        rewardSettled: true,
      },
    ]);
    expect(plan.bountyRewards).toEqual([]);
    expect(plan.nextMilestoneWindow).toBeNull();
  });

  it("settles SURVIVAL_90D authentic with +6 planter trust, Day-365 window anchored at plantedVerifiedAt, and no QUICK_PLANTING increments", () => {
    const plantedVerifiedAt = daysBefore(90);
    const plan = planR1MilestoneSettlement(
      makeSnapshot({
        milestone: { stage: "SURVIVAL_90D" },
        tree: {
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: plantedVerifiedAt,
        },
        verifications: [
          {
            id: "v-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            channel: "STEWARD_JURY",
            rewardSettled: false,
            stakeDebited: 2,
            verifierPoints: 10,
          },
        ],
      }),
      NOW,
    );

    expect(plan.treePatch).toEqual({ status: "ESTABLISHED" });
    expect(plan.userPoints).toEqual([
      { userId: "verifier-1", ecosystemDelta: 3, policingDelta: 0 },
    ]);
    expect(plan.trustUpdates).toEqual([
      { userId: "planter-1", delta: 6 },
      { userId: "verifier-1", delta: 2 },
    ]);
    expect(plan.bountyRewards).toEqual([]);
    expect(plan.nextMilestoneWindow).toEqual({
      stage: "SURVIVAL_365D",
      opensAt: new Date(plantedVerifiedAt.getTime() + 335 * DAY_MS),
      closesAt: new Date(plantedVerifiedAt.getTime() + 410 * DAY_MS),
    });
  });

  it("schedules SURVIVAL_365D from plantedVerifiedAt + 335d..+410d when SURVIVAL_90D verifies at Day 90", () => {
    const plantedVerifiedAt = new Date("2026-01-01T00:00:00.000Z");
    const day90 = new Date(plantedVerifiedAt.getTime() + 90 * DAY_MS);

    const plan = planR1MilestoneSettlement(
      makeSnapshot({
        milestone: { stage: "SURVIVAL_90D" },
        tree: {
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: plantedVerifiedAt,
        },
      }),
      day90,
    );

    expect(plan.milestonePatch.verifiedAt).toBe(day90);
    expect(plan.nextMilestoneWindow).toEqual({
      stage: "SURVIVAL_365D",
      opensAt: new Date(plantedVerifiedAt.getTime() + 335 * DAY_MS),
      closesAt: new Date(plantedVerifiedAt.getTime() + 410 * DAY_MS),
    });
    expect(plan.nextMilestoneWindow?.opensAt).not.toEqual(
      new Date(day90.getTime() + 335 * DAY_MS),
    );
  });

  it("defaults a missing bountyMode to QUICK_PLANTING when a local bounty is linked", () => {
    const plan = planR1MilestoneSettlement(
      makeSnapshot({
        tree: { localBountyId: "bounty-1", bountyMode: undefined },
        verifications: [
          {
            id: "v-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            channel: "LOCAL_PHYSICAL",
            rewardSettled: false,
          },
        ],
      }),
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
        userId: "verifier-1",
        localBountyId: "bounty-1",
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      },
    ]);
  });

  it("skips QUICK_PLANTING bounty increments when the participant reward is already claimed but keeps points and trust", () => {
    const plan = planR1MilestoneSettlement(
      makeSnapshot({
        tree: { planterBountyReward: { isClaimed: true } },
        verifications: [
          {
            id: "v-1",
            verifierId: "verifier-1",
            treeIsAuthentic: true,
            channel: "LOCAL_PHYSICAL",
            rewardSettled: false,
            stakeDebited: 3,
            verifierPoints: 20,
            bountyReward: { isClaimed: true },
          },
        ],
      }),
      NOW,
    );

    expect(plan.bountyRewards).toEqual([]);
    expect(plan.userPoints).toEqual([
      { userId: "planter-1", ecosystemDelta: 10, policingDelta: 0 },
      { userId: "verifier-1", ecosystemDelta: 4, policingDelta: 0 },
    ]);
    expect(plan.trustUpdates).toEqual([
      { userId: "planter-1", delta: 4 },
      { userId: "verifier-1", delta: 2 },
    ]);
  });

  it("settles SURVIVAL_365D authentic to MATURED with +8 planter trust and no next window", () => {
    const plan = planR1MilestoneSettlement(
      makeSnapshot({
        milestone: { stage: "SURVIVAL_365D" },
        tree: {
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: daysBefore(365),
        },
      }),
      NOW,
    );
    expect(plan.treePatch).toEqual({
      status: "MATURED",
      isAuthentic: true,
    });
    expect(plan.trustUpdates).toEqual([{ userId: "planter-1", delta: 8 }]);
    expect(plan.nextMilestoneWindow).toBeNull();
    expect(plan.userPoints).toEqual([]);
  });

  it("is idempotent for already-settled verifier rows", () => {
    const plan = planR1MilestoneSettlement(
      makeSnapshot({
        verifications: [
          {
            id: "v-settled",
            verifierId: "verifier-settled",
            treeIsAuthentic: true,
            channel: "LOCAL_PHYSICAL",
            rewardSettled: true,
          },
        ],
      }),
      NOW,
    );

    expect(plan.userPoints).toEqual([
      { userId: "planter-1", ecosystemDelta: 10, policingDelta: 0 },
    ]);
    expect(plan.trustUpdates).toEqual([{ userId: "planter-1", delta: 4 }]);
    expect(plan.verifierRewards).toEqual([]);
    expect(plan.bountyRewards).toEqual([
      {
        userId: "planter-1",
        localBountyId: "bounty-1",
        field: "treesPlanted",
        delta: 1,
        createIfMissing: true,
      },
    ]);
  });
});
