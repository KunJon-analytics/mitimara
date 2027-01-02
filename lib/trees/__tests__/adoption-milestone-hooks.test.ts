import { describe, expect, it } from "vitest";

import { createTestMediaHarness } from "@/lib/media/testing";
import { TREE_REWARD_POT_NAME } from "@/lib/pots/constants";
import { createTestTreeHarness } from "@/lib/trees/testing";
import type {
  InMemoryAdoptionSurvivalReward,
  InMemoryTreeAdoption,
  InMemoryTreeStoreSeed,
} from "@/lib/trees/testing";

import {
  ADMIN,
  NOW,
  OUTSIDER,
  PLANTER,
  VERIFIER,
  daysFromNow,
  eventsNamed,
  makeMilestone,
  makeMilestoneVerification,
  makeReport,
  makeTree,
  makeUser,
} from "./fixtures";

const PHASH_DISTINCT = "0000000000007fff";

function adoptionReward(
  overrides: Partial<InMemoryAdoptionSurvivalReward>,
): InMemoryAdoptionSurvivalReward {
  return {
    id: "adoption-reward-1",
    adoptionId: "adoption-1",
    treeId: "tree-1",
    planterUserId: PLANTER.id,
    stage: "SURVIVAL_90D",
    amountPi: 0.45,
    status: "LOCKED",
    unlockedAt: null,
    claimedAt: null,
    sweptAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

const ADOPTIONS: InMemoryTreeAdoption[] = [
  { id: "adoption-1", adopterUserId: "adopter-1", treeId: "tree-1" },
  { id: "adoption-2", adopterUserId: "adopter-2", treeId: "tree-1" },
];

function baseSeed(
  overrides: Partial<InMemoryTreeStoreSeed> = {},
): InMemoryTreeStoreSeed {
  return {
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
        speciesName: "Oak",
        dateVerified: daysFromNow(-100),
      }),
    ],
    milestones: [
      makeMilestone({
        id: "milestone-90",
        treeId: "tree-1",
        stage: "SURVIVAL_90D",
        status: "OPEN_LOCAL",
        openedLocalAt: NOW,
      }),
    ],
    milestoneVerifications: [
      makeMilestoneVerification({
        id: "mver-prior",
        milestoneId: "milestone-90",
        verifierId: "verifier-prior",
        treeIsAuthentic: true,
      }),
    ],
    treeAdoptions: ADOPTIONS,
    adoptionRewards: [
      adoptionReward({ id: "reward-adopter-1", adoptionId: "adoption-1" }),
      adoptionReward({ id: "reward-adopter-2", adoptionId: "adoption-2" }),
      adoptionReward({
        id: "reward-365",
        adoptionId: "adoption-1",
        stage: "SURVIVAL_365D",
      }),
    ],
    pots: [{ name: TREE_REWARD_POT_NAME, balance: 0 }],
    ...overrides,
  };
}

function directVerificationInput(overrides: Record<string, unknown> = {}) {
  return {
    callerId: VERIFIER.id,
    milestoneId: "milestone-90",
    latitude: 0.0001,
    longitude: 0.0001,
    isAuthentic: true,
    mediaUrl: "https://res.cloudinary.com/demo/image/upload/v1/verification.jpg",
    mediaHandle: "handle-1",
    capturedLat: 0.0001,
    capturedLng: 0.0001,
    capturedAt: NOW,
    phash: PHASH_DISTINCT,
    exifStatus: "STRIPPED" as const,
    exifTakenAt: null,
    exifLat: null,
    exifLng: null,
    distanceMeters: 5,
    aiContinuityMatched: true,
    ...overrides,
  };
}

