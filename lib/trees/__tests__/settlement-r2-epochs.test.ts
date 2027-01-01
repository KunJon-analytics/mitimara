import { describe, expect, it } from "vitest";

import {
  epochShareWeights,
  getLocalVerifyShareWeight,
  operationalPointsConfig,
  POLICING_REWARDS,
} from "@/config/rules";
import { createPrismaTreeStores } from "@/lib/trees/adapters";
import {
  applyEpochShareRevocations,
  applyEpochShares,
  applyReferralActivation,
  getOpenEpochContext,
  getOpenEpochId,
} from "@/lib/trees/adapters/shared";
import {
  planMilestoneSettlement,
  planReportResolution,
} from "@/lib/trees/rules";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import type {
  MilestoneStage,
  VerificationChannel,
} from "@/lib/trees/types";
import type { EpochShareWeights } from "@/types/config";

import {
  ADMIN,
  CODE,
  NOW,
  OUTSIDER,
  PLANTER,
  RESOLUTION_NOTES,
  RESOLUTION_NOW,
  VERIFIER,
  argsAt,
  createPrismaMock,
  daysFromNow,
  makeBounty,
  makeDisputePanelAssignment,
  makeDisputePanelVote,
  makeMedia,
  makeMilestone,
  makeMilestoneVerification,
  makeReport,
  makeReportResolutionSnapshot,
  makeReward,
  makeTree,
  makeUser,
} from "./fixtures";

const DAY_MS = 24 * 60 * 60 * 1000;
const REFERRER_ID = "referrer-1";

function openEpoch(overrides: Record<string, unknown> = {}) {
  return {
    id: "epoch-1",
    epochNumber: 1,
    status: "OPEN" as const,
    startsAt: daysFromNow(-1),
    endsAt: daysFromNow(27),
    workBudgetPi: 100,
    policingBudgetPi: 10,
    referralBudgetPi: 10,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeEpochShare(overrides: Record<string, unknown> = {}) {
  return {
    id: "share-1",
    epochId: "epoch-1",
    userId: PLANTER.id,
    pool: "WORK" as const,
    sourceType: "MILESTONE_PLANTING" as const,
    sourceId: "milestone-1",
    shares: epochShareWeights.planting,
    status: "ACTIVE" as const,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function localSeed(overrides: Record<string, unknown> = {}) {
  return {
    users: [
      makeUser({
        points: 10,
        trustScore: 40,
        trustTier: "SEEDLING" as const,
        referrer: "referrer",
      }),
      makeUser({
        id: VERIFIER.id,
        username: VERIFIER.username,
        points: 20,
        trustScore: 40,
        trustTier: "SEEDLING" as const,
      }),
    ],
    trees: [
      makeTree({
        id: "tree-1",
        latitude: 0,
        longitude: 0,
        status: "LISTED",
      }),
    ],
    milestones: [
      makeMilestone({
        id: "milestone-1",
        status: "OPEN_LOCAL",
        openedLocalAt: NOW,
      }),
    ],
    milestoneVerifications: [
      makeMilestoneVerification({
        id: "mver-prior",
        verifierId: "verifier-prior",
        treeIsAuthentic: true,
      }),
    ],
    rewardEpochs: [openEpoch()],
    ...overrides,
  };
}

function submitLocal(
  harness: ReturnType<typeof createTestTreeHarness>,
  overrides: Record<string, unknown> = {},
) {
  return harness.stores.ports.lifecycle.submitLocalVerification(
    {
      callerId: VERIFIER.id,
      milestoneId: "milestone-1",
      latitude: 0,
      longitude: 0,
      isAuthentic: true,
      mediaUrl:
        "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
      mediaHandle: "handle-1",
      capturedLat: 0,
      capturedLng: 0,
      capturedAt: NOW,
      phash: null,
      exifStatus: "STRIPPED",
      exifTakenAt: null,
      exifLat: null,
      exifLng: null,
      distanceMeters: 0,
      aiContinuityMatched: true,
      ...overrides,
    },
    NOW,
  );
}

describe("R2 milestone settlement — operational points + epoch shares", () => {
  it("mints 30 WORK shares for an open-world authentic PLANTING and refunds stake plus a +5 operational refill", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({ points: 10, trustTier: "SEEDLING" }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
        ],
      }),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });

    const result = await submitLocal(harness);
    expect(result).toMatchObject({
      ok: true,
      settled: true,
      milestoneStatus: "VERIFIED_AUTHENTIC",
    });

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)?.points,
    ).toBe(10 + 5 + operationalPointsConfig.plantingRefill);
    expect(
      snapshot.users.find((user) => user.id === VERIFIER.id)?.points,
    ).toBe(20 - 3 + 3 + operationalPointsConfig.verifyRefill);

    const workShares = snapshot.epochShares.filter(
      (share) =>
        share.epochId === "epoch-1" &&
        share.pool === "WORK" &&
        share.status === "ACTIVE",
    );
    expect(workShares).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: PLANTER.id,
          sourceType: "MILESTONE_PLANTING",
          sourceId: "milestone-1",
          shares: epochShareWeights.planting,
        }),
        expect.objectContaining({
          userId: VERIFIER.id,
          sourceType: "LOCAL_VERIFY",
          sourceId: "milestone-1",
          shares: epochShareWeights.localVerify,
        }),
        expect.objectContaining({
          userId: "verifier-prior",
          sourceType: "LOCAL_VERIFY",
          sourceId: "milestone-1",
          shares: epochShareWeights.localVerify,
        }),
      ]),
    );
    expect(workShares).toHaveLength(3);
  });

  it("caps the operational refill at 500 while still preserving the full stake refund", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({ points: 498, trustTier: "SEEDLING" }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 500,
            trustTier: "SEEDLING",
          }),
        ],
      }),
    });

    const result = await submitLocal(harness);
    expect(result.ok).toBe(true);

    const snapshot = harness.stores.snapshot();
    // 498 + 5 stake refund = 503; refill is clamped to 0 because cap is 500.
    expect(snapshot.users.find((user) => user.id === PLANTER.id)?.points).toBe(
      503,
    );
    // 500 - 3 stake + 3 refund = 500; refill is clamped to 0.
    expect(
      snapshot.users.find((user) => user.id === VERIFIER.id)?.points,
    ).toBe(500);
  });

  it("mints 0 WORK shares for Local Bounty trees and increments SURVIVAL_ESCROW tranche rewards", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({ points: 10, trustTier: "SEEDLING" }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
        ],
        localBounties: [makeBounty({ mode: "SURVIVAL_ESCROW" })],
        trees: [
          makeTree({
            id: "tree-1",
            latitude: 0,
            longitude: 0,
            status: "LISTED",
            localBountyId: "bounty-1",
          }),
        ],
      }),
    });

    const result = await submitLocal(harness);
    expect(result.ok).toBe(true);

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.filter((share) => share.pool === "WORK"),
    ).toEqual([]);
    const tranches = snapshot.bountyTrancheRewards.filter(
      (reward) => reward.localBountyId === "bounty-1",
    );
    expect(tranches).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: PLANTER.id,
          stage: "PLANTING",
          treesPlanted: 1,
          treesVerified: 0,
          isClaimed: false,
        }),
        expect.objectContaining({
          userId: VERIFIER.id,
          stage: "PLANTING",
          treesPlanted: 0,
          treesVerified: 1,
          isClaimed: false,
        }),
      ]),
    );
    expect(snapshot.participantRewards).toEqual([]);
  });

  it("mints 0 WORK shares for QUICK_PLANTING Local Bounty trees and increments ParticipantReward", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({ points: 10, trustTier: "SEEDLING" }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
        ],
        localBounties: [makeBounty({ mode: "QUICK_PLANTING" })],
        trees: [
          makeTree({
            id: "tree-1",
            latitude: 0,
            longitude: 0,
            status: "LISTED",
            localBountyId: "bounty-1",
          }),
        ],
      }),
    });

    const result = await submitLocal(harness);
    expect(result.ok).toBe(true);

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.filter((share) => share.pool === "WORK"),
    ).toEqual([]);
    expect(snapshot.bountyTrancheRewards).toEqual([]);
    expect(snapshot.participantRewards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: PLANTER.id,
          localBountyId: "bounty-1",
          treesPlanted: 1,
          treesVerified: 0,
        }),
        expect.objectContaining({
          userId: VERIFIER.id,
          localBountyId: "bounty-1",
          treesPlanted: 0,
          treesVerified: 1,
        }),
      ]),
    );
  });

  it("mints 0 REFERRAL shares and does not stamp referral flags for Local Bounty trees", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({
            points: 10,
            trustTier: "SEEDLING",
            referrer: "referrer",
          }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
        ],
        localBounties: [makeBounty()],
        trees: [
          makeTree({
            id: "tree-1",
            latitude: 0,
            longitude: 0,
            status: "LISTED",
            localBountyId: "bounty-1",
          }),
        ],
      }),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });

    expect((await submitLocal(harness)).ok).toBe(true);

    const snapshot = harness.stores.snapshot();
    expect(snapshot.epochShares).toEqual([]);
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralActivatedAt ?? null,
    ).toBeNull();
  });

  it("activates a referral once on the planter's first authentic PLANTING and mints 10 REFERRAL shares", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({
            points: 10,
            trustTier: "SEEDLING",
            referrer: "referrer",
          }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
        ],
      }),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });

    const submitted = await submitLocal(harness);
    expect(submitted).toMatchObject({
      ok: true,
      settled: true,
      referralActivation: {
        referrerUserId: REFERRER_ID,
        referredUserId: PLANTER.id,
        sourceType: "REFERRAL_ACTIVATE",
        shares: epochShareWeights.referralActivate,
      },
    });

    let snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralActivatedAt,
    ).toEqual(NOW);
    let referralShares = snapshot.epochShares.filter(
      (share) => share.pool === "REFERRAL",
    );
    expect(referralShares).toEqual([
      expect.objectContaining({
        userId: REFERRER_ID,
        sourceType: "REFERRAL_ACTIVATE",
        sourceId: PLANTER.id,
        shares: epochShareWeights.referralActivate,
        epochId: "epoch-1",
      }),
    ]);

    // Second authentic PLANTING on another tree must not mint additional referral shares.
    const secondHarness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: snapshot.users.map((user) => ({
          ...user,
          referralActivatedAt:
            user.id === PLANTER.id ? NOW : user.referralActivatedAt,
        })),
        trees: [
          makeTree({
            id: "tree-2",
            latitude: 0,
            longitude: 0,
            status: "LISTED",
            planterId: PLANTER.id,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-2",
            treeId: "tree-2",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
          }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prior-2",
            milestoneId: "milestone-2",
            verifierId: "verifier-prior",
            treeIsAuthentic: true,
          }),
        ],
      }),
    });
    const secondPrior = secondHarness.stores.users.get("verifier-prior");
    secondHarness.stores.users.set("verifier-prior", {
      ...(secondPrior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });
    const second = await submitLocal(secondHarness, {
      milestoneId: "milestone-2",
    });
    expect(second.ok).toBe(true);
    snapshot = secondHarness.stores.snapshot();
    referralShares = snapshot.epochShares.filter(
      (share) => share.pool === "REFERRAL",
    );
    expect(referralShares).toEqual([]);
  });

  it("sets referralSurvivalBonusAt and mints 5 REFERRAL shares once on authentic SURVIVAL_90D", async () => {
    const survivalSeed = (treeId: string, milestoneId: string) => ({
      users: [
        makeUser({
          points: 10,
          trustTier: "SEEDLING",
          referrer: "referrer",
        }),
        makeUser({
          id: VERIFIER.id,
          username: VERIFIER.username,
          points: 20,
          trustScore: 40,
          trustTier: "SEEDLING",
        }),
        makeUser({
          id: REFERRER_ID,
          username: "referrer",
          points: 10,
        }),
      ],
      trees: [
        makeTree({
          id: treeId,
          latitude: 0,
          longitude: 0,
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: daysFromNow(-90),
          planterId: PLANTER.id,
        }),
      ],
      milestones: [
        makeMilestone({
          id: milestoneId,
          treeId,
          stage: "SURVIVAL_90D",
          status: "OPEN_LOCAL",
          openedLocalAt: NOW,
        }),
      ],
      milestoneVerifications: [
        makeMilestoneVerification({
          id: `mver-prior-${treeId}`,
          milestoneId,
          verifierId: "verifier-prior",
          treeIsAuthentic: true,
        }),
      ],
      rewardEpochs: [openEpoch()],
    });

    const harness = createTestTreeHarness({
      now: NOW,
      seed: survivalSeed("tree-90", "milestone-90"),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });

    const result = await submitLocal(harness, {
      milestoneId: "milestone-90",
    });
    expect(result.ok).toBe(true);

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralSurvivalBonusAt,
    ).toEqual(NOW);
    expect(
      snapshot.epochShares.filter((share) => share.pool === "REFERRAL"),
    ).toEqual([
      expect.objectContaining({
        userId: REFERRER_ID,
        sourceType: "REFERRAL_90D",
        sourceId: PLANTER.id,
        shares: epochShareWeights.referral90d,
        epochId: "epoch-1",
      }),
    ]);
    expect(
      snapshot.epochShares.find(
        (share) => share.sourceType === "MILESTONE_90D",
      ),
    ).toMatchObject({
      userId: PLANTER.id,
      shares: epochShareWeights.survival90d,
    });
  });
});

