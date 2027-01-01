import { describe, expect, it, vi } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import {
  cellsToGeoJsonBoundary,
  getZoneGridCells,
} from "@/lib/geo/h3";
import {
  localBountyLogicConfig,
  survivalEscrowConfig,
  survivalWindowConfig,
} from "@/config/rules";
import {
  buildPendingBountyStageTreesWhere,
  decideBountyClaim,
  decideSurvivalTrancheClaim,
  IN_VERIFICATION_MILESTONE_STATUSES,
  LEGACY_PENDING_TREE_STATUSES,
  PENDING_STAGE_TREES_MESSAGE,
} from "@/lib/payments/rules";
import { createTestPaymentHarness } from "@/lib/payments/testing";
import type {
  BountyClaimSnapshot,
  SurvivalTrancheClaimSnapshot,
} from "@/lib/payments/types";
import { CALLER, NOW, makeBounty, makeClaim, makeUser } from "./fixtures";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("bounty finality constants and rules", () => {
  it("exposes the exact finality constants", () => {
    expect(PENDING_STAGE_TREES_MESSAGE).toBe(
      "Payouts open once all trees in this stage finish verification",
    );
    expect([...IN_VERIFICATION_MILESTONE_STATUSES]).toEqual([
      "AI_SCREENING",
      "AI_PENDING_RETRY",
      "AI_REJECTED",
      "OPEN_LOCAL",
      "OPEN_JURY",
    ]);
    expect([...LEGACY_PENDING_TREE_STATUSES]).toEqual([
      "PLANTED",
      "LISTED",
      "VERIFYING",
    ]);
  });

  it("rejects QUICK_PLANTING claims with 409 PENDING_STAGE_TREES_MESSAGE while pendingStageTrees > 0", () => {
    const base: BountyClaimSnapshot = {
      reward: {
        id: "reward-1",
        userId: CALLER.id,
        uid: CALLER.uid,
        isClaimed: false,
        treesPlanted: 1,
        treesVerified: 0,
        bounty: {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-1",
          mode: "QUICK_PLANTING",
          endDate: new Date(NOW.getTime() - 1_000),
          unclaimed: [{ treesPlanted: 1, treesVerified: 0 }],
        },
      },
    };

    const withPending: BountyClaimSnapshot = {
      reward: {
        ...base.reward!,
        bounty: {
          ...base.reward!.bounty,
          pendingStageTrees: 2,
        },
      },
    };

    expect(decideBountyClaim(withPending, CALLER.id, NOW)).toEqual({
      action: "reject",
      code: "not_claimable",
      status: 409,
      message: PENDING_STAGE_TREES_MESSAGE,
    });

    const cleared: BountyClaimSnapshot = {
      reward: {
        ...base.reward!,
        bounty: {
          ...base.reward!.bounty,
          pendingStageTrees: 0,
        },
      },
    };

    expect(decideBountyClaim(cleared, CALLER.id, NOW)).toEqual({
      action: "claim",
      amount: 90,
      uid: CALLER.uid,
    });
  });

  it("rejects SURVIVAL_ESCROW tranche claims with 409 PENDING_STAGE_TREES_MESSAGE while pendingStageTrees > 0", () => {
    const base: SurvivalTrancheClaimSnapshot = {
      reward: {
        id: "tranche-1",
        userId: CALLER.id,
        uid: CALLER.uid,
        stage: "SURVIVAL_90D",
        isClaimed: false,
        treesPlanted: 1,
        treesVerified: 0,
        claimedAmount: null,
        bounty: {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-1",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 121 * DAY_MS),
          survival90SweptAt: null,
          survival365SweptAt: null,
          stageRewards: [
            {
              userId: CALLER.id,
              treesPlanted: 1,
              treesVerified: 0,
              isClaimed: false,
              claimedAmount: null,
            },
            {
              userId: "user-2",
              treesPlanted: 1,
              treesVerified: 0,
              isClaimed: false,
              claimedAmount: null,
            },
          ],
        },
      },
    };

    const withPending: SurvivalTrancheClaimSnapshot = {
      reward: {
        ...base.reward!,
        bounty: {
          ...base.reward!.bounty,
          pendingStageTrees: 1,
        },
      },
    };

    expect(decideSurvivalTrancheClaim(withPending, CALLER.id, NOW)).toEqual({
      action: "reject",
      code: "not_claimable",
      status: 409,
      message: PENDING_STAGE_TREES_MESSAGE,
    });

    const cleared: SurvivalTrancheClaimSnapshot = {
      reward: {
        ...base.reward!,
        bounty: {
          ...base.reward!.bounty,
          pendingStageTrees: 0,
        },
      },
    };

    expect(decideSurvivalTrancheClaim(cleared, CALLER.id, NOW)).toEqual({
      action: "claim",
      amount: 15.75,
      uid: CALLER.uid,
    });
  });

  it("rejects PLANTING-stage survival tranche claims with 409 PENDING_STAGE_TREES_MESSAGE while pendingStageTrees > 0", () => {
    const base: SurvivalTrancheClaimSnapshot = {
      reward: {
        id: "tranche-planting",
        userId: CALLER.id,
        uid: CALLER.uid,
        stage: "PLANTING",
        isClaimed: false,
        treesPlanted: 1,
        treesVerified: 0,
        claimedAmount: null,
        bounty: {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-1",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - DAY_MS),
          survival90SweptAt: null,
          survival365SweptAt: null,
          stageRewards: [
            {
              userId: CALLER.id,
              treesPlanted: 1,
              treesVerified: 0,
              isClaimed: false,
              claimedAmount: null,
            },
            {
              userId: "user-2",
              treesPlanted: 1,
              treesVerified: 0,
              isClaimed: false,
              claimedAmount: null,
            },
          ],
          pendingStageTrees: 1,
        },
      },
    };

    expect(decideSurvivalTrancheClaim(base, CALLER.id, NOW)).toEqual({
      action: "reject",
      code: "not_claimable",
      status: 409,
      message: PENDING_STAGE_TREES_MESSAGE,
    });

    const cleared: SurvivalTrancheClaimSnapshot = {
      reward: {
        ...base.reward!,
        bounty: {
          ...base.reward!.bounty,
          pendingStageTrees: 0,
        },
      },
    };

    expect(decideSurvivalTrancheClaim(cleared, CALLER.id, NOW)).toEqual({
      action: "claim",
      amount: 13.5,
      uid: CALLER.uid,
    });
  });

  it("propagates pendingStageTrees from the in-memory bounty seed into claim decisions", async () => {
    const pendingHarness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        bounties: [
          makeBounty({
            id: "bounty-quick",
            totalBounty: 100,
            bountyClaimed: 10,
            paymentId: "pay-fund",
            mode: "QUICK_PLANTING",
            endDate: new Date(NOW.getTime() - DAY_MS),
            pendingStageTrees: { PLANTING: 1 },
          }),
        ],
        claims: [
          makeClaim({
            id: "reward-1",
            localBountyId: "bounty-quick",
            userId: CALLER.id,
            treesPlanted: 1,
          }),
        ],
      },
    });

    await expect(
      pendingHarness.settlement.claimReward(CALLER, "reward-1"),
    ).resolves.toMatchObject({
      ok: false,
      failure: "not_claimable",
      status: 409,
      message: PENDING_STAGE_TREES_MESSAGE,
    });
    expect(
      pendingHarness.stores.claims.get("reward-1")?.isClaimed,
    ).toBe(false);

    const clearHarness = createTestPaymentHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        bounties: [
          makeBounty({
            id: "bounty-quick",
            totalBounty: 100,
            bountyClaimed: 10,
            paymentId: "pay-fund",
            mode: "QUICK_PLANTING",
            endDate: new Date(NOW.getTime() - DAY_MS),
            pendingStageTrees: { PLANTING: 0 },
          }),
        ],
        claims: [
          makeClaim({
            id: "reward-1",
            localBountyId: "bounty-quick",
            userId: CALLER.id,
            treesPlanted: 1,
          }),
        ],
      },
    });

    await expect(
      clearHarness.settlement.claimReward(CALLER, "reward-1"),
    ).resolves.toMatchObject({ ok: true, rewardId: "reward-1", amount: 90 });
  });
});