describe("adoption milestone hooks", () => {
  it("unlocks LOCKED rewards on SURVIVAL_90D VERIFIED_AUTHENTIC and emits adopter + planter notifications", async () => {
    const mediaHarness = createTestMediaHarness({
      now: NOW,
      config: { cloudinaryCloudName: "demo" },
    });
    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: PHASH_DISTINCT,
      imageMetadata: {},
    });
    const harness = createTestTreeHarness({
      now: NOW,
      seed: baseSeed(),
      media: mediaHarness.storage,
      visionScreener: {
        async screenMilestone() {
          throw new Error("screenMilestone should not run for local verification");
        },
        async checkVerifierContinuity() {
          return { ok: true as const, matched: true };
        },
      },
    });

    const result = await harness.lifecycle.submitLocalVerification(VERIFIER, {
      milestoneId: "milestone-90",
      latitude: 0.0001,
      longitude: 0.0001,
      isAuthentic: true,
      mediaUrl:
        "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
      mediaHandle: "handle-1",
      capturedLat: 0.0001,
      capturedLng: 0.0001,
      capturedAt: NOW.toISOString(),
    });

    expect(result).toMatchObject({
      ok: true,
      settled: true,
      milestoneStatus: "VERIFIED_AUTHENTIC",
    });

    const snapshot = harness.stores.snapshot();
    const unlocked = snapshot.adoptionRewards.filter(
      (reward) =>
        reward.stage === "SURVIVAL_90D" && reward.status === "CLAIMABLE",
    );
    expect(unlocked).toHaveLength(2);
    for (const reward of unlocked) {
      expect(reward.unlockedAt?.getTime()).toBe(NOW.getTime());
    }
    expect(
      snapshot.adoptionRewards.find((reward) => reward.id === "reward-365"),
    ).toMatchObject({ status: "LOCKED", unlockedAt: null });

    const notifyEvents = eventsNamed(
      harness.events.sent,
      "notifications/user.notify",
    );
    expect(notifyEvents).toHaveLength(1);
    const notify = notifyEvents[0] as {
      name: "notifications/user.notify";
      data: { notifications: Array<Record<string, unknown>> };
    };
    const notifications = notify.data.notifications;
    expect(notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: "adopter-1",
          type: "ADOPTED_TREE_SURVIVAL",
          dedupeKey: "adoption-survival:adoption-1:SURVIVAL_90D",
          subroute: "/trees/tree-1",
        }),
        expect.objectContaining({
          userId: "adopter-2",
          type: "ADOPTED_TREE_SURVIVAL",
          dedupeKey: "adoption-survival:adoption-2:SURVIVAL_90D",
        }),
        expect.objectContaining({
          userId: PLANTER.id,
          type: "ADOPTION_BONUS_AVAILABLE",
          dedupeKey: "adoption-bonus:tree-1:SURVIVAL_90D",
          subroute: "/app/rewards",
        }),
      ]),
    );
    const planterNotice = notifications.find(
      (item) => item.type === "ADOPTION_BONUS_AVAILABLE",
    );
    expect(planterNotice?.metadata).toMatchObject({ totalBonusPi: 0.9 });
  });

  it("does not unlock survival rewards on PLANTING settlement", async () => {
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
        trees: [makeTree({ id: "tree-1", status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-planting",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
          }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prior",
            milestoneId: "milestone-planting",
            verifierId: "verifier-prior",
            treeIsAuthentic: true,
          }),
        ],
        treeAdoptions: ADOPTIONS,
        adoptionRewards: [
          adoptionReward({ id: "reward-planting" }),
        ],
      },
    });

    const result =
      await harness.stores.ports.lifecycle.submitLocalVerification(
        directVerificationInput({ milestoneId: "milestone-planting" }),
        NOW,
      );

    expect(result).toMatchObject({ ok: true, settled: true });
    expect(harness.stores.adoptionRewards.get("reward-planting")).toMatchObject(
      { status: "LOCKED" },
    );
  });

  it("sweeps LOCKED rewards to the planter/verifier pot on VERIFIED_FAKE", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: baseSeed({
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prior",
            milestoneId: "milestone-90",
            verifierId: "verifier-prior",
            treeIsAuthentic: false,
          }),
        ],
      }),
    });

    const result =
      await harness.stores.ports.lifecycle.submitLocalVerification(
        directVerificationInput({ isAuthentic: false }),
        NOW,
      );

    expect(result).toMatchObject({
      ok: true,
      settled: true,
      milestoneStatus: "VERIFIED_FAKE",
    });
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.adoptionRewards.every(
        (reward) => reward.status === "SWEPT_TO_POTS",
      ),
    ).toBe(true);
    for (const reward of snapshot.adoptionRewards) {
      expect(reward.sweptAt?.getTime()).toBe(NOW.getTime());
    }
    const pot = snapshot.pots.find(
      (item) => item.name === TREE_REWARD_POT_NAME,
    );
    expect(pot?.balance).toBeCloseTo(1.35, 7);
  });

  it("sweeps remaining LOCKED rewards on tree archival", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: baseSeed({
        trees: [
          makeTree({
            id: "tree-1",
            status: "PLANTED",
            isAuthentic: false,
            updatedAt: daysFromNow(-120),
          }),
        ],
        milestones: [],
        milestoneVerifications: [],
      }),
    });

    const result = await harness.stores.ports.workers.archiveOutdated(NOW);

    expect(result.archivedCount).toBe(1);
    expect(
      harness.stores.snapshot().adoptionRewards.every(
        (reward) => reward.status === "SWEPT_TO_POTS",
      ),
    ).toBe(true);
    expect(
      harness.stores.pots.get(TREE_REWARD_POT_NAME)?.balance,
    ).toBeCloseTo(1.35, 7);
  });

  it("sweeps LOCKED rewards when a dispute report is upheld against an authentic tree", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: baseSeed({
        users: [
          makeUser({ points: 10 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
        ],
        milestones: [],
        milestoneVerifications: [],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
          }),
        ],
      }),
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Confirmed fake",
    });

    expect(result).toMatchObject({ ok: true, reportId: "report-1" });
    expect(
      harness.stores.snapshot().adoptionRewards.every(
        (reward) => reward.status === "SWEPT_TO_POTS",
      ),
    ).toBe(true);
    expect(
      harness.stores.pots.get(TREE_REWARD_POT_NAME)?.balance,
    ).toBeCloseTo(1.35, 7);
  });
});