describe("Planter-fair WORK share weights & frozen epoch snapshots", () => {
  function planOpenWorldMilestone(input: {
    stage: MilestoneStage;
    channel: VerificationChannel;
    openEpochWeights?: Partial<EpochShareWeights> | null;
  }) {
    return planMilestoneSettlement(
      {
        openEpochId: "epoch-1",
        ...(input.openEpochWeights !== undefined
          ? { openEpochWeights: input.openEpochWeights }
          : {}),
        milestone: {
          id: "milestone-1",
          treeId: "tree-1",
          stage: input.stage,
          status: "VERIFIED_AUTHENTIC",
          stakeDebited: null,
        },
        tree: {
          id: "tree-1",
          planterId: PLANTER.id,
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: daysFromNow(-10),
          localBountyId: null,
          bountyMode: null,
          planterPoints: 10,
          planterTrustTier: "SEEDLING",
          planterReferrer: null,
          planterReferralActivatedAt: null,
          planterReferralSurvivalBonusAt: null,
          planterBountyReward: null,
          planterTrancheReward: null,
        },
        verifications: [
          {
            id: "mv-1",
            verifierId: VERIFIER.id,
            treeIsAuthentic: true,
            channel: input.channel,
            rewardSettled: false,
            stakeDebited: 0,
            verifierPoints: 20,
            bountyReward: null,
            trancheReward: null,
          },
        ],
      },
      NOW,
    );
  }

  it.each([
    {
      stage: "PLANTING" as const,
      sourceType: "MILESTONE_PLANTING" as const,
      planterShares: 30,
      localVerifyShares: 10,
    },
    {
      stage: "SURVIVAL_90D" as const,
      sourceType: "MILESTONE_90D" as const,
      planterShares: 35,
      localVerifyShares: 12,
    },
    {
      stage: "SURVIVAL_365D" as const,
      sourceType: "MILESTONE_365D" as const,
      planterShares: 35,
      localVerifyShares: 12,
    },
  ])(
    "mints $planterShares planter, $localVerifyShares local verify, and 1 jury verify on open-world $stage",
    ({ stage, sourceType, planterShares, localVerifyShares }) => {
      const localPlan = planOpenWorldMilestone({
        stage,
        channel: "LOCAL_PHYSICAL",
      });
      expect(localPlan.epochShares).toEqual([
        expect.objectContaining({
          userId: PLANTER.id,
          sourceType,
          shares: planterShares,
        }),
        expect.objectContaining({
          userId: VERIFIER.id,
          sourceType: "LOCAL_VERIFY",
          shares: localVerifyShares,
        }),
      ]);

      const juryPlan = planOpenWorldMilestone({
        stage,
        channel: "STEWARD_JURY",
      });
      expect(juryPlan.epochShares).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            userId: VERIFIER.id,
            sourceType: "JURY_VERIFY",
            shares: 1,
          }),
        ]),
      );
      expect(getLocalVerifyShareWeight(stage)).toBe(localVerifyShares);
    },
  );

  it("planMilestoneSettlement honors snapshot.openEpochWeights overrides instead of live config", () => {
    const legacyWeights = {
      localVerifyPlanting: 8,
      localVerifySurvival: 8,
      juryVerify: 3,
    };

    const planting = planOpenWorldMilestone({
      stage: "PLANTING",
      channel: "LOCAL_PHYSICAL",
      openEpochWeights: legacyWeights,
    });
    expect(planting.epochShares).toEqual([
      expect.objectContaining({
        userId: PLANTER.id,
        sourceType: "MILESTONE_PLANTING",
        shares: epochShareWeights.planting,
      }),
      expect.objectContaining({
        userId: VERIFIER.id,
        sourceType: "LOCAL_VERIFY",
        shares: 8,
      }),
    ]);

    const survivalJury = planOpenWorldMilestone({
      stage: "SURVIVAL_90D",
      channel: "STEWARD_JURY",
      openEpochWeights: legacyWeights,
    });
    expect(
      survivalJury.epochShares.find(
        (share) => share.sourceType === "JURY_VERIFY",
      )?.shares,
    ).toBe(3);

    const survivalLocal = planOpenWorldMilestone({
      stage: "SURVIVAL_365D",
      channel: "LOCAL_PHYSICAL",
      openEpochWeights: legacyWeights,
    });
    expect(
      survivalLocal.epochShares.find(
        (share) => share.sourceType === "LOCAL_VERIFY",
      )?.shares,
    ).toBe(8);
  });

  it("planReportResolution honors snapshot.openEpochWeights for restored WORK and POLICING shares", () => {
    const base = makeReportResolutionSnapshot(
      {
        isAuthentic: false,
        archivedAt: null,
        planterPoints: 10,
        localBountyId: null,
        planterBountyReward: null,
        milestones: [
          {
            stage: "PLANTING",
            status: "VERIFIED_FAKE",
            legacyGrandfathered: false,
          },
        ],
      },
      [],
    );
    const restored = planReportResolution(
      {
        ...base,
        openEpochId: "epoch-1",
        openEpochWeights: {
          planting: 20,
          localVerifyPlanting: 8,
          localVerifySurvival: 8,
          juryVerify: 3,
        },
        report: {
          ...base.report,
          milestoneId: "milestone-1",
          milestoneStage: "PLANTING",
          milestoneStatus: "VERIFIED_FAKE",
        },
        milestoneVerifications: [
          {
            verifierId: "v-local",
            treeIsAuthentic: true,
            channel: "LOCAL_PHYSICAL",
          },
          {
            verifierId: "v-jury",
            treeIsAuthentic: true,
            channel: "STEWARD_JURY",
          },
        ],
      },
      "AGREED",
      "admin-1",
      RESOLUTION_NOTES,
      RESOLUTION_NOW,
    );
    expect(restored.epochShares).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: base.tree.planterId,
          sourceType: "MILESTONE_PLANTING",
          shares: 20,
        }),
        expect.objectContaining({
          userId: "v-local",
          sourceType: "LOCAL_VERIFY",
          shares: 8,
        }),
        expect.objectContaining({
          userId: "v-jury",
          sourceType: "JURY_VERIFY",
          shares: 3,
        }),
      ]),
    );

    const realBase = makeReportResolutionSnapshot(
      {
        isAuthentic: true,
        archivedAt: null,
        planterPoints: 10,
        localBountyId: null,
        planterBountyReward: null,
        milestones: [
          {
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: false,
          },
        ],
      },
      [],
    );
    const upheld = planReportResolution(
      {
        ...realBase,
        openEpochId: "epoch-1",
        openEpochWeights: { policingReport: 7 },
        report: {
          ...realBase.report,
          milestoneId: "milestone-90",
          milestoneStage: "SURVIVAL_90D",
          milestoneStatus: "VERIFIED_AUTHENTIC",
        },
      },
      "AGREED",
      "admin-1",
      RESOLUTION_NOTES,
      RESOLUTION_NOW,
    );
    expect(
      upheld.epochShares.find(
        (share) => share.sourceType === "POLICING_REPORT",
      )?.shares,
    ).toBe(7);
  });

  it("planReportResolution uses the survival local verify weight for SURVIVAL_90D restorations", () => {
    const base = makeReportResolutionSnapshot(
      {
        isAuthentic: true,
        archivedAt: null,
        planterPoints: 10,
        localBountyId: null,
        planterBountyReward: null,
        milestones: [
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
        openEpochId: "epoch-1",
        report: {
          ...base.report,
          milestoneId: "milestone-90",
          milestoneStage: "SURVIVAL_90D",
          milestoneStatus: "VERIFIED_FAKE",
        },
        milestoneVerifications: [
          {
            verifierId: "v-local",
            treeIsAuthentic: true,
            channel: "LOCAL_PHYSICAL",
          },
          {
            verifierId: "v-jury",
            treeIsAuthentic: true,
            channel: "STEWARD_JURY",
          },
        ],
      },
      "AGREED",
      "admin-1",
      RESOLUTION_NOTES,
      RESOLUTION_NOW,
    );

    expect(plan.epochShares).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourceType: "MILESTONE_90D",
          shares: epochShareWeights.survival90d,
        }),
        expect.objectContaining({
          sourceType: "LOCAL_VERIFY",
          shares: epochShareWeights.localVerifySurvival,
        }),
        expect.objectContaining({
          sourceType: "JURY_VERIFY",
          shares: epochShareWeights.juryVerify,
        }),
      ]),
    );
  });

  it("in-memory stores honor open epoch workWeightsJson overrides and legacy fallback", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        rewardEpochs: [
          openEpoch({
            workWeightsJson: {
              localVerifyPlanting: 8,
              localVerifySurvival: 8,
              juryVerify: 3,
            },
          }),
        ],
      }),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });

    expect((await submitLocal(harness)).ok).toBe(true);

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.find(
        (share) =>
          share.userId === PLANTER.id &&
          share.sourceType === "MILESTONE_PLANTING",
      ),
    ).toMatchObject({ shares: epochShareWeights.planting });
    expect(
      snapshot.epochShares
        .filter(
          (share) =>
            share.sourceType === "LOCAL_VERIFY" &&
            share.sourceId === "milestone-1",
        )
        .map((share) => share.shares),
    ).toEqual([8, 8]);
  });

  it("in-memory stores honor fully frozen workWeightsJson on survival settlements", async () => {
    const frozenWeights = {
      planting: 20,
      survival90d: 25,
      survival365d: 25,
      localVerifyPlanting: 8,
      localVerifySurvival: 9,
      localVerify: 8,
      juryVerify: 3,
      honeypotPass: 2,
      policingReport: 7,
      disputePanel: 2,
      referralActivate: 7,
      referral90d: 3,
    };
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            latitude: 0,
            longitude: 0,
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-90),
            planterId: PLANTER.id,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            stage: "SURVIVAL_90D",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
          }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prior",
            verifierId: "verifier-prior",
            treeIsAuthentic: true,
          }),
        ],
        rewardEpochs: [openEpoch({ workWeightsJson: frozenWeights })],
      },
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });

    expect((await submitLocal(harness)).ok).toBe(true);

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.find(
        (share) =>
          share.userId === PLANTER.id &&
          share.sourceType === "MILESTONE_90D",
      ),
    ).toMatchObject({ shares: 25 });
    expect(
      snapshot.epochShares
        .filter(
          (share) =>
            share.sourceType === "LOCAL_VERIFY" &&
            share.sourceId === "milestone-1",
        )
        .map((share) => share.shares),
    ).toEqual([9, 9]);
  });
});