type TestMilestone = {
  stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D";
  status: string;
  windowClosesAt?: Date | null;
  legacyGrandfathered?: boolean;
};

type TestTree = {
  localBountyId: string;
  archivedAt?: Date | null;
  status?: string;
  dateVerified?: Date | null;
  milestones?: TestMilestone[];
};

function matchesStageOrStatus(
  condition: unknown,
  value: string | undefined,
): boolean {
  if (condition === undefined) return true;
  if (typeof condition === "string") return value === condition;
  if (
    condition &&
    typeof condition === "object" &&
    "in" in condition &&
    Array.isArray((condition as { in?: unknown[] }).in)
  ) {
    return (condition as { in: string[] }).in.includes(value ?? "");
  }
  return false;
}

function matchesMilestone(
  milestone: TestMilestone,
  condition: Record<string, unknown>,
): boolean {
  if (!matchesStageOrStatus(condition.stage, milestone.stage)) return false;
  if (!matchesStageOrStatus(condition.status, milestone.status)) return false;
  if (condition.windowClosesAt !== undefined) {
    const gt = (condition.windowClosesAt as { gt?: Date })?.gt;
    if (!gt) return false;
    if (
      !(milestone.windowClosesAt instanceof Date) ||
      milestone.windowClosesAt.getTime() <= gt.getTime()
    ) {
      return false;
    }
  }
  if (condition.legacyGrandfathered !== undefined) {
    if (
      (milestone.legacyGrandfathered ?? false) !==
      condition.legacyGrandfathered
    ) {
      return false;
    }
  }
  return true;
}

function matchesTreeWhere(
  tree: TestTree,
  where: Record<string, unknown>,
): boolean {
  const archivedAt = tree.archivedAt ?? null;
  if (
    where.localBountyId !== undefined &&
    tree.localBountyId !== where.localBountyId
  ) {
    return false;
  }
  if (where.archivedAt === null && archivedAt !== null) return false;
  if (where.status !== undefined) {
    if (!matchesStageOrStatus(where.status, tree.status)) return false;
  }
  if (where.dateVerified !== undefined) {
    const gt = (where.dateVerified as { gt?: Date })?.gt;
    if (
      !gt ||
      !(tree.dateVerified instanceof Date) ||
      tree.dateVerified.getTime() <= gt.getTime()
    ) {
      return false;
    }
  }
  if (where.milestones !== undefined) {
    const milestonesWhere = where.milestones as {
      some?: Record<string, unknown>;
      none?: Record<string, unknown>;
    };
    const milestones = tree.milestones ?? [];
    if (
      milestonesWhere.some &&
      !milestones.some((milestone) =>
        matchesMilestone(milestone, milestonesWhere.some!),
      )
    ) {
      return false;
    }
    if (
      milestonesWhere.none &&
      milestones.some((milestone) =>
        matchesMilestone(milestone, milestonesWhere.none!),
      )
    ) {
      return false;
    }
  }
  if (Array.isArray(where.OR)) {
    if (
      !(where.OR as Record<string, unknown>[]).some((clause) =>
        matchesTreeWhere(tree, clause),
      )
    ) {
      return false;
    }
  }
  return true;
}

describe("buildPendingBountyStageTreesWhere", () => {
  const matchesStage = (tree: TestTree, stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D") =>
    matchesTreeWhere(
      tree,
      buildPendingBountyStageTreesWhere("bounty-1", stage, NOW) as unknown as Record<
        string,
        unknown
      >,
    );

  it("matches pending verification, open survival window, and legacy PLANTING trees while excluding abandoned AWAITING_EVIDENCE", () => {
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [{ stage: "PLANTING", status: "AI_SCREENING" }],
        },
        "PLANTING",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [{ stage: "PLANTING", status: "OPEN_JURY" }],
        },
        "PLANTING",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [
            {
              stage: "PLANTING",
              status: "AWAITING_EVIDENCE",
              windowClosesAt: new Date(NOW.getTime() + DAY_MS),
            },
          ],
        },
        "PLANTING",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [
            {
              stage: "PLANTING",
              status: "AWAITING_EVIDENCE",
              windowClosesAt: null,
            },
          ],
        },
        "PLANTING",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
        },
        "PLANTING",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          archivedAt: new Date(NOW.getTime() - DAY_MS),
          milestones: [{ stage: "PLANTING", status: "OPEN_JURY" }],
        },
        "PLANTING",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "other-bounty",
          milestones: [{ stage: "PLANTING", status: "OPEN_JURY" }],
        },
        "PLANTING",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        { localBountyId: "bounty-1", status: "LISTED", milestones: [] },
        "PLANTING",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        { localBountyId: "bounty-1", status: "VERIFYING", milestones: [] },
        "PLANTING",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        { localBountyId: "bounty-1", status: "MATURED", milestones: [] },
        "PLANTING",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          status: "LISTED",
          milestones: [{ stage: "SURVIVAL_90D", status: "OPEN_JURY" }],
        },
        "PLANTING",
      ),
    ).toBe(false);
  });

  it("matches SURVIVAL_90D pending milestones, upstream PLANTING pending, open 90D windows, and recent authenticated safety nets", () => {
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [{ stage: "SURVIVAL_90D", status: "OPEN_JURY" }],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [
            {
              stage: "SURVIVAL_90D",
              status: "AWAITING_EVIDENCE",
              windowClosesAt: new Date(NOW.getTime() + DAY_MS),
            },
          ],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [
            {
              stage: "SURVIVAL_90D",
              status: "AWAITING_EVIDENCE",
              windowClosesAt: null,
            },
          ],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [{ stage: "PLANTING", status: "AI_SCREENING" }],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(
            NOW.getTime() - (survivalWindowConfig.day90CloseDays - 1) * DAY_MS,
          ),
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
          ],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(
            NOW.getTime() - (survivalWindowConfig.day90CloseDays + 1) * DAY_MS,
          ),
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
          ],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(NOW.getTime() - 10 * DAY_MS),
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: true,
            },
          ],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(NOW.getTime() - 10 * DAY_MS),
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
            { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
          ],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [
            {
              stage: "PLANTING",
              status: "AWAITING_EVIDENCE",
              windowClosesAt: null,
            },
          ],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(false);
  });

  it("matches SURVIVAL_365D pending milestones, upstream windows, and both authenticated safety nets", () => {
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [{ stage: "SURVIVAL_365D", status: "OPEN_LOCAL" }],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [
            {
              stage: "SURVIVAL_90D",
              status: "AWAITING_EVIDENCE",
              windowClosesAt: new Date(NOW.getTime() + DAY_MS),
            },
          ],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [{ stage: "SURVIVAL_90D", status: "OPEN_JURY" }],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [{ stage: "PLANTING", status: "AI_REJECTED" }],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(
            NOW.getTime() - (survivalWindowConfig.day365CloseDays - 1) * DAY_MS,
          ),
          milestones: [
            {
              stage: "SURVIVAL_90D",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
          ],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(
            NOW.getTime() - (survivalWindowConfig.day365CloseDays + 1) * DAY_MS,
          ),
          milestones: [
            {
              stage: "SURVIVAL_90D",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
          ],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(NOW.getTime() - 10 * DAY_MS),
          milestones: [
            {
              stage: "SURVIVAL_90D",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: true,
            },
          ],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(false);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(
            NOW.getTime() - (survivalWindowConfig.day90CloseDays - 1) * DAY_MS,
          ),
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
          ],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(
            NOW.getTime() - (survivalWindowConfig.day90CloseDays + 1) * DAY_MS,
          ),
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
          ],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(false);
  });

  it("matches upstream PLANTING open AWAITING_EVIDENCE windows for SURVIVAL_90D and SURVIVAL_365D, excluding abandoned null windows", () => {
    const openWindowTree: TestTree = {
      localBountyId: "bounty-1",
      milestones: [
        {
          stage: "PLANTING",
          status: "AWAITING_EVIDENCE",
          windowClosesAt: new Date(NOW.getTime() + DAY_MS),
        },
      ],
    };
    const abandonedTree: TestTree = {
      localBountyId: "bounty-1",
      milestones: [
        {
          stage: "PLANTING",
          status: "AWAITING_EVIDENCE",
          windowClosesAt: null,
        },
      ],
    };

    expect(matchesStage(openWindowTree, "SURVIVAL_90D")).toBe(true);
    expect(matchesStage(openWindowTree, "SURVIVAL_365D")).toBe(true);
    expect(matchesStage(abandonedTree, "SURVIVAL_90D")).toBe(false);
    expect(matchesStage(abandonedTree, "SURVIVAL_365D")).toBe(false);
  });

  it("matches upstream pending legacy trees without milestones for SURVIVAL_90D and SURVIVAL_365D, but not legacy trees with milestones", () => {
    for (const status of LEGACY_PENDING_TREE_STATUSES) {
      const legacyPendingTree: TestTree = {
        localBountyId: "bounty-1",
        status,
        milestones: [],
      };
      expect(matchesStage(legacyPendingTree, "SURVIVAL_90D")).toBe(true);
      expect(matchesStage(legacyPendingTree, "SURVIVAL_365D")).toBe(true);
    }

    const legacyWithMilestone: TestTree = {
      localBountyId: "bounty-1",
      status: "LISTED",
      milestones: [
        {
          stage: "PLANTING",
          status: "VERIFIED_AUTHENTIC",
          legacyGrandfathered: true,
        },
      ],
    };
    expect(matchesStage(legacyWithMilestone, "SURVIVAL_90D")).toBe(false);
    expect(matchesStage(legacyWithMilestone, "SURVIVAL_365D")).toBe(false);
  });

  it("holds PLANTING, SURVIVAL_90D, and SURVIVAL_365D sweeps while an AI_PENDING_RETRY milestone is unresolved", () => {
    for (const stage of [
      "PLANTING",
      "SURVIVAL_90D",
      "SURVIVAL_365D",
    ] as const) {
      const tree: TestTree = {
        localBountyId: "bounty-1",
        milestones: [{ stage, status: "AI_PENDING_RETRY" }],
      };
      expect(matchesStage(tree, stage), stage).toBe(true);
    }

    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [
            { stage: "PLANTING", status: "AI_PENDING_RETRY" },
          ],
        },
        "SURVIVAL_90D",
      ),
    ).toBe(true);
    expect(
      matchesStage(
        {
          localBountyId: "bounty-1",
          milestones: [
            { stage: "SURVIVAL_90D", status: "AI_PENDING_RETRY" },
          ],
        },
        "SURVIVAL_365D",
      ),
    ).toBe(true);
  });
});