describe("R2 overturn symmetry — referral revocation and WORK restoration", () => {
  it.each([
    {
      stage: "PLANTING" as const,
      sourceType: "REFERRAL_ACTIVATE" as const,
      field: "referralActivatedAt" as const,
    },
    {
      stage: "SURVIVAL_90D" as const,
      sourceType: "REFERRAL_90D" as const,
      field: "referralSurvivalBonusAt" as const,
    },
  ])(
    "revokes $sourceType shares and clears $field when overturning an authentic open-world $stage milestone",
    async ({ stage, sourceType, field }) => {
      const planterOverride =
        stage === "PLANTING"
          ? { referralActivatedAt: NOW }
          : { referralSurvivalBonusAt: NOW };
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [
            makeUser({
              id: PLANTER.id,
              username: PLANTER.username,
              points: 10,
              trustScore: 40,
              trustTier: "SEEDLING",
              ...planterOverride,
            }),
            makeUser({
              id: REFERRER_ID,
              username: "referrer",
              points: 10,
            }),
            makeUser({
              id: OUTSIDER.id,
              username: OUTSIDER.username,
              points: 10,
              policingPoints: 2,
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
              stage,
              status: "VERIFIED_AUTHENTIC",
              verifiedAt: daysFromNow(-5),
            }),
          ],
          reports: [
            makeReport({
              id: "report-1",
              treeId: "tree-1",
              reporterId: OUTSIDER.id,
              status: "PENDING",
              milestoneId: "milestone-1",
            }),
          ],
          rewardEpochs: [openEpoch()],
          epochShares: [
            makeEpochShare({
              id: "share-referral",
              userId: REFERRER_ID,
              pool: "REFERRAL",
              sourceType,
              sourceId: PLANTER.id,
              shares:
                stage === "PLANTING"
                  ? epochShareWeights.referralActivate
                  : epochShareWeights.referral90d,
            }),
            makeEpochShare({
              id: "share-work",
              userId: PLANTER.id,
              sourceType:
                stage === "PLANTING"
                  ? "MILESTONE_PLANTING"
                  : "MILESTONE_90D",
            }),
          ],
        },
      });

      const result = await harness.policing.resolveReport(ADMIN, {
        reportId: "report-1",
        resolution: "AGREED",
        notes: "Overturned to fake",
      });
      expect(result).toEqual({ ok: true, reportId: "report-1" });

      const snapshot = harness.stores.snapshot();
      expect(
        snapshot.epochShares.find((share) => share.id === "share-referral")
          ?.status,
      ).toBe("REVOKED");
      expect(
        snapshot.epochShares.find((share) => share.id === "share-work")
          ?.status,
      ).toBe("REVOKED");
      expect(
        snapshot.users.find((user) => user.id === PLANTER.id)?.[field] ?? null,
      ).toBeNull();
    },
  );

  it("preserves referral shares and timestamps when another authentic open-world milestone exists at the same stage", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            id: PLANTER.id,
            username: PLANTER.username,
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
            referralActivatedAt: NOW,
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-5),
          }),
          makeTree({
            id: "tree-other",
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-10),
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-5),
          }),
          makeMilestone({
            id: "milestone-other",
            treeId: "tree-other",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-10),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        rewardEpochs: [openEpoch()],
        epochShares: [
          makeEpochShare({
            id: "share-referral",
            userId: REFERRER_ID,
            pool: "REFERRAL",
            sourceType: "REFERRAL_ACTIVATE",
            sourceId: PLANTER.id,
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "One tree fake, another remains authentic",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.find((share) => share.id === "share-referral")
        ?.status,
    ).toBe("ACTIVE");
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralActivatedAt,
    ).toEqual(NOW);
    expect(
      snapshot.milestones.find((milestone) => milestone.id === "milestone-1")
        ?.status,
    ).toBe("VERIFIED_FAKE");
    expect(
      snapshot.milestones.find(
        (milestone) => milestone.id === "milestone-other",
      )?.status,
    ).toBe("VERIFIED_AUTHENTIC");
  });

  it("still revokes referral shares when the only other authentic milestone is on a Local Bounty tree", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            id: PLANTER.id,
            username: PLANTER.username,
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
            referralActivatedAt: NOW,
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
        ],
        localBounties: [makeBounty()],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-5),
          }),
          makeTree({
            id: "tree-bounty",
            status: "ESTABLISHED",
            isAuthentic: true,
            localBountyId: "bounty-1",
            dateVerified: daysFromNow(-10),
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-5),
          }),
          makeMilestone({
            id: "milestone-bounty",
            treeId: "tree-bounty",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-10),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        rewardEpochs: [openEpoch()],
        epochShares: [
          makeEpochShare({
            id: "share-referral",
            userId: REFERRER_ID,
            pool: "REFERRAL",
            sourceType: "REFERRAL_ACTIVATE",
            sourceId: PLANTER.id,
          }),
        ],
      },
    });

    await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Only bounty milestone remains authentic",
    });

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.find((share) => share.id === "share-referral")
        ?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralActivatedAt ?? null,
    ).toBeNull();
  });

  it("restores open-world WORK shares for the planter and authentic local/jury verifiers on FAKE -> AUTHENTIC overturn without revoking them", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            id: PLANTER.id,
            username: PLANTER.username,
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
          makeUser({
            id: "v-local",
            username: "v-local",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: "v-jury",
            username: "v-jury",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: "v-false",
            username: "v-false",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "FLAGGED",
            isAuthentic: false,
            archivedAt: null,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "VERIFIED_FAKE",
            verifiedAt: daysFromNow(-5),
          }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mv-local",
            milestoneId: "milestone-1",
            verifierId: "v-local",
            channel: "LOCAL_PHYSICAL",
            treeIsAuthentic: true,
          }),
          makeMilestoneVerification({
            id: "mv-jury",
            milestoneId: "milestone-1",
            verifierId: "v-jury",
            channel: "STEWARD_JURY",
            treeIsAuthentic: true,
          }),
          makeMilestoneVerification({
            id: "mv-false",
            milestoneId: "milestone-1",
            verifierId: "v-false",
            channel: "LOCAL_PHYSICAL",
            treeIsAuthentic: false,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        rewardEpochs: [openEpoch()],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Tree is real after all",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.milestones.find((milestone) => milestone.id === "milestone-1")
        ?.status,
    ).toBe("VERIFIED_AUTHENTIC");

    const workShares = snapshot.epochShares.filter(
      (share) =>
        share.pool === "WORK" && share.sourceId === "milestone-1",
    );
    expect(workShares).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: PLANTER.id,
          sourceType: "MILESTONE_PLANTING",
          shares: epochShareWeights.planting,
          status: "ACTIVE",
        }),
        expect.objectContaining({
          userId: "v-local",
          sourceType: "LOCAL_VERIFY",
          shares: epochShareWeights.localVerify,
          status: "ACTIVE",
        }),
        expect.objectContaining({
          userId: "v-jury",
          sourceType: "JURY_VERIFY",
          shares: epochShareWeights.juryVerify,
          status: "ACTIVE",
        }),
      ]),
    );
    expect(workShares.find((share) => share.userId === "v-false")).toBeUndefined();
    expect(workShares.filter((share) => share.status === "ACTIVE")).toHaveLength(
      3,
    );
    expect(workShares.filter((share) => share.status === "REVOKED")).toEqual([]);
  });
});

describe("R2 policing settlement — epoch shares and report revocation", () => {
  it("revokes unsettled milestone shares, mints 10 POLICING shares for the reporter, and 3 per aligned panelist", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
          makeUser({
            id: "panel-agreed",
            username: "panel-agreed",
            points: 10,
            trustScore: 90,
            trustTier: "STEWARD",
            accurateVerifications: 10,
            totalVerifications: 10,
            createdAt: daysFromNow(-60),
          }),
          makeUser({
            id: "panel-declined",
            username: "panel-declined",
            points: 10,
            trustScore: 90,
            trustTier: "STEWARD",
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
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        disputePanelVotes: [
          makeDisputePanelVote({
            id: "vote-agreed",
            reportId: "report-1",
            panelistId: "panel-agreed",
            vote: "AGREED",
          }),
          makeDisputePanelVote({
            id: "vote-declined",
            reportId: "report-1",
            panelistId: "panel-declined",
            vote: "DECLINED",
          }),
        ],
        rewardEpochs: [openEpoch()],
        epochShares: [
          makeEpochShare({
            id: "share-planter",
            userId: PLANTER.id,
            sourceId: "milestone-1",
            sourceType: "MILESTONE_PLANTING",
          }),
          makeEpochShare({
            id: "share-verifier",
            userId: "verifier-1",
            sourceId: "milestone-1",
            sourceType: "LOCAL_VERIFY",
            shares: epochShareWeights.localVerify,
          }),
          makeEpochShare({
            id: "share-other",
            userId: "other-user",
            sourceId: "milestone-other",
            sourceType: "MILESTONE_PLANTING",
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Upheld report",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    const byId = Object.fromEntries(
      snapshot.epochShares.map((share) => [share.id, share]),
    );
    expect(byId["share-planter"]?.status).toBe("REVOKED");
    expect(byId["share-verifier"]?.status).toBe("REVOKED");
    expect(byId["share-other"]?.status).toBe("ACTIVE");

    expect(
      snapshot.epochShares.find(
        (share) =>
          share.pool === "POLICING" &&
          share.sourceType === "POLICING_REPORT" &&
          share.sourceId === "report-1",
      ),
    ).toMatchObject({
      userId: OUTSIDER.id,
      shares: epochShareWeights.policingReport,
      epochId: "epoch-1",
    });
    expect(
      snapshot.epochShares
        .filter(
          (share) =>
            share.pool === "POLICING" &&
            share.sourceType === "DISPUTE_PANEL" &&
            share.sourceId === "report-1",
        )
        .filter((share) => share.status === "ACTIVE"),
    ).toEqual([
      expect.objectContaining({
        userId: "panel-agreed",
        shares: epochShareWeights.disputePanel,
      }),
    ]);

    // Trust slash still applies.
    expect(
      snapshot.milestones.find((milestone) => milestone.id === "milestone-1")
        ?.status,
    ).toBe("VERIFIED_FAKE");
  });

  it("skips share revocation cleanly when the milestone epoch is already SETTLED", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: true,
            localBountyId: null,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-40),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        rewardEpochs: [openEpoch({ status: "SETTLED", epochNumber: 1 })],
        epochShares: [
          makeEpochShare({
            id: "share-planter",
            userId: PLANTER.id,
            sourceId: "milestone-1",
            sourceType: "MILESTONE_PLANTING",
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Upheld after epoch close",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.find((share) => share.id === "share-planter")
        ?.status,
    ).toBe("ACTIVE");
    expect(snapshot.epochShares.filter((share) => share.pool === "POLICING")).toEqual(
      [],
    );
    expect(
      snapshot.milestones.find((milestone) => milestone.id === "milestone-1")
        ?.status,
    ).toBe("VERIFIED_FAKE");
    expect(
      snapshot.users.find((user) => user.id === OUTSIDER.id)?.trustScore,
    ).toBe(46);
  });

  it("mints 3 POLICING shares per aligned panelist on Dispute Panel auto-resolve when an epoch is open", async () => {
    const baseUsers = [
      makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
      makeUser({
        id: "reporter-1",
        username: "reporter",
        points: 10,
        policingPoints: 2,
      }),
    ];
    const steward = (id: string) =>
      makeUser({
        id,
        username: id,
        points: 10,
        policingPoints: 0,
        trustScore: 90,
        trustTier: "STEWARD",
        accurateVerifications: 10,
        totalVerifications: 10,
        createdAt: daysFromNow(-60),
      });
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          ...baseUsers,
          steward("steward-1"),
          steward("steward-2"),
          steward("steward-3"),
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
        rewardEpochs: [openEpoch()],
      },
    });
    for (const panelistId of ["steward-1", "steward-2", "steward-3"]) {
      const panelist = { id: panelistId, username: panelistId };
      const claim =
        await harness.policing.claimNextDisputePanelAssignment(panelist);
      expect(claim).toMatchObject({ ok: true, reportId: "report-1" });
      await harness.policing.submitDisputePanelVote(
        panelist,
        { reportId: "report-1", vote: "AGREED", notes: "Confirmed" },
      );
    }
    const snapshot = harness.stores.snapshot();
    for (const panelistId of ["steward-1", "steward-2", "steward-3"]) {
      expect(
        snapshot.users.find((user) => user.id === panelistId)?.policingPoints,
      ).toBe(0);
      expect(
        snapshot.epochShares.find(
          (share) =>
            share.userId === panelistId &&
            share.sourceType === "DISPUTE_PANEL" &&
            share.sourceId === "report-1",
        ),
      ).toMatchObject({
        pool: "POLICING",
        shares: epochShareWeights.disputePanel,
      });
    }
    expect(
      snapshot.epochShares.find(
        (share) =>
          share.userId === "reporter-1" &&
          share.sourceType === "POLICING_REPORT",
      ),
    ).toMatchObject({ shares: epochShareWeights.policingReport });
  });
});