type SweepSeedBounty = {
  id: string;
  totalBounty: number;
  bountyClaimed: number;
  paymentId: string | null;
  mode: "QUICK_PLANTING" | "SURVIVAL_ESCROW";
  endDate: Date;
  startDate?: Date;
  title?: string;
  description?: string | null;
  radius?: number;
  centerLatitude?: number;
  centerLongitude?: number;
  location?: string | null;
  creatorId?: string;
  boundaryGeoJson?: unknown | null;
  h3Coverage?: string[];
  h3Resolution?: number | null;
  survival90SweptAt?: Date | null;
  survival365SweptAt?: Date | null;
  sweepEmptyTranchesToGlobal?: boolean;
  rolloverCycle?: number;
  maxRolloverCycles?: number;
  taxRateApplied?: number;
  rolledFromBountyId?: string | null;
  rolledFromStage?: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D" | null;
};

type SweepBountyRow = {
  id: string;
  title: string;
  description: string | null;
  totalBounty: number;
  bountyClaimed: number;
  paymentId: string | null;
  creatorId: string;
  mode: "QUICK_PLANTING" | "SURVIVAL_ESCROW";
  endDate: Date;
  startDate: Date;
  radius: number;
  centerLatitude: number;
  centerLongitude: number;
  location: string | null;
  boundaryGeoJson: unknown | null;
  h3Coverage: string[];
  h3Resolution: number | null;
  survival90SweptAt: Date | null;
  survival365SweptAt: Date | null;
  sweepEmptyTranchesToGlobal: boolean;
  rolloverCycle: number;
  maxRolloverCycles: number;
  taxRateApplied: number;
  rolledFromBountyId: string | null;
  rolledFromStage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D" | null;
};

type SweepSeedTranche = {
  id: string;
  localBountyId: string;
  stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D";
  treesPlanted: number;
  treesVerified: number;
  isClaimed?: boolean;
  claimedAmount?: number | null;
};

type SweepSeedParticipantReward = {
  id: string;
  localBountyId: string;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount?: number | null;
};