describe("claimOperationalRefill", () => {
  it("credits +5 once when eligible and rejects RESTRICTED, >=5 points, pending trees, and cooldown", async () => {
    const eligible = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 2, trustTier: "SEEDLING" })],
      },
    });
    const ok = await eligible.lifecycle.claimOperationalRefill(PLANTER);
    expect(ok).toEqual({
      ok: true,
      points:
        operationalPointsConfig.rescueRefillAmount + 2,
    });
    const user = eligible.stores.users.get(PLANTER.id);
    expect(user?.points).toBe(7);
    expect(user?.lastOperationalRefillAt).toEqual(NOW);

    const restricted = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 2, trustTier: "RESTRICTED" })],
      },
    });
    expect(
      await restricted.lifecycle.claimOperationalRefill(PLANTER),
    ).toMatchObject({ ok: false, status: 403 });

    const tooManyPoints = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 5, trustTier: "SEEDLING" })],
      },
    });
    expect(
      await tooManyPoints.lifecycle.claimOperationalRefill(PLANTER),
    ).toMatchObject({ ok: false, status: 409 });

    for (const status of ["PLANTED", "LISTED", "VERIFYING"] as const) {
      const pending = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser({ points: 2, trustTier: "SEEDLING" })],
          trees: [makeTree({ status })],
        },
      });
      expect(
        await pending.lifecycle.claimOperationalRefill(PLANTER),
      ).toMatchObject({ ok: false, status: 409 });
    }

    const cooldown = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            points: 2,
            trustTier: "SEEDLING",
            lastOperationalRefillAt: new Date(NOW.getTime() - 29 * DAY_MS),
          } as never),
        ],
      },
    });
    expect(
      await cooldown.lifecycle.claimOperationalRefill(PLANTER),
    ).toMatchObject({ ok: false, status: 409 });

    const archivedPending = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 2, trustTier: "SEEDLING" })],
        trees: [makeTree({ status: "PLANTED", archivedAt: NOW })],
      },
    });
    expect(
      (await archivedPending.lifecycle.claimOperationalRefill(PLANTER)).ok,
    ).toBe(true);

    const exactlyCooldown = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            points: 2,
            trustTier: "SEEDLING",
            lastOperationalRefillAt: new Date(NOW.getTime() - 30 * DAY_MS),
          } as never),
        ],
      },
    });
    expect(
      (await exactlyCooldown.lifecycle.claimOperationalRefill(PLANTER)).ok,
    ).toBe(true);
  });
});

describe("R2 report lifecycle — milestoneId + FLAGGED restore", () => {
  it("auto-populates TreeReport.milestoneId and flags the tree on report creation, then restores status on resolution", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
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
      },
    });

    const created = await harness.policing.createTreeReport(OUTSIDER, {
      treeId: "tree-1",
      report: "This tree looks suspicious",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(harness.stores.reports.get(created.reportId)).toMatchObject({
      milestoneId: "milestone-1",
      status: "PENDING",
    });
    expect(harness.stores.trees.get("tree-1")?.status).toBe("FLAGGED");

    // Duplicate report while FLAGGED is rejected as already_reported.
    expect(
      await harness.policing.createTreeReport(OUTSIDER, {
        treeId: "tree-1",
        report: "Duplicate",
      }),
    ).toMatchObject({ ok: false, failure: "already_reported", status: 409 });

    await harness.policing.resolveReport(ADMIN, {
      reportId: created.reportId,
      resolution: "DECLINED",
      notes: "Tree is real",
    });
    expect(harness.stores.trees.get("tree-1")?.status).toBe("ESTABLISHED");
  });

  it("restores FLAGGED to MATURED when the final verdict is not authentic or a legacy/365D milestone exists", async () => {
    const legacy = createTestTreeHarness({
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
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "FLAGGED",
            isAuthentic: true,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "VERIFIED_AUTHENTIC",
            legacyGrandfathered: true,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            milestoneId: "milestone-1",
          }),
        ],
      },
    });
    await legacy.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "DECLINED",
      notes: "Legacy remains",
    });
    expect(legacy.stores.trees.get("tree-1")?.status).toBe("MATURED");

    const fake = createTestTreeHarness({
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
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "FLAGGED",
            isAuthentic: true,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "VERIFIED_AUTHENTIC",
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            milestoneId: "milestone-1",
          }),
        ],
      },
    });
    await fake.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Report upheld",
    });
    expect(fake.stores.trees.get("tree-1")?.status).toBe("MATURED");
  });
});