function createSweepPrisma(seed: {
  bounties: SweepSeedBounty[];
  tranches?: SweepSeedTranche[];
  participantRewards?: SweepSeedParticipantReward[];
  trees?: TestTree[];
  pots: Record<string, number>;
}) {
  const bounties: SweepBountyRow[] = seed.bounties.map((bounty) => ({
    title: "Bounty",
    description: null,
    radius: 5,
    centerLatitude: 0,
    centerLongitude: 0,
    location: null,
    creatorId: "creator-1",
    boundaryGeoJson: null,
    h3Coverage: [],
    h3Resolution: null,
    sweepEmptyTranchesToGlobal: false,
    rolloverCycle: 0,
    maxRolloverCycles: 2,
    taxRateApplied: 0.1,
    rolledFromBountyId: null,
    rolledFromStage: null,
    ...bounty,
    endDate: new Date(bounty.endDate.getTime()),
    startDate: bounty.startDate
      ? new Date(bounty.startDate.getTime())
      : new Date(bounty.endDate.getTime() - 30 * DAY_MS),
    survival90SweptAt: bounty.survival90SweptAt
      ? new Date(bounty.survival90SweptAt.getTime())
      : null,
    survival365SweptAt: bounty.survival365SweptAt
      ? new Date(bounty.survival365SweptAt.getTime())
      : null,
  }));
  const tranches = (seed.tranches ?? []).map((row) => ({
    ...row,
    isClaimed: row.isClaimed ?? false,
    claimedAmount: row.claimedAmount ?? null,
  }));
  const participantRewards = (seed.participantRewards ?? []).map((row) => ({
    ...row,
    claimedAmount: row.claimedAmount ?? null,
  }));
  const trees = seed.trees ?? [];
  const pots = new Map(Object.entries(seed.pots));
  const transactionCalls: unknown[] = [];

  const cloneBounty = (bounty: SweepBountyRow): SweepBountyRow => ({
    ...bounty,
    boundaryGeoJson:
      bounty.boundaryGeoJson === null
        ? null
        : JSON.parse(JSON.stringify(bounty.boundaryGeoJson)),
    h3Coverage: [...bounty.h3Coverage],
    endDate: new Date(bounty.endDate.getTime()),
    startDate: new Date(bounty.startDate.getTime()),
    survival90SweptAt: bounty.survival90SweptAt
      ? new Date(bounty.survival90SweptAt.getTime())
      : null,
    survival365SweptAt: bounty.survival365SweptAt
      ? new Date(bounty.survival365SweptAt.getTime())
      : null,
  });

  const matchesBountyWhere = (
    bounty: SweepBountyRow,
    where: Record<string, unknown>,
  ): boolean => {
    if (where.id !== undefined) {
      const id = where.id as string | { gt?: string };
      if (typeof id === "string") {
        if (bounty.id !== id) return false;
      } else if (
        id &&
        typeof id === "object" &&
        "gt" in id &&
        !(bounty.id > (id.gt as string))
      ) {
        return false;
      }
    }
    if (where.mode !== undefined && bounty.mode !== where.mode) return false;
    if (where.paymentId !== undefined) {
      const paymentId = where.paymentId as null | { not?: null };
      if (paymentId && typeof paymentId === "object" && "not" in paymentId) {
        if (paymentId.not === null && bounty.paymentId === null) return false;
      } else if (bounty.paymentId !== paymentId) {
        return false;
      }
    }
    if (where.endDate !== undefined) {
      const endDate = where.endDate as { lte?: Date; gt?: Date };
      if (endDate.lte && bounty.endDate.getTime() > endDate.lte.getTime()) {
        return false;
      }
      if (endDate.gt && bounty.endDate.getTime() <= endDate.gt.getTime()) {
        return false;
      }
    }
    if (where.bountyClaimed !== undefined) {
      if (bounty.bountyClaimed !== where.bountyClaimed) return false;
    }
    if (where.survival90SweptAt === null && bounty.survival90SweptAt !== null) {
      return false;
    }
    if (
      where.survival365SweptAt === null &&
      bounty.survival365SweptAt !== null
    ) {
      return false;
    }
    if (where.trancheRewards !== undefined) {
      const trancheWhere = where.trancheRewards as {
        none?: { stage: string };
      };
      if (
        trancheWhere.none &&
        tranches.some(
          (row) =>
            row.localBountyId === bounty.id &&
            row.stage === trancheWhere.none!.stage &&
            (row.treesPlanted > 0 || row.treesVerified > 0),
        )
      ) {
        return false;
      }
    }
    return true;
  };

  const client = {
    localBounty: {
      findMany: vi.fn(
        async (args: {
          where: Record<string, unknown>;
          take?: number;
        }) =>
          bounties
            .filter((bounty) => matchesBountyWhere(bounty, args.where))
            .sort((a, b) => a.id.localeCompare(b.id))
            .slice(0, args.take ?? bounties.length)
            .map(cloneBounty),
      ),
      findUnique: vi.fn(async (args: { where: { id: string } }) => {
        const bounty = bounties.find((item) => item.id === args.where.id);
        return bounty ? cloneBounty(bounty) : null;
      }),
      create: vi.fn(
        async (args: {
          data: Partial<SweepBountyRow> & { id?: string };
        }) => {
          const data = args.data;
          if (
            data.rolledFromBountyId &&
            data.rolledFromStage &&
            bounties.some(
              (item) =>
                item.rolledFromBountyId === data.rolledFromBountyId &&
                item.rolledFromStage === data.rolledFromStage,
            )
          ) {
            throw Object.assign(new Error("Unique constraint failed"), {
              code: "P2002",
            });
          }
          const row: SweepBountyRow = {
            id:
              typeof data.id === "string"
                ? data.id
                : `rollover-${bounties.length + 1}`,
            title: data.title ?? "Bounty",
            description: data.description ?? null,
            totalBounty: data.totalBounty ?? 0,
            bountyClaimed: data.bountyClaimed ?? 0,
            paymentId: data.paymentId ?? null,
            creatorId: data.creatorId ?? "creator-1",
            mode: data.mode ?? "SURVIVAL_ESCROW",
            endDate: data.endDate
              ? new Date(data.endDate.getTime())
              : new Date(0),
            startDate: data.startDate
              ? new Date(data.startDate.getTime())
              : new Date(0),
            radius: data.radius ?? 5,
            centerLatitude: data.centerLatitude ?? 0,
            centerLongitude: data.centerLongitude ?? 0,
            location: data.location ?? null,
            boundaryGeoJson:
              data.boundaryGeoJson === Prisma.DbNull ||
              data.boundaryGeoJson === Prisma.JsonNull ||
              data.boundaryGeoJson === undefined
                ? null
                : JSON.parse(JSON.stringify(data.boundaryGeoJson)),
            h3Coverage: Array.isArray(data.h3Coverage)
              ? [...data.h3Coverage]
              : [],
            h3Resolution: data.h3Resolution ?? null,
            survival90SweptAt: data.survival90SweptAt
              ? new Date(data.survival90SweptAt.getTime())
              : null,
            survival365SweptAt: data.survival365SweptAt
              ? new Date(data.survival365SweptAt.getTime())
              : null,
            sweepEmptyTranchesToGlobal:
              data.sweepEmptyTranchesToGlobal ?? false,
            rolloverCycle: data.rolloverCycle ?? 0,
            maxRolloverCycles: data.maxRolloverCycles ?? 2,
            taxRateApplied: data.taxRateApplied ?? 0.1,
            rolledFromBountyId: data.rolledFromBountyId ?? null,
            rolledFromStage: data.rolledFromStage ?? null,
          };
          bounties.push(row);
          return cloneBounty(row);
        },
      ),
      updateMany: vi.fn(
        async (args: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const bounty of bounties) {
            if (!matchesBountyWhere(bounty, args.where)) continue;
            count += 1;
            if (typeof args.data.bountyClaimed === "number") {
              bounty.bountyClaimed = args.data.bountyClaimed;
            } else {
              const claimed = args.data.bountyClaimed as
                | { increment?: number }
                | undefined;
              if (claimed?.increment) {
                bounty.bountyClaimed += claimed.increment;
              }
            }
            if (args.data.survival90SweptAt instanceof Date) {
              bounty.survival90SweptAt = new Date(
                args.data.survival90SweptAt.getTime(),
              );
            }
            if (args.data.survival365SweptAt instanceof Date) {
              bounty.survival365SweptAt = new Date(
                args.data.survival365SweptAt.getTime(),
              );
            }
          }
          return { count };
        },
      ),
    },
    bountyTrancheReward: {
      findMany: vi.fn(
        async (args: {
          where?: { localBountyId?: string; stage?: string };
        }) =>
          tranches.filter(
            (row) =>
              (args.where?.localBountyId === undefined ||
                row.localBountyId === args.where.localBountyId) &&
              (args.where?.stage === undefined ||
                row.stage === args.where.stage),
          ),
      ),
      count: vi.fn(
        async (args: {
          where: {
            localBountyId: string;
            stage: string;
            OR?: unknown;
          };
        }) =>
          tranches.filter(
            (row) =>
              row.localBountyId === args.where.localBountyId &&
              row.stage === args.where.stage &&
              (row.treesPlanted > 0 || row.treesVerified > 0),
          ).length,
      ),
    },
    participantReward: {
      count: vi.fn(
        async (args: {
          where: {
            localBountyId: string;
            isClaimed?: boolean;
            OR?: unknown;
          };
        }) =>
          participantRewards.filter(
            (row) =>
              row.localBountyId === args.where.localBountyId &&
              (args.where.isClaimed === undefined ||
                row.isClaimed === args.where.isClaimed) &&
              (row.treesPlanted > 0 || row.treesVerified > 0),
          ).length,
      ),
    },
    tree: {
      count: vi.fn(
        async (args: { where: Record<string, unknown> }) =>
          trees.filter((tree) => matchesTreeWhere(tree, args.where)).length,
      ),
    },
    pot: {
      updateMany: vi.fn(
        async (args: {
          where: { name: string };
          data: { balance: { increment: number } };
        }) => {
          if (!pots.has(args.where.name)) return { count: 0 };
          pots.set(
            args.where.name,
            (pots.get(args.where.name) ?? 0) +
              args.data.balance.increment,
          );
          return { count: 1 };
        },
      ),
    },
    $transaction: vi.fn(
      async (
        fn: (tx: typeof client) => Promise<unknown>,
        options?: unknown,
      ) => {
        transactionCalls.push(options);
        return fn(client);
      },
    ),
    transactionCalls,
  };

  return { prisma: client, bounties, tranches, pots, trees };
}