describe("R2 additional settlement, referral, honeypot, and timeout guards", () => {
  it("skips referral activation and shares when no OPEN epoch exists, while still awarding operational points", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({
            points: 10,
            trustTier: "SEEDLING",
            referrer: "referrer",
          }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
        ],
        rewardEpochs: [],
      }),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });

    const result = await submitLocal(harness);
    expect(result.ok).toBe(true);
    const snapshot = harness.stores.snapshot();
    expect(snapshot.epochShares).toEqual([]);
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralActivatedAt ?? null,
    ).toBeNull();
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)?.points,
    ).toBe(20);
  });

  it("mints a 3-share HONEYPOT_PASS and refunds stake plus refill on a passed honeypot, and zero shares on failure", async () => {
    const stewardUser = makeUser({
      id: "steward-1",
      username: "steward-steward-1",
      points: 20,
      policingPoints: 0,
      trustScore: 90,
      trustTier: "STEWARD",
      accurateVerifications: 10,
      totalVerifications: 10,
      createdAt: daysFromNow(-60),
    });
    const seed = (rewardEpochs: ReturnType<typeof openEpoch>[]) => ({
      users: [makeUser({ points: 10 }), stewardUser],
      trees: [
        makeTree({
          id: "tree-hist",
          planterId: PLANTER.id,
          status: "ESTABLISHED" as const,
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-hist",
          treeId: "tree-hist",
          status: "VERIFIED_AUTHENTIC" as const,
          verifiedAt: daysFromNow(-5),
        }),
      ],
      media: [
        makeMedia({
          id: "media-hist",
          url: "https://cdn.example.com/hist.jpg",
          type: "IMAGE" as const,
          treeId: "tree-hist",
          milestoneId: "milestone-hist",
        }),
      ],
      rewardEpochs,
    });

    const passHarness = createTestTreeHarness({
      now: NOW,
      random: () => 0.05,
      seed: seed([openEpoch()]),
    });
    const claimed = await passHarness.lifecycle.claimNextJuryAssignment({
      id: "steward-1",
      username: "steward-steward-1",
    });
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    const pass = await passHarness.lifecycle.submitJuryVote(
      { id: "steward-1", username: "steward-steward-1" },
      { assignmentId: claimed.assignmentId, isAuthentic: true },
    );
    expect(pass).toMatchObject({ ok: true, passedHoneypot: true });
    let snapshot = passHarness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === "steward-1")?.points,
    ).toBe(21);
    expect(
      snapshot.epochShares.find(
        (share) =>
          share.sourceType === "HONEYPOT_PASS" &&
          share.sourceId === claimed.assignmentId,
      ),
    ).toMatchObject({
      userId: "steward-1",
      pool: "WORK",
      shares: epochShareWeights.honeypotPass,
    });

    const failHarness = createTestTreeHarness({
      now: NOW,
      random: () => 0.05,
      seed: seed([openEpoch()]),
    });
    const failClaim = await failHarness.lifecycle.claimNextJuryAssignment({
      id: "steward-1",
      username: "steward-steward-1",
    });
    expect(failClaim.ok).toBe(true);
    if (!failClaim.ok) return;
    await failHarness.lifecycle.submitJuryVote(
      { id: "steward-1", username: "steward-steward-1" },
      { assignmentId: failClaim.assignmentId, isAuthentic: false },
    );
    snapshot = failHarness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === "steward-1")?.points,
    ).toBe(19);
    expect(snapshot.epochShares).toEqual([]);
  });

  it("still mints aligned verifier shares and operational refill on a VERIFIED_FAKE open-world milestone", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({ points: 10, trustTier: "SEEDLING" }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prior-false",
            verifierId: "verifier-prior",
            treeIsAuthentic: false,
          }),
        ],
      }),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });

    const result = await submitLocal(harness, { isAuthentic: false });
    expect(result).toMatchObject({
      ok: true,
      milestoneStatus: "VERIFIED_FAKE",
    });
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)?.points,
    ).toBe(10);
    expect(
      snapshot.users.find((user) => user.id === VERIFIER.id)?.points,
    ).toBe(20 - 3 + 3 + 1);
    expect(
      snapshot.epochShares.find(
        (share) =>
          share.userId === VERIFIER.id &&
          share.sourceType === "LOCAL_VERIFY",
      ),
    ).toMatchObject({ shares: epochShareWeights.localVerify });
  });

  it("skips already-claimed SURVIVAL_ESCROW tranche rewards during milestone settlement", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({ points: 10, trustTier: "SEEDLING" }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
        ],
        localBounties: [makeBounty({ mode: "SURVIVAL_ESCROW" })],
        trees: [
          makeTree({
            id: "tree-1",
            latitude: 0,
            longitude: 0,
            status: "LISTED",
            localBountyId: "bounty-1",
          }),
        ],
        bountyTrancheRewards: [
          {
            id: "tranche-planter",
            localBountyId: "bounty-1",
            userId: PLANTER.id,
            stage: "PLANTING",
            treesPlanted: 1,
            treesVerified: 0,
            isClaimed: true,
            claimedAmount: 1,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      }),
    });
    expect((await submitLocal(harness)).ok).toBe(true);
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.bountyTrancheRewards.find((r) => r.id === "tranche-planter"),
    ).toMatchObject({ treesPlanted: 1, isClaimed: true });
    expect(
      snapshot.bountyTrancheRewards.find(
        (r) => r.userId === VERIFIER.id && r.stage === "PLANTING",
      ),
    ).toMatchObject({ treesVerified: 1, isClaimed: false });
  });

  it("reverses SURVIVAL_ESCROW tranche counts without rewarding dissenting FAKE voters on AGREED + REAL", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
          makeUser({
            id: "v-true",
            username: "v-true",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: "v-false",
            username: "v-false",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            localBountyId: "bounty-1",
          }),
        ],
        localBounties: [makeBounty({ mode: "SURVIVAL_ESCROW" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-5),
          }),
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
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        bountyTrancheRewards: [
          {
            id: "tranche-planter",
            localBountyId: "bounty-1",
            userId: PLANTER.id,
            stage: "PLANTING",
            treesPlanted: 2,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
          {
            id: "tranche-true",
            localBountyId: "bounty-1",
            userId: "v-true",
            stage: "PLANTING",
            treesPlanted: 0,
            treesVerified: 2,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
          {
            id: "tranche-false",
            localBountyId: "bounty-1",
            userId: "v-false",
            stage: "PLANTING",
            treesPlanted: 0,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });
    await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Report upheld",
    });
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.bountyTrancheRewards.find((r) => r.id === "tranche-planter"),
    ).toMatchObject({ treesPlanted: 1 });
    expect(
      snapshot.bountyTrancheRewards.find((r) => r.id === "tranche-true"),
    ).toMatchObject({ treesVerified: 1 });
    expect(
      snapshot.bountyTrancheRewards.find((r) => r.id === "tranche-false"),
    ).toMatchObject({ treesVerified: 0 });
  });

  it("overturning a 2-to-1 authentic SURVIVAL_90D SURVIVAL_ESCROW milestone leaves zero active tranche rows for FAKE voters and sweeps cleanly", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
          makeUser({
            id: "v-true-1",
            username: "v-true-1",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: "v-true-2",
            username: "v-true-2",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: "v-false-1",
            username: "v-false-1",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-10),
            localBountyId: "bounty-1",
          }),
        ],
        localBounties: [makeBounty({ mode: "SURVIVAL_ESCROW" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            stage: "SURVIVAL_90D",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-5),
          }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mv-true-1",
            milestoneId: "milestone-1",
            verifierId: "v-true-1",
            treeIsAuthentic: true,
          }),
          makeMilestoneVerification({
            id: "mv-true-2",
            milestoneId: "milestone-1",
            verifierId: "v-true-2",
            treeIsAuthentic: true,
          }),
          makeMilestoneVerification({
            id: "mv-false-1",
            milestoneId: "milestone-1",
            verifierId: "v-false-1",
            treeIsAuthentic: false,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        bountyTrancheRewards: [
          {
            id: "tranche-planter-90",
            localBountyId: "bounty-1",
            userId: PLANTER.id,
            stage: "SURVIVAL_90D",
            treesPlanted: 1,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
          {
            id: "tranche-true-90-1",
            localBountyId: "bounty-1",
            userId: "v-true-1",
            stage: "SURVIVAL_90D",
            treesPlanted: 0,
            treesVerified: 1,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
          {
            id: "tranche-true-90-2",
            localBountyId: "bounty-1",
            userId: "v-true-2",
            stage: "SURVIVAL_90D",
            treesPlanted: 0,
            treesVerified: 1,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
          {
            id: "tranche-false-90",
            localBountyId: "bounty-1",
            userId: "v-false-1",
            stage: "SURVIVAL_90D",
            treesPlanted: 0,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });
    await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Report upheld",
    });
    const snapshot = harness.stores.snapshot();
    const trancheById = Object.fromEntries(
      snapshot.bountyTrancheRewards.map((row) => [row.id, row]),
    );
    expect(trancheById["tranche-planter-90"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 0,
    });
    expect(trancheById["tranche-true-90-1"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 0,
    });
    expect(trancheById["tranche-true-90-2"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 0,
    });
    expect(trancheById["tranche-false-90"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 0,
    });
    expect(
      snapshot.bountyTrancheRewards.filter(
        (row) =>
          row.localBountyId === "bounty-1" &&
          row.stage === "SURVIVAL_90D" &&
          (row.treesPlanted > 0 || row.treesVerified > 0),
      ),
    ).toEqual([]);
  });

  it("escalates PENDING disputes older than 72 hours to admin once", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 10 })],
        reports: [
          makeReport({
            id: "report-old",
            treeId: "tree-old",
            status: "PENDING",
            escalatedToAdmin: false,
            createdAt: daysFromNow(-4),
            updatedAt: daysFromNow(-4),
          }),
          makeReport({
            id: "report-recent",
            treeId: "tree-recent",
            status: "PENDING",
            escalatedToAdmin: false,
            createdAt: daysFromNow(-1),
            updatedAt: daysFromNow(-1),
          }),
          makeReport({
            id: "report-already",
            treeId: "tree-already",
            status: "PENDING",
            escalatedToAdmin: true,
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          }),
        ],
        disputePanelAssignments: [
          makeDisputePanelAssignment({
            id: "panel-old",
            reportId: "report-old",
            panelistId: "steward-1",
            expiresAt: daysFromNow(1),
          }),
          makeDisputePanelAssignment({
            id: "panel-recent",
            reportId: "report-recent",
            panelistId: "steward-2",
            expiresAt: daysFromNow(1),
          }),
        ],
      },
    });
    const result = await harness.workers.escalateTimedOutDisputes(
      createSimulatedTreeStepPort(),
    );
    expect(result).toEqual({ escalatedCount: 1 });
    expect(harness.stores.reports.get("report-old")?.escalatedToAdmin).toBe(
      true,
    );
    expect(
      harness.stores.reports.get("report-recent")?.escalatedToAdmin,
    ).toBe(false);
    expect(
      harness.stores.disputePanelAssignments.get("panel-old")?.status,
    ).toBe("EXPIRED");
    expect(
      harness.stores.disputePanelAssignments.get("panel-recent")?.status,
    ).toBe("ASSIGNED");
  });

  it("matches Prisma authorization on legacy VIDEO evidence for ESTABLISHED trees", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 10 })],
        trees: [
          makeTree({
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-80),
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-90",
            stage: "SURVIVAL_90D",
            status: "AWAITING_EVIDENCE",
            windowOpensAt: daysFromNow(-2),
            windowClosesAt: daysFromNow(10),
          }),
        ],
      },
    });
    expect(
      await harness.lifecycle.addTreeEvidence(PLANTER, {
        treeId: "tree-1",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        type: "VIDEO",
      }),
    ).toMatchObject({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
    });
  });
});

describe("R2 Prisma adapter contract", () => {
  it("getOpenEpochContext resolves frozen workWeightsJson and getOpenEpochId remains a thin wrapper", async () => {
    const mock = createPrismaMock();
    mock.on("rewardEpoch.findFirst", () => ({
      id: "epoch-1",
      workWeightsJson: {
        localVerifyPlanting: 8,
        localVerifySurvival: 9,
        juryVerify: 3,
      },
    }));

    const context = await getOpenEpochContext(
      mock.prisma as unknown as Parameters<typeof getOpenEpochContext>[0],
    );
    expect(context).toEqual({
      id: "epoch-1",
      workWeights: {
        ...epochShareWeights,
        localVerifyPlanting: 8,
        localVerifySurvival: 9,
        juryVerify: 3,
      },
    });
    expect(argsAt(mock, "rewardEpoch.findFirst").select).toEqual({
      id: true,
      workWeightsJson: true,
    });
    await expect(
      getOpenEpochId(
        mock.prisma as unknown as Parameters<typeof getOpenEpochId>[0],
      ),
    ).resolves.toBe("epoch-1");
  });

  it("reactivates REVOKED shares and uses createMany skipDuplicates for remaining EpochShare mints", async () => {
    const mock = createPrismaMock();
    const updateCounts = [1, 0];
    let updateIndex = 0;
    mock.on("epochShare.updateMany", () => ({
      count: updateCounts[updateIndex++] ?? 0,
    }));
    mock.on("epochShare.createMany", () => ({ count: 1 }));
    await applyEpochShares(
      mock.prisma as unknown as Parameters<typeof applyEpochShares>[0],
      [
        {
          epochId: "epoch-2",
          userId: "planter-1",
          pool: "WORK",
          sourceType: "MILESTONE_PLANTING",
          sourceId: "milestone-1",
          shares: epochShareWeights.planting,
        },
        {
          epochId: "epoch-2",
          userId: "verifier-1",
          pool: "WORK",
          sourceType: "LOCAL_VERIFY",
          sourceId: "milestone-1",
          shares: epochShareWeights.localVerify,
        },
      ],
      NOW,
    );
    expect(argsAt(mock, "epochShare.updateMany")).toEqual({
      where: {
        pool: "WORK",
        sourceType: "MILESTONE_PLANTING",
        sourceId: "milestone-1",
        userId: "planter-1",
        status: "REVOKED",
      },
      data: {
        status: "ACTIVE",
        epochId: "epoch-2",
        shares: epochShareWeights.planting,
        updatedAt: NOW,
      },
    });
    expect(mock.callsFor("epochShare.updateMany")).toHaveLength(2);
    const args = argsAt(mock, "epochShare.createMany");
    expect(args.skipDuplicates).toBe(true);
    expect(args.data).toEqual([
      {
        epochId: "epoch-2",
        userId: "verifier-1",
        pool: "WORK",
        sourceType: "LOCAL_VERIFY",
        sourceId: "milestone-1",
        shares: epochShareWeights.localVerify,
        status: "ACTIVE",
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
  });

  it("does not call createMany when every share was reactivated from REVOKED", async () => {
    const mock = createPrismaMock();
    mock.on("epochShare.updateMany", () => ({ count: 1 }));
    await applyEpochShares(
      mock.prisma as unknown as Parameters<typeof applyEpochShares>[0],
      [
        {
          epochId: "epoch-2",
          userId: "planter-1",
          pool: "WORK",
          sourceType: "MILESTONE_PLANTING",
          sourceId: "milestone-1",
          shares: epochShareWeights.planting,
        },
      ],
      NOW,
    );
    expect(mock.callsFor("epochShare.createMany")).toHaveLength(0);
  });

  it("applyEpochShareRevocations revokes referral shares and clears the planter flag only when no other open-world authentic milestone exists", async () => {
    const revoked = createPrismaMock();
    revoked.on("epochShare.updateMany", () => ({ count: 1 }));
    revoked.on("treeMilestone.count", () => 0);
    revoked.on("user.updateMany", () => ({ count: 1 }));
    await applyEpochShareRevocations(
      revoked.prisma as unknown as Parameters<
        typeof applyEpochShareRevocations
      >[0],
      "milestone-1",
      NOW,
      {
        planterId: PLANTER.id,
        stage: "PLANTING",
        treeLocalBountyId: null,
      },
    );
    expect(argsAt(revoked, "treeMilestone.count").where).toEqual({
      id: { not: "milestone-1" },
      stage: "PLANTING",
      status: "VERIFIED_AUTHENTIC",
      tree: {
        planterId: PLANTER.id,
        localBountyId: null,
        archivedAt: null,
      },
    });
    const epochUpdates = revoked.callsFor("epochShare.updateMany");
    expect(epochUpdates).toHaveLength(2);
    expect(argsAt(revoked, "epochShare.updateMany", 1).where).toEqual({
      sourceId: PLANTER.id,
      pool: "REFERRAL",
      sourceType: "REFERRAL_ACTIVATE",
      status: "ACTIVE",
      epoch: { status: "OPEN" },
    });
    expect(argsAt(revoked, "user.updateMany")).toEqual({
      where: { id: PLANTER.id },
      data: { referralActivatedAt: null },
    });

    const preserved = createPrismaMock();
    preserved.on("epochShare.updateMany", () => ({ count: 2 }));
    preserved.on("treeMilestone.count", () => 1);
    await applyEpochShareRevocations(
      preserved.prisma as unknown as Parameters<
        typeof applyEpochShareRevocations
      >[0],
      "milestone-1",
      NOW,
      {
        planterId: PLANTER.id,
        stage: "SURVIVAL_90D",
        treeLocalBountyId: null,
      },
    );
    expect(preserved.callsFor("epochShare.updateMany")).toHaveLength(1);
    expect(preserved.callsFor("user.updateMany")).toHaveLength(0);

    const settledReferral = createPrismaMock();
    let updateCall = 0;
    settledReferral.on("epochShare.updateMany", () => {
      updateCall += 1;
      return { count: updateCall === 1 ? 1 : 0 };
    });
    settledReferral.on("treeMilestone.count", () => 0);
    await applyEpochShareRevocations(
      settledReferral.prisma as unknown as Parameters<
        typeof applyEpochShareRevocations
      >[0],
      "milestone-1",
      NOW,
      {
        planterId: PLANTER.id,
        stage: "PLANTING",
        treeLocalBountyId: null,
      },
    );
    expect(settledReferral.callsFor("epochShare.updateMany")).toHaveLength(2);
    expect(settledReferral.callsFor("user.updateMany")).toHaveLength(0);
  });

  it("claimOperationalRefill atomically increments points, stamps lastOperationalRefillAt, and returns the refreshed balance", async () => {
    const mock = createPrismaMock();
    let findCalls = 0;
    mock.on("user.findUnique", () => {
      findCalls += 1;
      if (findCalls === 1) {
        return {
          id: "planter-1",
          points: 2,
          trustTier: "SEEDLING",
          lastOperationalRefillAt: null,
        };
      }
      return { points: 7 };
    });
    mock.on("tree.count", () => 0);
    mock.on("user.updateMany", () => ({ count: 1 }));
    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.claimOperationalRefill(
      { callerId: "planter-1" },
      NOW,
    );
    expect(result).toEqual({ ok: true, points: 7 });
    expect(mock.callsFor("user.findUnique")).toHaveLength(2);
    expect(argsAt(mock, "user.findUnique", 1)).toEqual({
      where: { id: "planter-1" },
      select: { points: true },
    });
    const update = argsAt(mock, "user.updateMany");
    expect(update.data).toEqual({
      points: { increment: 5 },
      lastOperationalRefillAt: NOW,
    });
    expect(update.where).toMatchObject({
      id: "planter-1",
      points: { lt: 5 },
      trustTier: { not: "RESTRICTED" },
    });
  });

  it("claimOperationalRefill returns a concurrently credited post-increment balance", async () => {
    const mock = createPrismaMock();
    let findCalls = 0;
    mock.on("user.findUnique", () => {
      findCalls += 1;
      return findCalls === 1
        ? {
            id: "planter-1",
            points: 2,
            trustTier: "SEEDLING",
            lastOperationalRefillAt: null,
          }
        : { points: 9 };
    });
    mock.on("tree.count", () => 0);
    mock.on("user.updateMany", () => ({ count: 1 }));
    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.claimOperationalRefill(
      { callerId: "planter-1" },
      NOW,
    );
    expect(result).toEqual({ ok: true, points: 9 });
  });
});

describe("R2 fix round 1 regressions", () => {
  it("does not decrement an unrelated false-fake verifier tranche on flip-to-real", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
          makeUser({ id: "v-true", username: "v-true", points: 10 }),
          makeUser({ id: "v-false", username: "v-false", points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: false,
            localBountyId: "bounty-1",
          }),
        ],
        localBounties: [makeBounty({ mode: "SURVIVAL_ESCROW" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "VERIFIED_FAKE",
            verifiedAt: daysFromNow(-5),
          }),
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
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: PLANTER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        bountyTrancheRewards: [
          {
            id: "tranche-planter",
            localBountyId: "bounty-1",
            userId: PLANTER.id,
            stage: "PLANTING",
            treesPlanted: 0,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
          {
            id: "tranche-true",
            localBountyId: "bounty-1",
            userId: "v-true",
            stage: "PLANTING",
            treesPlanted: 0,
            treesVerified: 0,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
          {
            id: "tranche-false",
            localBountyId: "bounty-1",
            userId: "v-false",
            stage: "PLANTING",
            treesPlanted: 0,
            treesVerified: 2,
            isClaimed: false,
            claimedAmount: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });
    await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Planter contest upheld",
    });
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.bountyTrancheRewards.find((r) => r.id === "tranche-planter"),
    ).toMatchObject({ treesPlanted: 1 });
    expect(
      snapshot.bountyTrancheRewards.find((r) => r.id === "tranche-true"),
    ).toMatchObject({ treesVerified: 1 });
    expect(
      snapshot.bountyTrancheRewards.find((r) => r.id === "tranche-false"),
    ).toMatchObject({ treesVerified: 2 });
  });

  it("caps passed Honeypot refill at 500 for pre-debit points 499, 500, and 550", async () => {
    const stewardUser = (points: number) =>
      makeUser({
        id: "steward-1",
        username: "steward-steward-1",
        points,
        policingPoints: 0,
        trustScore: 90,
        trustTier: "STEWARD",
        accurateVerifications: 10,
        totalVerifications: 10,
        createdAt: daysFromNow(-60),
      });
    for (const [startingPoints, expectedPoints] of [
      [499, 500],
      [500, 500],
      [550, 550],
    ] as const) {
      const harness = createTestTreeHarness({
        now: NOW,
        random: () => 0.05,
        seed: {
          users: [makeUser({ points: 10 }), stewardUser(startingPoints)],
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
          media: [
            makeMedia({
              id: "media-hist",
              url: "https://cdn.example.com/hist.jpg",
              type: "IMAGE",
              treeId: "tree-hist",
              milestoneId: "milestone-hist",
            }),
          ],
          rewardEpochs: [openEpoch()],
        },
      });
      const claimed = await harness.lifecycle.claimNextJuryAssignment({
        id: "steward-1",
        username: "steward-steward-1",
      });
      expect(claimed.ok).toBe(true);
      if (!claimed.ok) return;
      await harness.lifecycle.submitJuryVote(
        { id: "steward-1", username: "steward-steward-1" },
        { assignmentId: claimed.assignmentId, isAuthentic: true },
      );
      expect(
        harness.stores.users.get("steward-1")?.points,
        `start ${startingPoints}`,
      ).toBe(expectedPoints);
    }
  });

  it("does not stamp referralActivatedAt or mint shares when the referrer does not exist", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({
            points: 10,
            trustTier: "SEEDLING",
            referrer: "missing-referrer",
          }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
        ],
      }),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });
    expect((await submitLocal(harness)).ok).toBe(true);
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralActivatedAt ?? null,
    ).toBeNull();
    expect(
      snapshot.epochShares.filter((share) => share.pool === "REFERRAL"),
    ).toEqual([]);
  });

  it("resolves the referrer before stamping the referral flag in the Prisma adapter", async () => {
    const mock = createPrismaMock();
    mock.on("user.findFirst", () => null);
    await applyReferralActivation(
      mock.prisma as unknown as Parameters<typeof applyReferralActivation>[0],
      {
        epochId: "epoch-1",
        planterId: PLANTER.id,
        referrerUsername: "missing-referrer",
        field: "referralActivatedAt",
        pool: "REFERRAL",
        sourceType: "REFERRAL_ACTIVATE",
        sourceId: PLANTER.id,
        shares: epochShareWeights.referralActivate,
      },
      NOW,
    );
    expect(mock.callsFor("user.updateMany")).toHaveLength(0);
    expect(mock.callsFor("epochShare.createMany")).toHaveLength(0);
  });

  it("refunds the persisted PLANTING stake after the planter upgrades tier before settlement", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({
            points: 95,
            trustTier: "STEWARD",
            trustScore: 80,
          }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
            stakeDebited: 5,
          }),
        ],
      }),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });
    expect((await submitLocal(harness)).ok).toBe(true);
    // 95 + 5 persisted stake refund + 5 soft-capped refill = 105 (not 95 + 3 + 5)
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(105);
  });

  it("restores FLAGGED to MATURED when a SURVIVAL_365D milestone flips from VERIFIED_FAKE to VERIFIED_AUTHENTIC", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 10 }), makeUser({ id: ADMIN.id, username: ADMIN.username, points: 10 })],
        trees: [
          makeTree({
            id: "tree-1",
            status: "FLAGGED",
            isAuthentic: false,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-365",
            treeId: "tree-1",
            stage: "SURVIVAL_365D",
            status: "VERIFIED_FAKE",
            verifiedAt: daysFromNow(-30),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: PLANTER.id,
            status: "PENDING",
            milestoneId: "milestone-365",
          }),
        ],
      },
    });
    await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Planter contest upheld",
    });
    expect(harness.stores.trees.get("tree-1")?.status).toBe("MATURED");
  });

  it("restores FLAGGED during Dispute Panel auto-resolve", async () => {
    const steward = (id: string) =>
      makeUser({
        id,
        username: id,
        points: 10,
        policingPoints: 0,
        trustScore: 90,
        trustTier: "STEWARD",
        accurateVerifications: 10,
        totalVerifications: 10,
        createdAt: daysFromNow(-60),
      });
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10 }),
          makeUser({
            id: "reporter-1",
            username: "reporter",
            points: 10,
            policingPoints: 2,
          }),
          steward("steward-1"),
          steward("steward-2"),
          steward("steward-3"),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "FLAGGED",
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
      },
    });
    for (const panelistId of ["steward-1", "steward-2", "steward-3"]) {
      const panelist = { id: panelistId, username: panelistId };
      const claim =
        await harness.policing.claimNextDisputePanelAssignment(panelist);
      expect(claim).toMatchObject({ ok: true, reportId: "report-1" });
      await harness.policing.submitDisputePanelVote(
        panelist,
        { reportId: "report-1", vote: "DECLINED", notes: "Tree is real" },
      );
    }
    expect(harness.stores.trees.get("tree-1")?.status).toBe("ESTABLISHED");
  });
});