const POT_NAME = "Planter / Verifier Rewards Pot";

describe("sweepExpiredBountyTranches finality, empty tranches, dust, and QUICK_PLANTING", () => {
  it("holds PLANTING and SURVIVAL_90D sweeps while pending verification exists", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 121 * DAY_MS),
        },
      ],
      trees: [
        {
          localBountyId: "bounty-1",
          milestones: [{ stage: "PLANTING", status: "OPEN_JURY" }],
        },
      ],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 10,
      survival90SweptAt: null,
      survival365SweptAt: null,
    });
    expect(fake.pots.get(POT_NAME)).toBe(5);
  });

  it("holds SURVIVAL_90D sweep while an open survival window exists, but abandoned AWAITING_EVIDENCE does not freeze it", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const openWindow = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 37,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 121 * DAY_MS),
        },
      ],
      tranches: [
        {
          id: "planting-claimed",
          localBountyId: "bounty-1",
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 27,
        },
      ],
      trees: [
        {
          localBountyId: "bounty-1",
          dateVerified: new Date(NOW.getTime() - 10 * DAY_MS),
          milestones: [
            {
              stage: "PLANTING",
              status: "VERIFIED_AUTHENTIC",
              legacyGrandfathered: false,
            },
            {
              stage: "SURVIVAL_90D",
              status: "AWAITING_EVIDENCE",
              windowClosesAt: new Date(NOW.getTime() + 5 * DAY_MS),
            },
          ],
        },
      ],
      pots: { [POT_NAME]: 5 },
    });

    const held = await sweepExpiredBountyTranches(openWindow.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(held).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(openWindow.bounties[0]).toMatchObject({
      bountyClaimed: 37,
      survival90SweptAt: null,
    });
    expect(openWindow.pots.get(POT_NAME)).toBe(5);

    const abandoned = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 37,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 121 * DAY_MS),
          sweepEmptyTranchesToGlobal: true,
        },
      ],
      tranches: [
        {
          id: "planting-claimed",
          localBountyId: "bounty-1",
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 27,
        },
      ],
      trees: [
        {
          localBountyId: "bounty-1",
          milestones: [
            {
              stage: "PLANTING",
              status: "AWAITING_EVIDENCE",
              windowClosesAt: null,
            },
          ],
        },
      ],
      pots: { [POT_NAME]: 5 },
    });

    const swept = await sweepExpiredBountyTranches(abandoned.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(swept).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 1,
      swept365Count: 0,
      totalSweptPi: 31.5,
    });
    expect(abandoned.bounties[0]).toMatchObject({
      bountyClaimed: 68.5,
      survival90SweptAt: NOW,
    });
  });

  it("sweeps an empty PLANTING tranche idempotently", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 10,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - DAY_MS),
        },
      ],
      pots: { [POT_NAME]: 5 },
    });
    const options = {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    };

    const first = await sweepExpiredBountyTranches(fake.prisma as never, options);
    expect(first).toMatchObject({
      sweptPlantingCount: 1,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 27,
    });
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 37,
      survival90SweptAt: null,
      survival365SweptAt: null,
    });
    expect(fake.pots.get(POT_NAME)).toBe(32);

    const second = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );
    expect(second).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 37,
      survival90SweptAt: null,
    });
    expect(fake.pots.get(POT_NAME)).toBe(32);
  });

  it("sweeps 7-way PLANTING stroop dust idempotently without stamping survival90SweptAt", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 36.9999994,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - DAY_MS),
        },
      ],
      tranches: [
        ...Array.from({ length: 6 }, (_, index) => ({
          id: `planting-${index}`,
          localBountyId: "bounty-1",
          stage: "PLANTING" as const,
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 3.8571428,
        })),
        {
          id: "planting-7",
          localBountyId: "bounty-1",
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 3.8571426,
        },
      ],
      pots: { [POT_NAME]: 0 },
    });
    const options = {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    };

    const first = await sweepExpiredBountyTranches(fake.prisma as never, options);
    expect(first).toMatchObject({
      sweptPlantingCount: 1,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
    });
    expect(first.totalSweptPi).toBeCloseTo(0.0000006, 10);
    expect(fake.bounties[0]?.bountyClaimed).toBeCloseTo(37, 7);
    expect(fake.bounties[0]?.survival90SweptAt).toBeNull();
    expect(fake.bounties[0]?.survival365SweptAt).toBeNull();
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(0.0000006, 10);

    const second = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );
    expect(second).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.bounties[0]?.bountyClaimed).toBeCloseTo(37, 7);
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(0.0000006, 10);
    expect(fake.bounties[0]?.survival90SweptAt).toBeNull();
  });

  it("sweeps an empty QUICK_PLANTING bounty remainder idempotently", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-quick",
          totalBounty: 5,
          bountyClaimed: 0.5,
          paymentId: "pay-fund",
          mode: "QUICK_PLANTING",
          endDate: new Date(NOW.getTime() - DAY_MS),
        },
      ],
      pots: { [POT_NAME]: 1 },
    });
    const options = {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    };

    const first = await sweepExpiredBountyTranches(fake.prisma as never, options);
    expect(first).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 1,
      totalSweptPi: 4.5,
    });
    expect(fake.bounties[0]?.bountyClaimed).toBe(5);
    expect(fake.pots.get(POT_NAME)).toBe(5.5);

    const second = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );
    expect(second).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.bounties[0]?.bountyClaimed).toBe(5);
    expect(fake.pots.get(POT_NAME)).toBe(5.5);
  });

  it("sweeps an all-claimed QUICK_PLANTING remainder/dust idempotently", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-quick",
          totalBounty: 5,
          bountyClaimed: 4.9999994,
          paymentId: "pay-fund",
          mode: "QUICK_PLANTING",
          endDate: new Date(NOW.getTime() - DAY_MS),
        },
      ],
      participantRewards: [
        {
          id: "reward-1",
          localBountyId: "bounty-quick",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 4.4999994,
        },
      ],
      pots: { [POT_NAME]: 0 },
    });
    const options = {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    };

    const first = await sweepExpiredBountyTranches(fake.prisma as never, options);
    expect(first).toMatchObject({
      sweptQuickCount: 1,
    });
    expect(first.totalSweptPi).toBeCloseTo(0.0000006, 10);
    expect(fake.bounties[0]?.bountyClaimed).toBeCloseTo(5, 7);
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(0.0000006, 10);

    const second = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );
    expect(second).toMatchObject({
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.bounties[0]?.bountyClaimed).toBeCloseTo(5, 7);
  });

  it("holds QUICK_PLANTING sweep while unclaimed active rewards or pending trees exist", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const unclaimed = createSweepPrisma({
      bounties: [
        {
          id: "bounty-quick",
          totalBounty: 5,
          bountyClaimed: 0.5,
          paymentId: "pay-fund",
          mode: "QUICK_PLANTING",
          endDate: new Date(NOW.getTime() - DAY_MS),
        },
      ],
      participantRewards: [
        {
          id: "reward-1",
          localBountyId: "bounty-quick",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: false,
        },
      ],
      pots: { [POT_NAME]: 0 },
    });

    expect(
      await sweepExpiredBountyTranches(unclaimed.prisma as never, {
        treeRewardPotName: POT_NAME,
        localBountyTax: localBountyLogicConfig.tax,
        now: () => NOW,
      }),
    ).toMatchObject({ sweptQuickCount: 0, totalSweptPi: 0 });
    expect(unclaimed.bounties[0]?.bountyClaimed).toBe(0.5);

    const pending = createSweepPrisma({
      bounties: [
        {
          id: "bounty-quick",
          totalBounty: 5,
          bountyClaimed: 0.5,
          paymentId: "pay-fund",
          mode: "QUICK_PLANTING",
          endDate: new Date(NOW.getTime() - DAY_MS),
        },
      ],
      trees: [
        {
          localBountyId: "bounty-quick",
          milestones: [{ stage: "PLANTING", status: "OPEN_JURY" }],
        },
      ],
      pots: { [POT_NAME]: 0 },
    });

    expect(
      await sweepExpiredBountyTranches(pending.prisma as never, {
        treeRewardPotName: POT_NAME,
        localBountyTax: localBountyLogicConfig.tax,
        now: () => NOW,
      }),
    ).toMatchObject({ sweptQuickCount: 0, totalSweptPi: 0 });
    expect(pending.bounties[0]?.bountyClaimed).toBe(0.5);
  });

  it("skips SURVIVAL_ESCROW bounties whose claimed tranche row has claimedAmount null", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 37,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 411 * DAY_MS),
        },
      ],
      tranches: [
        {
          id: "legacy-claimed",
          localBountyId: "bounty-1",
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: null,
        },
      ],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 37,
      survival90SweptAt: null,
      survival365SweptAt: null,
    });
    expect(fake.pots.get(POT_NAME)).toBe(5);
  });

  it("stamps zero-delta empty SURVIVAL_90D and SURVIVAL_365D stages and stays idempotent", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 0.0000001,
          bountyClaimed: 0,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 411 * DAY_MS),
        },
      ],
      pots: { [POT_NAME]: 0 },
    });
    const options = {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    };

    const first = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );
    expect(first).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 1,
      swept365Count: 1,
      sweptQuickCount: 0,
    });
    expect(first.totalSweptPi).toBeCloseTo(0.0000001, 10);
    expect(fake.bounties[0]?.bountyClaimed).toBeCloseTo(0.0000001, 10);
    expect(fake.bounties[0]).toMatchObject({
      survival90SweptAt: NOW,
      survival365SweptAt: NOW,
    });
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(0.0000001, 10);

    const transactionCountAfterFirst =
      fake.prisma.$transaction.mock.calls.length;
    const second = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );
    expect(second).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.prisma.$transaction.mock.calls.length).toBe(
      transactionCountAfterFirst,
    );
    expect(fake.bounties[0]).toMatchObject({
      survival90SweptAt: NOW,
      survival365SweptAt: NOW,
    });
  });

  it("skips opening a transaction when nothing remains and no unlocked survival stage is unstamped", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 100,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - DAY_MS),
        },
      ],
      pots: { [POT_NAME]: 0 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.prisma.$transaction).not.toHaveBeenCalled();
  });

  it("skips a fully settled survival bounty with claimed active survival rows without tree.count queries or updates", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 100,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 411 * DAY_MS),
        },
      ],
      tranches: [
        {
          id: "planting-claimed",
          localBountyId: "bounty-1",
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 27,
        },
        {
          id: "survival-90-claimed",
          localBountyId: "bounty-1",
          stage: "SURVIVAL_90D",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 31.5,
        },
        {
          id: "survival-365-claimed",
          localBountyId: "bounty-1",
          stage: "SURVIVAL_365D",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 31.5,
        },
      ],
      pots: { [POT_NAME]: 0 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.prisma.tree.count).not.toHaveBeenCalled();
    expect(fake.prisma.localBounty.updateMany).not.toHaveBeenCalled();
    expect(fake.prisma.pot.updateMany).not.toHaveBeenCalled();
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 100,
      survival90SweptAt: null,
      survival365SweptAt: null,
    });
  });

  it("clamps the swept delta to remainingStroops so bountyClaimed never exceeds totalBounty", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 50,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 121 * DAY_MS),
          sweepEmptyTranchesToGlobal: true,
        },
      ],
      tranches: [
        {
          id: "overclaimed-365",
          localBountyId: "bounty-1",
          stage: "SURVIVAL_365D",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 40,
        },
      ],
      pots: { [POT_NAME]: 0 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 1,
      swept90Count: 1,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 50,
    });
    expect(fake.bounties[0]?.bountyClaimed).toBeCloseTo(100, 7);
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(50, 7);
  });

  it("clamps each stage to the remaining budget so zero-budget sweeps do not count PLANTING but still stamp an empty SURVIVAL_90D stage", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        {
          id: "bounty-1",
          totalBounty: 100,
          bountyClaimed: 100,
          paymentId: "pay-fund",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() - 121 * DAY_MS),
        },
      ],
      pots: { [POT_NAME]: 0 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 1,
      swept365Count: 0,
      sweptQuickCount: 0,
      totalSweptPi: 0,
    });
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 100,
      survival90SweptAt: NOW,
      survival365SweptAt: null,
    });
    expect(fake.bounties[0]?.bountyClaimed).toBeLessThanOrEqual(100);
    expect(fake.pots.get(POT_NAME)).toBe(0);
    expect(fake.prisma.pot.updateMany).not.toHaveBeenCalled();
  });
});

describe("Auto-Replant Rollover default", () => {
  const PARENT_END_DATE = new Date(NOW.getTime() - 121 * DAY_MS);
  const PARENT_START_DATE = new Date(
    PARENT_END_DATE.getTime() - 30 * DAY_MS,
  );

  function rolloverSeed(
    overrides: Partial<SweepSeedBounty> = {},
  ): SweepSeedBounty {
    return {
      id: "parent-1",
      title: "Nairobi Green Belt",
      description: "Plant trees together",
      radius: 12,
      centerLatitude: -1.2921,
      centerLongitude: 36.8219,
      location: "Nairobi",
      creatorId: "creator-1",
      totalBounty: 100,
      bountyClaimed: 37,
      paymentId: "pay-fund",
      mode: "SURVIVAL_ESCROW",
      startDate: PARENT_START_DATE,
      endDate: PARENT_END_DATE,
      sweepEmptyTranchesToGlobal: false,
      rolloverCycle: 0,
      maxRolloverCycles: survivalEscrowConfig.maxRolloverCycles,
      taxRateApplied: localBountyLogicConfig.tax,
      ...overrides,
    };
  }

  function plantingClaimedTranche(localBountyId = "parent-1") {
    return {
      id: `${localBountyId}-planting-claimed`,
      localBountyId,
      stage: "PLANTING" as const,
      treesPlanted: 1,
      treesVerified: 0,
      isClaimed: true,
      claimedAmount: 27,
    };
  }

  it("rolls an empty SURVIVAL_90D tranche into a tax-exempt child without crediting treeRewardPot", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [rolloverSeed()],
      tranches: [plantingClaimedTranche()],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 1,
      swept365Count: 0,
      rolledOver90Count: 1,
      rolledOver365Count: 0,
      totalSweptPi: 0,
      totalRolledOverPi: 31.5,
    });
    const parent = fake.bounties.find((item) => item.id === "parent-1");
    expect(parent).toMatchObject({
      bountyClaimed: 68.5,
      survival90SweptAt: NOW,
      survival365SweptAt: null,
    });
    expect(parent?.endDate).toEqual(PARENT_END_DATE);
    expect(fake.pots.get(POT_NAME)).toBe(5);
    expect(fake.prisma.pot.updateMany).not.toHaveBeenCalled();
    expect(fake.bounties).toHaveLength(2);

    const child = fake.bounties.find(
      (item) => item.rolledFromBountyId === "parent-1",
    );
    expect(child).toMatchObject({
      title: "Nairobi Green Belt (Replant #1)",
      description: "Plant trees together",
      totalBounty: 31.5,
      bountyClaimed: 0,
      mode: "SURVIVAL_ESCROW",
      paymentId: "rollover:parent-1:SURVIVAL_90D",
      creatorId: "creator-1",
      radius: 12,
      centerLatitude: -1.2921,
      centerLongitude: 36.8219,
      location: "Nairobi",
      sweepEmptyTranchesToGlobal: false,
      rolloverCycle: 1,
      maxRolloverCycles: 2,
      rolledFromBountyId: "parent-1",
      rolledFromStage: "SURVIVAL_90D",
      taxRateApplied: 0,
      survival90SweptAt: null,
      survival365SweptAt: null,
    });
    expect(child?.startDate).toEqual(NOW);
    expect(
      (child?.endDate.getTime() ?? 0) -
        (child?.startDate.getTime() ?? 0),
    ).toBe(30 * DAY_MS);
  });

  it("is strictly idempotent across repeat sweep runs", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [rolloverSeed()],
      tranches: [plantingClaimedTranche()],
      pots: { [POT_NAME]: 5 },
    });
    const options = {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    };

    const first = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );
    expect(first.rolledOver90Count).toBe(1);
    const bountyCountAfterFirst = fake.bounties.length;
    expect(bountyCountAfterFirst).toBe(2);

    const second = await sweepExpiredBountyTranches(
      fake.prisma as never,
      options,
    );
    expect(second).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 0,
      swept365Count: 0,
      rolledOver90Count: 0,
      rolledOver365Count: 0,
      totalSweptPi: 0,
      totalRolledOverPi: 0,
    });
    expect(fake.bounties).toHaveLength(bountyCountAfterFirst);
    expect(
      fake.bounties.find((item) => item.id === "parent-1")?.bountyClaimed,
    ).toBe(68.5);
    expect(fake.pots.get(POT_NAME)).toBe(5);
  });

  it("pays 100% of a tax-exempt child totalBounty across 30/35/35 tranches (zero double-taxation)", () => {
    const childTotalBounty = 31.5;
    const endDate = new Date(NOW.getTime() - 411 * DAY_MS);
    const stageCases = [
      { stage: "PLANTING" as const, expected: 9.45 },
      { stage: "SURVIVAL_90D" as const, expected: 11.025 },
      { stage: "SURVIVAL_365D" as const, expected: 11.025 },
    ];

    let sum = 0;
    for (const { stage, expected } of stageCases) {
      const snapshot: SurvivalTrancheClaimSnapshot = {
        reward: {
          id: `tranche-${stage}`,
          userId: CALLER.id,
          uid: CALLER.uid,
          stage,
          isClaimed: false,
          treesPlanted: 1,
          treesVerified: 0,
          claimedAmount: null,
          bounty: {
            id: "child-1",
            totalBounty: childTotalBounty,
            bountyClaimed: 0,
            paymentId: "rollover:parent-1:SURVIVAL_90D",
            mode: "SURVIVAL_ESCROW",
            endDate,
            survival90SweptAt: null,
            survival365SweptAt: null,
            taxRateApplied: 0,
            stageRewards: [
              {
                userId: CALLER.id,
                treesPlanted: 1,
                treesVerified: 0,
                isClaimed: false,
                claimedAmount: null,
              },
            ],
          },
        },
      };
      const decision = decideSurvivalTrancheClaim(snapshot, CALLER.id, NOW);
      expect(decision).toEqual({
        action: "claim",
        amount: expected,
        uid: CALLER.uid,
      });
      if (decision.action === "claim") {
        sum += decision.amount;
      }
    }
    expect(sum).toBeCloseTo(childTotalBounty, 7);
  });

  it("sweeps a cycle-2 child survival tranche cleanly to the global treeRewardPot", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        rolloverSeed({
          id: "child-2",
          title: "Replanted Drive",
          totalBounty: 31.5,
          bountyClaimed: 0,
          paymentId: "rollover:parent-1:SURVIVAL_90D",
          rolloverCycle: 2,
          rolledFromBountyId: "parent-1",
          rolledFromStage: "SURVIVAL_90D",
          taxRateApplied: 0,
        }),
      ],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 1,
      swept90Count: 1,
      swept365Count: 0,
      rolledOver90Count: 0,
      rolledOver365Count: 0,
    });
    expect(result.totalSweptPi).toBeCloseTo(20.475, 7);
    expect(result.totalRolledOverPi).toBe(0);
    expect(fake.bounties).toHaveLength(1);
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 20.475,
      survival90SweptAt: NOW,
      survival365SweptAt: null,
    });
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(25.475, 7);
  });

  it("sweeps directly to treeRewardPot when sweepEmptyTranchesToGlobal is opted in", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        rolloverSeed({ sweepEmptyTranchesToGlobal: true }),
      ],
      tranches: [plantingClaimedTranche()],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 0,
      swept90Count: 1,
      rolledOver90Count: 0,
      totalSweptPi: 31.5,
      totalRolledOverPi: 0,
    });
    expect(fake.bounties).toHaveLength(1);
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(36.5, 7);
    expect(fake.bounties[0]).toMatchObject({
      bountyClaimed: 68.5,
      survival90SweptAt: NOW,
    });
  });

  it("sweeps sub-1-Pi dust directly to treeRewardPot without spawning a child", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [
        rolloverSeed({
          id: "dust-parent",
          totalBounty: 2,
          bountyClaimed: 0.2,
          sweepEmptyTranchesToGlobal: false,
        }),
      ],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      sweptPlantingCount: 1,
      swept90Count: 1,
      rolledOver90Count: 0,
      totalRolledOverPi: 0,
    });
    expect(result.totalSweptPi).toBeCloseTo(1.17, 7);
    expect(fake.bounties).toHaveLength(1);
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(6.17, 7);
    expect(fake.bounties[0]?.bountyClaimed).toBeCloseTo(1.37, 7);
  });

  it("does not roll over a stage with active claimed rows and sweeps its remainder to global", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [rolloverSeed({ bountyClaimed: 47 })],
      tranches: [
        plantingClaimedTranche(),
        {
          id: "survival-90-claimed",
          localBountyId: "parent-1",
          stage: "SURVIVAL_90D",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 10,
        },
      ],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      swept90Count: 1,
      rolledOver90Count: 0,
      totalSweptPi: 21.5,
      totalRolledOverPi: 0,
    });
    expect(fake.bounties).toHaveLength(1);
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(26.5, 7);
  });

  it("sweeps all-claimed tranche dust directly to treeRewardPot", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [rolloverSeed({ bountyClaimed: 68 })],
      tranches: [
        plantingClaimedTranche(),
        {
          id: "survival-90-claimed",
          localBountyId: "parent-1",
          stage: "SURVIVAL_90D",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: true,
          claimedAmount: 31,
        },
      ],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      swept90Count: 1,
      rolledOver90Count: 0,
      totalRolledOverPi: 0,
    });
    expect(result.totalSweptPi).toBeCloseTo(0.5, 7);
    expect(fake.bounties).toHaveLength(1);
    expect(fake.pots.get(POT_NAME)).toBeCloseTo(5.5, 7);
    expect(fake.bounties[0]?.bountyClaimed).toBeCloseTo(68.5, 7);
  });

  it("clamps replant child windows to 14-90 days and safely truncates titles to 60 chars", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const longTitle = "A".repeat(60);
    const fake = createSweepPrisma({
      bounties: [
        rolloverSeed({
          id: "short-window",
          title: longTitle,
          startDate: new Date(PARENT_END_DATE.getTime() - 5 * DAY_MS),
        }),
        rolloverSeed({
          id: "long-window",
          title: "Long Drive",
          startDate: new Date(PARENT_END_DATE.getTime() - 180 * DAY_MS),
        }),
      ],
      tranches: [
        plantingClaimedTranche("short-window"),
        plantingClaimedTranche("long-window"),
      ],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result).toMatchObject({
      rolledOver90Count: 2,
      totalRolledOverPi: 63,
      totalSweptPi: 0,
    });
    const shortChild = fake.bounties.find(
      (item) => item.rolledFromBountyId === "short-window",
    );
    expect(shortChild?.title.length).toBeLessThanOrEqual(60);
    expect(shortChild?.title).toContain("(Replant #1)");
    expect(
      (shortChild?.endDate.getTime() ?? 0) -
        (shortChild?.startDate.getTime() ?? 0),
    ).toBe(survivalEscrowConfig.minRolloverWindowDays * DAY_MS);

    const longChild = fake.bounties.find(
      (item) => item.rolledFromBountyId === "long-window",
    );
    expect(
      (longChild?.endDate.getTime() ?? 0) -
        (longChild?.startDate.getTime() ?? 0),
    ).toBe(survivalEscrowConfig.maxRolloverWindowDays * DAY_MS);
  });

  it("claims all 3 tranches of a tax-exempt rollover child for 100% payout with zero double-taxation", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const fake = createSweepPrisma({
      bounties: [rolloverSeed()],
      tranches: [plantingClaimedTranche()],
      pots: { [POT_NAME]: 0 },
    });

    const swept = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });
    const child = fake.bounties.find(
      (item) => item.rolledFromBountyId === "parent-1",
    );
    expect(child).toBeDefined();
    if (!child) return;
    expect(child.taxRateApplied).toBe(0);
    expect(swept.totalRolledOverPi).toBeCloseTo(child.totalBounty, 7);

    const claimTime = new Date(child.endDate.getTime() + 411 * DAY_MS);
    let bountyClaimed = 0;
    const stageClaims: { stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D"; amount: number }[] = [];

    for (const stage of [
      "PLANTING",
      "SURVIVAL_90D",
      "SURVIVAL_365D",
    ] as const) {
      const snapshot: SurvivalTrancheClaimSnapshot = {
        reward: {
          id: `child-${stage}`,
          userId: CALLER.id,
          uid: CALLER.uid,
          stage,
          isClaimed: false,
          treesPlanted: 1,
          treesVerified: 0,
          claimedAmount: null,
          bounty: {
            id: child.id,
            totalBounty: child.totalBounty,
            bountyClaimed,
            paymentId: child.paymentId,
            mode: "SURVIVAL_ESCROW",
            endDate: child.endDate,
            survival90SweptAt: null,
            survival365SweptAt: null,
            taxRateApplied: 0,
            stageRewards: [
              {
                userId: CALLER.id,
                treesPlanted: 1,
                treesVerified: 0,
                isClaimed: false,
                claimedAmount: null,
              },
            ],
          },
        },
      };
      const decision = decideSurvivalTrancheClaim(
        snapshot,
        CALLER.id,
        claimTime,
      );
      expect(decision, stage).toMatchObject({ action: "claim" });
      if (decision.action === "claim") {
        stageClaims.push({ stage, amount: decision.amount });
        bountyClaimed += decision.amount;
      }
    }

    expect(stageClaims.map((item) => item.stage)).toEqual([
      "PLANTING",
      "SURVIVAL_90D",
      "SURVIVAL_365D",
    ]);
    const totalPaid = stageClaims.reduce(
      (sum, item) => sum + item.amount,
      0,
    );
    expect(totalPaid).toBeCloseTo(child.totalBounty, 7);
    expect(bountyClaimed).toBeCloseTo(child.totalBounty, 7);
    expect(stageClaims[0]?.amount).toBeCloseTo(child.totalBounty * 0.3, 7);
    expect(stageClaims[1]?.amount).toBeCloseTo(child.totalBounty * 0.35, 7);
    expect(stageClaims[2]?.amount).toBeCloseTo(child.totalBounty * 0.35, 7);
  });

  it("preserves parent polygon boundaryGeoJson, h3Coverage, and h3Resolution verbatim on rollover children", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const [cell] = getZoneGridCells(-1.2921, 36.8219, 0);
    const boundaryGeoJson = cellsToGeoJsonBoundary([cell]);
    const h3Coverage = [cell, "8828308281fffff"];
    const fake = createSweepPrisma({
      bounties: [
        rolloverSeed({
          boundaryGeoJson,
          h3Coverage,
          h3Resolution: 8,
        }),
      ],
      tranches: [plantingClaimedTranche()],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result.rolledOver90Count).toBe(1);
    const child = fake.bounties.find(
      (item) => item.rolledFromBountyId === "parent-1",
    );
    expect(child?.boundaryGeoJson).toEqual(boundaryGeoJson);
    expect(child?.h3Coverage).toEqual(h3Coverage);
    expect(child?.h3Resolution).toBe(8);
  });

  it("preserves parent circle null boundaryGeoJson, h3Coverage, and h3Resolution on rollover children", async () => {
    const { sweepExpiredBountyTranches } = await import(
      "@/lib/payments/adapters"
    );
    const h3Coverage = getZoneGridCells(-1.2921, 36.8219, 1);
    const fake = createSweepPrisma({
      bounties: [
        rolloverSeed({
          boundaryGeoJson: null,
          h3Coverage,
          h3Resolution: 8,
        }),
      ],
      tranches: [plantingClaimedTranche()],
      pots: { [POT_NAME]: 5 },
    });

    const result = await sweepExpiredBountyTranches(fake.prisma as never, {
      treeRewardPotName: POT_NAME,
      localBountyTax: localBountyLogicConfig.tax,
      now: () => NOW,
    });

    expect(result.rolledOver90Count).toBe(1);
    const child = fake.bounties.find(
      (item) => item.rolledFromBountyId === "parent-1",
    );
    expect(child?.boundaryGeoJson).toBeNull();
    expect(child?.h3Coverage).toEqual(h3Coverage);
    expect(child?.h3Resolution).toBe(8);

    const childCreate = fake.prisma.localBounty.create.mock.calls.find(
      (call) => {
        const data = (call[0] as { data?: { rolledFromBountyId?: string | null } })
          .data;
        return data?.rolledFromBountyId === "parent-1";
      },
    )?.[0] as { data: { boundaryGeoJson?: unknown } } | undefined;
    expect(childCreate?.data.boundaryGeoJson).toBe(Prisma.DbNull);
  });
});