describe("R2 Task 4 review regressions", () => {
  it("reactivates a REVOKED WORK share in the current open epoch on FAKE -> AUTHENTIC overturn without duplicating an ACTIVE share", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
          makeUser({
            id: "v-true",
            username: "v-true",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "FLAGGED",
            isAuthentic: false,
            archivedAt: daysFromNow(-1),
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "VERIFIED_FAKE",
            verifiedAt: daysFromNow(-5),
          }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mv-true",
            milestoneId: "milestone-1",
            verifierId: "v-true",
            channel: "LOCAL_PHYSICAL",
            treeIsAuthentic: true,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        rewardEpochs: [
          openEpoch({ id: "epoch-1", epochNumber: 1, status: "SETTLED" }),
          openEpoch({ id: "epoch-2", epochNumber: 2, status: "OPEN" }),
        ],
        epochShares: [
          makeEpochShare({
            id: "share-work-revoked",
            epochId: "epoch-1",
            userId: PLANTER.id,
            pool: "WORK",
            sourceType: "MILESTONE_PLANTING",
            sourceId: "milestone-1",
            shares: 1,
            status: "REVOKED",
          }),
          makeEpochShare({
            id: "share-work-active",
            epochId: "epoch-1",
            userId: "v-true",
            pool: "WORK",
            sourceType: "LOCAL_VERIFY",
            sourceId: "milestone-1",
            shares: epochShareWeights.localVerify,
            status: "ACTIVE",
          }),
          makeEpochShare({
            id: "share-referral-revoked",
            epochId: "epoch-1",
            userId: REFERRER_ID,
            pool: "REFERRAL",
            sourceType: "REFERRAL_ACTIVATE",
            sourceId: PLANTER.id,
            shares: epochShareWeights.referralActivate,
            status: "REVOKED",
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Tree is real after all",
    });
    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    const planterWorkShares = snapshot.epochShares.filter(
      (share) =>
        share.pool === "WORK" &&
        share.sourceId === "milestone-1" &&
        share.userId === PLANTER.id,
    );
    expect(planterWorkShares).toHaveLength(1);
    expect(planterWorkShares[0]).toMatchObject({
      id: "share-work-revoked",
      status: "ACTIVE",
      epochId: "epoch-2",
      shares: epochShareWeights.planting,
    });

    const verifierWorkShares = snapshot.epochShares.filter(
      (share) =>
        share.pool === "WORK" &&
        share.sourceId === "milestone-1" &&
        share.userId === "v-true",
    );
    expect(verifierWorkShares).toHaveLength(1);
    expect(verifierWorkShares[0]).toMatchObject({
      id: "share-work-active",
      status: "ACTIVE",
      epochId: "epoch-1",
    });

    expect(
      snapshot.epochShares.find(
        (share) => share.id === "share-referral-revoked",
      )?.status,
    ).toBe("REVOKED");
  });

  it("reactivates a REVOKED REFERRAL_ACTIVATE share in the current open epoch when a new authentic open-world PLANTING settles", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: localSeed({
        users: [
          makeUser({
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
            referrer: "referrer",
            referralActivatedAt: null,
          }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
        ],
        rewardEpochs: [
          openEpoch({ id: "epoch-1", epochNumber: 1, status: "SETTLED" }),
          openEpoch({ id: "epoch-2", epochNumber: 2, status: "OPEN" }),
        ],
        epochShares: [
          makeEpochShare({
            id: "share-referral-revoked",
            epochId: "epoch-1",
            userId: REFERRER_ID,
            pool: "REFERRAL",
            sourceType: "REFERRAL_ACTIVATE",
            sourceId: PLANTER.id,
            shares: epochShareWeights.referralActivate,
            status: "REVOKED",
          }),
        ],
      }),
    });
    const prior = harness.stores.users.get("verifier-prior");
    harness.stores.users.set("verifier-prior", {
      ...(prior ?? {
        id: "verifier-prior",
        username: "prior",
        points: 10,
        policingPoints: 0,
      }),
      points: 10,
      trustTier: "SEEDLING",
    });

    expect((await submitLocal(harness)).ok).toBe(true);

    const snapshot = harness.stores.snapshot();
    const referralShares = snapshot.epochShares.filter(
      (share) => share.pool === "REFERRAL",
    );
    expect(referralShares).toEqual([
      expect.objectContaining({
        id: "share-referral-revoked",
        userId: REFERRER_ID,
        sourceType: "REFERRAL_ACTIVATE",
        sourceId: PLANTER.id,
        shares: epochShareWeights.referralActivate,
        epochId: "epoch-2",
        status: "ACTIVE",
      }),
    ]);
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralActivatedAt,
    ).toEqual(NOW);
  });

  it("does not let an archived tree's authentic milestone block referral revocation", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            id: PLANTER.id,
            username: PLANTER.username,
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
            referralActivatedAt: NOW,
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-5),
          }),
          makeTree({
            id: "tree-archived",
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-10),
            archivedAt: daysFromNow(-1),
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-5),
          }),
          makeMilestone({
            id: "milestone-archived",
            treeId: "tree-archived",
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-10),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        rewardEpochs: [openEpoch()],
        epochShares: [
          makeEpochShare({
            id: "share-referral",
            userId: REFERRER_ID,
            pool: "REFERRAL",
            sourceType: "REFERRAL_ACTIVATE",
            sourceId: PLANTER.id,
          }),
        ],
      },
    });

    await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Only archived tree milestone remains authentic",
    });

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.find((share) => share.id === "share-referral")
        ?.status,
    ).toBe("REVOKED");
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralActivatedAt ?? null,
    ).toBeNull();
  });

  it("keeps referralActivatedAt stamped when the referral share is already in a SETTLED epoch", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            id: PLANTER.id,
            username: PLANTER.username,
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
            referralActivatedAt: NOW,
          }),
          makeUser({
            id: REFERRER_ID,
            username: "referrer",
            points: 10,
          }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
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
            stage: "PLANTING",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-5),
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
            status: "PENDING",
            milestoneId: "milestone-1",
          }),
        ],
        rewardEpochs: [
          openEpoch({ id: "epoch-0", epochNumber: 0, status: "SETTLED" }),
          openEpoch({ id: "epoch-1", epochNumber: 1, status: "OPEN" }),
        ],
        epochShares: [
          makeEpochShare({
            id: "share-referral",
            epochId: "epoch-0",
            userId: REFERRER_ID,
            pool: "REFERRAL",
            sourceType: "REFERRAL_ACTIVATE",
            sourceId: PLANTER.id,
            status: "ACTIVE",
          }),
        ],
      },
    });

    await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Upheld after referral epoch settled",
    });

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.epochShares.find((share) => share.id === "share-referral")
        ?.status,
    ).toBe("ACTIVE");
    expect(
      snapshot.users.find((user) => user.id === PLANTER.id)
        ?.referralActivatedAt,
    ).toEqual(NOW);
  });
});

// Keep unused fixture imports referenced so linting stays clean as tests evolve.
void CODE;
void POLICING_REWARDS;
void makeReward;
