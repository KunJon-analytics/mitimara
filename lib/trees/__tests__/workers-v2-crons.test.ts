import { describe, expect, it } from "vitest";

import { createTestMediaHarness } from "@/lib/media/testing";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import { climateZoneFallback } from "@/lib/ai/rules";
import {
  buildTreeEventId,
  shouldRouteCollusionFlaggedToJury,
} from "@/lib/trees/rules";
import { treeStepId } from "@/lib/trees/workers";

import {
  NOW,
  PLANTER,
  daysFromNow,
  makeDisputePanelAssignment,
  makeJuryAssignment,
  makeMilestone,
  makeMilestoneVerification,
  makeTree,
  makeUser,
} from "./fixtures";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

function cronRecoveryKeyAt(date: Date): string {
  return `cron:${Math.floor(date.getTime() / HOUR_MS)}`;
}
const CODE = "123e4567-e89b-12d3-a456-426614174abc";
const PHASH_A = "000000000000007f";
const PHASH_B = "00000000ffffffff";

type Seed = NonNullable<
  Parameters<typeof createTestTreeHarness>[0]
>["seed"];
type VisionScreener = NonNullable<
  NonNullable<Parameters<typeof createTestTreeHarness>[0]>["visionScreener"]
>;
type PartialVisionScreener = Pick<VisionScreener, "screenMilestone"> &
  Partial<Omit<VisionScreener, "screenMilestone">>;

function setup(seed: Seed = {}, options: {
  visionScreener?: PartialVisionScreener;
} = {}) {
  const mediaHarness = createTestMediaHarness({
    now: NOW,
    config: { cloudinaryCloudName: "demo" },
  });
  mediaHarness.cloudinaryInspector.setDefaultInspection({
    publicId: "handle-1",
    phash: PHASH_A,
    imageMetadata: {},
  });
  const harness = createTestTreeHarness({
    now: NOW,
    seed,
    media: mediaHarness.storage,
    visionScreener: options.visionScreener
      ? {
          checkVerifierContinuity: async () => ({ ok: true, matched: true }),
          ...options.visionScreener,
        }
      : undefined,
  });
  return { harness, mediaHarness };
}

describe("TreeWorkers v2 screenMilestone", () => {
  it("moves REJECT >= 0.85 to AI_REJECTED with a PII-free payload and allows one 48h re-upload then expires to VERIFIED_FAKE", async () => {
    const capturedInputs: unknown[] = [];
    const { harness, mediaHarness } = setup(
      {
        users: [
          makeUser({
            username: "secret-planter",
            points: 10,
            trustScore: 40,
            trustTier: "SEEDLING",
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            code: CODE,
            latitude: 10.5,
            longitude: 20.5,
            status: "LISTED",
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-1",
            url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/one.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_A,
            exifStatus: "STRIPPED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone(input) {
            capturedInputs.push(input);
            return {
              verdict: "REJECT",
              routeTo: "AI_REJECTED",
              confidence: 0.9,
              summary: "Stock photo detected",
              hasSaplingInSoil: false,
              visibleCodeMatches: false,
              matchesPriorLandmark: null,
              suspectedScreenOrStock: true,
            };
          },
        },
      },
    );

    const rejected = await harness.workers.screenMilestone(
      "milestone-1",
      createSimulatedTreeStepPort(),
    );
    expect(rejected).toEqual({ outcome: "ai_rejected" });
    const input = capturedInputs[0] as Record<string, unknown>;
    expect(Object.keys(input).sort()).toEqual(
      [
        "imageUrls",
        "stage",
        "priorImageUrls",
        "expectedTreeCode",
        "exifStatus",
        "coarseClimateZone",
      ].sort(),
    );
    expect(input.expectedTreeCode).toBe("174abc");
    expect(input.coarseClimateZone).toBe(climateZoneFallback(10.5));
    expect(input.exifStatus).toBe("STRIPPED");
    expect(JSON.stringify(input)).not.toContain("secret-planter");
    expect(JSON.stringify(input)).not.toContain(PLANTER.id);
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_REJECTED",
      aiVerdict: "REJECT",
      aiConfidence: 0.9,
      aiReuploadUsed: false,
    });

    // One free re-upload within 48h
    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-2",
      phash: PHASH_B,
      imageMetadata: {},
    });
    const reupload = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/two.jpg",
      type: "IMAGE",
      handle: "handle-2",
      capturedLat: 10.5,
      capturedLng: 20.5,
      capturedAt: NOW.toISOString(),
    });
    expect(reupload.ok).toBe(true);
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_SCREENING",
      aiReuploadUsed: true,
    });

    const rejectedAgain = await harness.workers.screenMilestone(
      "milestone-1",
      createSimulatedTreeStepPort(),
    );
    expect(rejectedAgain).toEqual({ outcome: "ai_rejected" });
    const secondReupload = await harness.lifecycle.submitMilestoneEvidence(
      PLANTER,
      {
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/three.jpg",
        type: "IMAGE",
        handle: "handle-2",
        capturedLat: 10.5,
        capturedLng: 20.5,
        capturedAt: NOW.toISOString(),
      },
    );
    expect(secondReupload).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });

    // After 48h of inaction, expire to VERIFIED_FAKE with -25 trust and stake kept
    const later = new Date(NOW.getTime() + 49 * HOUR_MS);
    harness.setNow(later);
    mediaHarness.setNow(later);
    const expired = await harness.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(expired.expiredFakeCount).toBe(1);
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "VERIFIED_FAKE",
    });
    expect(harness.stores.users.get(PLANTER.id)).toMatchObject({
      points: 10,
      trustScore: 15,
    });
    expect(harness.stores.trees.get("tree-1")).toMatchObject({
      status: "MATURED",
      isAuthentic: false,
    });
  });

  it("fails closed to AI_PENDING_RETRY on AI error while low-confidence verdicts still open local", async () => {
    const failing = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ id: "tree-1", code: CODE, status: "PLANTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-1",
            url: "https://cdn.example.com/photo.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_A,
            exifStatus: "STRIPPED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone() {
            throw new Error("OpenRouter 503");
          },
        },
      },
    );
    const outcome = await failing.harness.workers.screenMilestone(
      "milestone-1",
      createSimulatedTreeStepPort(),
    );
    expect(outcome).toEqual({
      outcome: "ai_pending_retry",
      nextAttempt: 1,
      nextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      retryMediaId: "media-1",
    });
    expect(failing.harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_PENDING_RETRY",
      aiAttempts: 1,
      aiNextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      aiVerdict: "ERROR",
    });
    expect(failing.harness.stores.milestones.get("milestone-1")?.openedLocalAt).toBeNull();
    expect(failing.harness.stores.trees.get("tree-1")?.status).toBe("LISTED");

    const lowConfidence = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ id: "tree-1", code: CODE, status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-1",
            url: "https://cdn.example.com/photo.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_A,
            exifStatus: "VERIFIED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone() {
            return {
              verdict: "REJECT",
              routeTo: "OPEN_LOCAL",
              confidence: 0.5,
              summary: "Needs human eyes",
            };
          },
        },
      },
    );
    expect(
      await lowConfidence.harness.workers.screenMilestone(
        "milestone-1",
        createSimulatedTreeStepPort(),
      ),
    ).toEqual({ outcome: "open_local" });
  });

  it("ignores stale or empty screening work without calling the vision screener or overwriting newer media", async () => {
    let visionCalls = 0;
    const { harness } = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ id: "tree-1", code: CODE, status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-new",
            url: "https://cdn.example.com/replacement.jpg",
            type: "IMAGE",
            handle: "handle-new",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_B,
            exifStatus: "STRIPPED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone() {
            visionCalls += 1;
            return {
              verdict: "REJECT",
              routeTo: "AI_REJECTED",
              confidence: 0.95,
              summary: "Should not run",
            };
          },
        },
      },
    );

    const stale = await harness.workers.screenMilestone(
      "milestone-1",
      createSimulatedTreeStepPort(),
      "media-old",
    );
    expect(stale).toEqual({ outcome: "ignored" });
    expect(visionCalls).toBe(0);
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_SCREENING",
      aiSummary: null,
    });
    expect(harness.stores.media.get("media-new")).toMatchObject({
      milestoneId: "milestone-1",
    });

    const staleApply = await harness.stores.ports.workers.applyMilestoneScreen(
      "milestone-1",
      {
        route: "AI_REJECTED",
        verdict: "REJECT",
        confidence: 0.95,
        summary: "Stale result",
      },
      NOW,
      "media-old",
    );
    expect(staleApply).toEqual({ outcome: "ignored" });
    expect(harness.stores.milestones.get("milestone-1")?.status).toBe(
      "AI_SCREENING",
    );

    const empty = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ id: "tree-1", code: CODE, status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
      },
      {
        visionScreener: {
          async screenMilestone() {
            visionCalls += 1;
            return {
              verdict: "PASS",
              routeTo: "OPEN_LOCAL",
              confidence: 0.95,
              summary: "Should not run",
            };
          },
        },
      },
    );
    expect(
      await empty.harness.workers.screenMilestone(
        "milestone-1",
        createSimulatedTreeStepPort(),
      ),
    ).toEqual({ outcome: "ignored" });
    expect(visionCalls).toBe(0);
    expect(empty.harness.stores.milestones.get("milestone-1")?.status).toBe(
      "AI_SCREENING",
    );
  });

  it("sends prior verified images and omits expectedTreeCode for survival stages", async () => {
    const capturedInputs: unknown[] = [];
    const { harness } = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [
          makeTree({
            id: "tree-1",
            code: CODE,
            latitude: 10.5,
            longitude: 20.5,
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-80),
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-planting",
            treeId: "tree-1",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-80),
          }),
          makeMilestone({
            id: "milestone-90",
            treeId: "tree-1",
            stage: "SURVIVAL_90D",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-planting",
            url: "https://cdn.example.com/planting.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-planting",
            phash: PHASH_A,
            exifStatus: "VERIFIED",
          },
          {
            id: "media-90",
            url: "https://cdn.example.com/day90.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-90",
            phash: PHASH_B,
            exifStatus: "STRIPPED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone(input) {
            capturedInputs.push(input);
            return {
              verdict: "PASS",
              routeTo: "OPEN_LOCAL",
              confidence: 0.95,
              summary: "Looks healthy",
            };
          },
        },
      },
    );

    expect(
      await harness.workers.screenMilestone(
        "milestone-90",
        createSimulatedTreeStepPort(),
      ),
    ).toEqual({ outcome: "open_local" });
    const input = capturedInputs[0] as Record<string, unknown>;
    expect("expectedTreeCode" in input).toBe(false);
    expect(input.priorImageUrls).toEqual([
      "https://cdn.example.com/planting.jpg",
    ]);
    expect(input.imageUrls).toEqual(["https://cdn.example.com/day90.jpg"]);
  });

  it("screens only the replacement mediaId while still sending prior verified-stage images", async () => {
    const capturedInputs: unknown[] = [];
    const { harness } = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [
          makeTree({
            id: "tree-1",
            code: CODE,
            status: "ESTABLISHED",
            isAuthentic: true,
            dateVerified: daysFromNow(-90),
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-planting",
            treeId: "tree-1",
            status: "VERIFIED_AUTHENTIC",
            verifiedAt: daysFromNow(-90),
          }),
          makeMilestone({
            id: "milestone-90",
            treeId: "tree-1",
            stage: "SURVIVAL_90D",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-planting",
            url: "https://cdn.example.com/planting.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-planting",
            phash: PHASH_A,
            exifStatus: "VERIFIED",
          },
          {
            id: "media-old",
            url: "https://cdn.example.com/old-rejected.jpg",
            type: "IMAGE",
            handle: "handle-old",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-90",
            phash: "000000000000000f",
            exifStatus: "STRIPPED",
          },
          {
            id: "media-new",
            url: "https://cdn.example.com/replacement.jpg",
            type: "IMAGE",
            handle: "handle-new",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-90",
            phash: PHASH_B,
            exifStatus: "STRIPPED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone(input) {
            capturedInputs.push(input);
            return {
              verdict: "PASS",
              routeTo: "OPEN_LOCAL",
              confidence: 0.95,
              summary: "Looks healthy",
            };
          },
        },
      },
    );

    await harness.workers.screenMilestone(
      "milestone-90",
      createSimulatedTreeStepPort(),
      "media-new",
    );
    const input = capturedInputs[0] as Record<string, unknown>;
    expect(input.imageUrls).toEqual(["https://cdn.example.com/replacement.jpg"]);
    expect(input.priorImageUrls).toEqual([
      "https://cdn.example.com/planting.jpg",
    ]);
  });
});

describe("TreeWorkers v2 survival windows and crons", () => {
  it("opens SURVIVAL_90D at Day 75 for v2 ESTABLISHED trees, skips legacyGrandfathered trees, and expires overdue milestones to EXPIRED_DEAD", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10, trustScore: 50 })],
      trees: [
        makeTree({
          id: "tree-v2",
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: new Date(NOW.getTime() - 75 * DAY_MS),
        }),
        makeTree({
          id: "tree-legacy",
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: new Date(NOW.getTime() - 75 * DAY_MS),
        }),
        makeTree({
          id: "tree-overdue",
          planterId: "other-planter",
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: new Date(NOW.getTime() - 130 * DAY_MS),
        }),
      ],
      milestones: [
        makeMilestone({
          id: "m-v2-planting",
          treeId: "tree-v2",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: new Date(NOW.getTime() - 75 * DAY_MS),
        }),
        makeMilestone({
          id: "m-legacy-planting",
          treeId: "tree-legacy",
          status: "VERIFIED_AUTHENTIC",
          legacyGrandfathered: true,
          verifiedAt: new Date(NOW.getTime() - 75 * DAY_MS),
        }),
        makeMilestone({
          id: "m-overdue-planting",
          treeId: "tree-overdue",
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: new Date(NOW.getTime() - 130 * DAY_MS),
        }),
        makeMilestone({
          id: "m-overdue-90",
          treeId: "tree-overdue",
          stage: "SURVIVAL_90D",
          status: "AWAITING_EVIDENCE",
          windowOpensAt: new Date(NOW.getTime() - 55 * DAY_MS),
          windowClosesAt: new Date(NOW.getTime() - 10 * DAY_MS),
        }),
      ],
    });

    const result = await harness.workers.openSurvivalWindows(
      createSimulatedTreeStepPort(),
    );
    expect(result).toMatchObject({
      openedCount: 1,
      expiredDeadCount: 1,
      reminders: [],
    });
    expect(result.openedMilestones).toEqual([
      {
        milestoneId: "milestone-1",
        treeId: "tree-v2",
        planterId: PLANTER.id,
        stage: "SURVIVAL_90D",
        windowClosesAt: new Date(NOW.getTime() + 45 * DAY_MS),
      },
    ]);
    const snapshot = harness.stores.snapshot();
    const created = snapshot.milestones.find(
      (milestone) =>
        milestone.treeId === "tree-v2" &&
        milestone.stage === "SURVIVAL_90D",
    );
    expect(created).toMatchObject({
      status: "AWAITING_EVIDENCE",
      windowOpensAt: new Date(NOW.getTime()),
      windowClosesAt: new Date(NOW.getTime() + 45 * DAY_MS),
    });
    expect(
      snapshot.milestones.some(
        (milestone) =>
          milestone.treeId === "tree-legacy" &&
          milestone.stage === "SURVIVAL_90D",
      ),
    ).toBe(false);
    expect(
      snapshot.milestones.find((milestone) => milestone.id === "m-overdue-90"),
    ).toMatchObject({
      status: "EXPIRED_DEAD",
    });
    // Day-0 rewards preserved: no point clawback for EXPIRED_DEAD
    expect(snapshot.users.find((user) => user.id === PLANTER.id)?.points).toBe(10);

    // re-running is idempotent for already-created milestones
    const replay = await harness.workers.openSurvivalWindows(
      createSimulatedTreeStepPort(),
    );
    expect(replay).toEqual({
      openedCount: 0,
      expiredDeadCount: 0,
      openedMilestones: [],
      reminders: [],
    });
  });

  it("scans open survival windows and emits 14d and 3d reminders with bucket dedupe keys", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [
        makeTree({
          id: "tree-14d",
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: new Date(NOW.getTime() - 80 * DAY_MS),
        }),
        makeTree({
          id: "tree-3d",
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: new Date(NOW.getTime() - 80 * DAY_MS),
        }),
      ],
      milestones: [
        makeMilestone({
          id: "m-14d",
          treeId: "tree-14d",
          stage: "SURVIVAL_90D",
          status: "AWAITING_EVIDENCE",
          windowOpensAt: new Date(NOW.getTime() - 10 * DAY_MS),
          windowClosesAt: new Date(NOW.getTime() + 10 * DAY_MS),
        }),
        makeMilestone({
          id: "m-3d",
          treeId: "tree-3d",
          stage: "SURVIVAL_90D",
          status: "AWAITING_EVIDENCE",
          windowOpensAt: new Date(NOW.getTime() - 17 * DAY_MS),
          windowClosesAt: new Date(NOW.getTime() + 2 * DAY_MS),
        }),
      ],
    });
    const steps = createSimulatedTreeStepPort();

    const result = await harness.workers.openSurvivalWindows(steps);

    expect(result.openedCount).toBe(0);
    expect(result.expiredDeadCount).toBe(0);
    expect(result.reminders).toEqual([
      expect.objectContaining({
        milestoneId: "m-14d",
        treeId: "tree-14d",
        planterId: PLANTER.id,
        bucket: "14d",
      }),
      expect.objectContaining({
        milestoneId: "m-3d",
        treeId: "tree-3d",
        planterId: PLANTER.id,
        bucket: "3d",
      }),
    ]);
    expect(steps.emitted).toEqual([
      expect.objectContaining({
        name: "notifications/user.notify",
        data: {
          notifications: expect.arrayContaining([
            expect.objectContaining({
              type: "SURVIVAL_WINDOW_REMINDER",
              dedupeKey: "survival-reminder:m-14d:14d",
              subroute: "/app/tree/tree-14d",
            }),
            expect.objectContaining({
              type: "SURVIVAL_WINDOW_REMINDER",
              dedupeKey: "survival-reminder:m-3d:3d",
              subroute: "/app/tree/tree-3d",
            }),
          ]),
        },
      }),
    ]);
  });

  it("escalates OPEN_LOCAL > 7d to OPEN_JURY preserving prior local votes and expires OPEN_JURY at 90d refunding planter stake", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 5, trustTier: "SEEDLING" })],
      trees: [
        makeTree({ id: "tree-1", status: "LISTED" }),
        makeTree({ id: "tree-2", status: "LISTED", planterId: "other" }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          treeId: "tree-1",
          status: "OPEN_LOCAL",
          openedLocalAt: new Date(NOW.getTime() - 8 * DAY_MS),
        }),
        makeMilestone({
          id: "milestone-2",
          treeId: "tree-2",
          status: "OPEN_LOCAL",
          openedLocalAt: new Date(NOW.getTime() - 2 * DAY_MS),
        }),
      ],
      milestoneVerifications: [
        makeMilestoneVerification({
          id: "mver-1",
          milestoneId: "milestone-1",
          verifierId: "verifier-1",
          treeIsAuthentic: true,
        }),
      ],
    });
    const escalated = await harness.workers.escalateUnverifiedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(escalated).toEqual({ escalatedCount: 1 });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_JURY",
      escalatedJuryAt: NOW,
    });
    expect(harness.stores.milestones.get("milestone-2")?.status).toBe(
      "OPEN_LOCAL",
    );
    expect(
      harness.stores.snapshot().milestoneVerifications,
    ).toEqual([
      expect.objectContaining({
        id: "mver-1",
        milestoneId: "milestone-1",
        treeIsAuthentic: true,
      }),
    ]);

    const unresolved = setup({
      users: [makeUser({ points: 5, trustTier: "SEEDLING" })],
      trees: [makeTree({ id: "tree-1", status: "LISTED" })],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          treeId: "tree-1",
          status: "OPEN_JURY",
          escalatedJuryAt: new Date(NOW.getTime() - 91 * DAY_MS),
        }),
      ],
    });
    const expired = await unresolved.harness.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(expired.expiredUnresolvedCount).toBe(1);
    expect(unresolved.harness.stores.milestones.get("milestone-1")?.status).toBe(
      "EXPIRED_UNRESOLVED",
    );
    expect(unresolved.harness.stores.users.get(PLANTER.id)?.points).toBe(10);
  });

  it("refunds persisted PLANTING stake on EXPIRED_UNRESOLVED even when tier changes, and falls back to tier stake for legacy null", async () => {
    const unresolvedSeed = (input: {
      points: number;
      trustTier: "RESTRICTED" | "STEWARD";
      stakeDebited: number | null;
    }) =>
      setup({
        users: [
          makeUser({
            points: input.points,
            trustTier: input.trustTier,
          }),
        ],
        trees: [makeTree({ id: "tree-1", status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "OPEN_JURY",
            escalatedJuryAt: new Date(NOW.getTime() - 91 * DAY_MS),
            stakeDebited: input.stakeDebited,
          }),
        ],
      });

    // (a) GUARDIAN staked 2, then dropped to RESTRICTED before expiry: refund 2, not 10.
    const dropped = unresolvedSeed({
      points: 8,
      trustTier: "RESTRICTED",
      stakeDebited: 2,
    });
    await dropped.harness.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(
      dropped.harness.stores.milestones.get("milestone-1")?.status,
    ).toBe("EXPIRED_UNRESOLVED");
    expect(
      dropped.harness.stores.users.get(PLANTER.id)?.points,
    ).toBe(10);

    // (b) RESTRICTED planter staked 10, then rose to STEWARD before expiry: refund 10, not 3.
    const rose = unresolvedSeed({
      points: 10,
      trustTier: "STEWARD",
      stakeDebited: 10,
    });
    await rose.harness.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(rose.harness.stores.users.get(PLANTER.id)?.points).toBe(20);

    // (c) Pre-R2 milestones with null persisted stake fall back to the tier-computed stake.
    const legacy = unresolvedSeed({
      points: 10,
      trustTier: "STEWARD",
      stakeDebited: null,
    });
    await legacy.harness.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(legacy.harness.stores.users.get(PLANTER.id)?.points).toBe(13);
  });

  it("archives PLANTING trees, refunds unsettled verifier stakes, and expires jury leases on EXPIRED_UNRESOLVED", async () => {
    const { harness } = setup({
      users: [
        makeUser({ points: 5 }),
        makeUser({ id: "verifier-1", username: "verifier-1", points: 7 }),
        makeUser({ id: "verifier-2", username: "verifier-2", points: 9 }),
      ],
      trees: [
        makeTree({ id: "tree-1", status: "LISTED" }),
        makeTree({
          id: "tree-2",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          treeId: "tree-1",
          stage: "PLANTING",
          status: "OPEN_JURY",
          escalatedJuryAt: new Date(NOW.getTime() - 91 * DAY_MS),
          stakeDebited: 5,
        }),
        makeMilestone({
          id: "milestone-2",
          treeId: "tree-2",
          stage: "SURVIVAL_90D",
          status: "OPEN_JURY",
          escalatedJuryAt: new Date(NOW.getTime() - 91 * DAY_MS),
          stakeDebited: 2,
        }),
      ],
      milestoneVerifications: [
        makeMilestoneVerification({
          id: "mver-unsettled",
          milestoneId: "milestone-1",
          verifierId: "verifier-1",
          stakeDebited: 3,
          rewardSettled: false,
        }),
        makeMilestoneVerification({
          id: "mver-settled",
          milestoneId: "milestone-1",
          verifierId: "verifier-2",
          stakeDebited: 3,
          rewardSettled: true,
        }),
      ],
      juryAssignments: [
        makeJuryAssignment({
          id: "jury-assigned",
          stewardId: "steward-1",
          milestoneId: "milestone-1",
          status: "ASSIGNED",
          expiresAt: daysFromNow(1),
        }),
        makeJuryAssignment({
          id: "jury-submitted",
          stewardId: "steward-2",
          milestoneId: "milestone-1",
          status: "SUBMITTED",
        }),
        makeJuryAssignment({
          id: "jury-other",
          stewardId: "steward-3",
          milestoneId: "milestone-2",
          status: "ASSIGNED",
          expiresAt: daysFromNow(1),
        }),
        makeJuryAssignment({
          id: "jury-unrelated",
          stewardId: "steward-4",
          milestoneId: "milestone-unrelated",
          status: "ASSIGNED",
          expiresAt: daysFromNow(1),
        }),
      ],
    });

    const result = await harness.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );

    expect(result.expiredUnresolvedCount).toBe(2);
    const snapshot = harness.stores.snapshot();
    expect(snapshot.milestones.find((m) => m.id === "milestone-1")?.status).toBe(
      "EXPIRED_UNRESOLVED",
    );
    expect(snapshot.trees.find((tree) => tree.id === "tree-1")).toMatchObject({
      archivedAt: NOW,
    });
    expect(snapshot.trees.find((tree) => tree.id === "tree-2")?.archivedAt).toBeNull();
    expect(snapshot.users.find((user) => user.id === PLANTER.id)?.points).toBe(
      10,
    );
    expect(
      snapshot.users.find((user) => user.id === "verifier-1")?.points,
    ).toBe(10);
    expect(
      snapshot.users.find((user) => user.id === "verifier-2")?.points,
    ).toBe(9);
    expect(
      snapshot.milestoneVerifications.find((v) => v.id === "mver-unsettled"),
    ).toMatchObject({ rewardSettled: true });
    expect(
      snapshot.milestoneVerifications.find((v) => v.id === "mver-settled"),
    ).toMatchObject({ rewardSettled: true });
    expect(
      snapshot.juryAssignments.find((a) => a.id === "jury-assigned")?.status,
    ).toBe("EXPIRED");
    expect(
      snapshot.juryAssignments.find((a) => a.id === "jury-submitted")?.status,
    ).toBe("SUBMITTED");
    expect(
      snapshot.juryAssignments.find((a) => a.id === "jury-other")?.status,
    ).toBe("EXPIRED");
    expect(
      snapshot.juryAssignments.find((a) => a.id === "jury-unrelated")?.status,
    ).toBe("ASSIGNED");
  });

  it("routes stale AI_SCREENING milestones (> 1h) fail-closed to OPEN_JURY with aiUnverifiedFlag while leaving fresh ones alone", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [
        makeTree({ id: "tree-stale", status: "LISTED" }),
        makeTree({ id: "tree-fresh", status: "LISTED" }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-stale",
          treeId: "tree-stale",
          status: "AI_SCREENING",
          updatedAt: new Date(NOW.getTime() - 2 * HOUR_MS),
        }),
        makeMilestone({
          id: "milestone-fresh",
          treeId: "tree-fresh",
          status: "AI_SCREENING",
          updatedAt: new Date(NOW.getTime() - 30 * 60 * 1000),
        }),
      ],
    });
    const result = await harness.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(result).toEqual({ expiredFakeCount: 0, expiredUnresolvedCount: 0 });
    expect(harness.stores.milestones.get("milestone-stale")).toMatchObject({
      status: "OPEN_JURY",
      escalatedJuryAt: NOW,
      aiUnverifiedFlag: true,
      aiVerdict: "ERROR",
    });
    expect(harness.stores.milestones.get("milestone-stale")?.openedLocalAt).toBeNull();
    expect(harness.stores.milestones.get("milestone-fresh")?.status).toBe(
      "AI_SCREENING",
    );
  });

  it("escalates stalled, null-retry, and media-less AI_PENDING_RETRY milestones fail-closed to OPEN_JURY", async () => {
    const milestones = [
      "stalled-retry",
      "within-grace",
      "null-retry-stale",
      "null-retry-fresh",
      "zero-image",
      "future-retry",
      "flagged-retry",
    ];
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: milestones.map((id) =>
        makeTree({
          id: `tree-${id}`,
          status: id === "flagged-retry" ? "FLAGGED" : "LISTED",
        }),
      ),
      milestones: [
        makeMilestone({
          id: "stalled-retry",
          treeId: "tree-stalled-retry",
          status: "AI_PENDING_RETRY",
          aiNextRetryAt: new Date(NOW.getTime() - 2 * HOUR_MS),
        }),
        makeMilestone({
          id: "within-grace",
          treeId: "tree-within-grace",
          status: "AI_PENDING_RETRY",
          aiNextRetryAt: new Date(NOW.getTime() - 30 * 60 * 1000),
        }),
        makeMilestone({
          id: "null-retry-stale",
          treeId: "tree-null-retry-stale",
          status: "AI_PENDING_RETRY",
          aiNextRetryAt: null,
          updatedAt: new Date(NOW.getTime() - 2 * HOUR_MS),
        }),
        makeMilestone({
          id: "null-retry-fresh",
          treeId: "tree-null-retry-fresh",
          status: "AI_PENDING_RETRY",
          aiNextRetryAt: null,
          updatedAt: new Date(NOW.getTime() - 30 * 60 * 1000),
        }),
        makeMilestone({
          id: "zero-image",
          treeId: "tree-zero-image",
          status: "AI_PENDING_RETRY",
          aiNextRetryAt: new Date(NOW.getTime() + 10 * 60 * 1000),
        }),
        makeMilestone({
          id: "future-retry",
          treeId: "tree-future-retry",
          status: "AI_PENDING_RETRY",
          aiNextRetryAt: new Date(NOW.getTime() + 10 * 60 * 1000),
        }),
        makeMilestone({
          id: "flagged-retry",
          treeId: "tree-flagged-retry",
          status: "AI_PENDING_RETRY",
          aiNextRetryAt: new Date(NOW.getTime() - 2 * HOUR_MS),
        }),
      ],
      media: [
        "stalled-retry",
        "within-grace",
        "null-retry-stale",
        "null-retry-fresh",
        "future-retry",
        "flagged-retry",
      ].map((id, index) => ({
        id: `media-${id}`,
        url: `https://cdn.example.com/${id}.jpg`,
        type: "IMAGE" as const,
        handle: `handle-${index}`,
        treeId: `tree-${id}`,
        treeVerificationId: null,
        milestoneId: id,
        phash: `00000000000000${(index + 1).toString(16).padStart(2, "0")}`,
        exifStatus: "STRIPPED" as const,
      })),
    });

    const result = await harness.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(result).toEqual({ expiredFakeCount: 0, expiredUnresolvedCount: 0 });

    for (const id of [
      "stalled-retry",
      "null-retry-stale",
      "zero-image",
    ]) {
      expect(harness.stores.milestones.get(id), id).toMatchObject({
        status: "OPEN_JURY",
        escalatedJuryAt: NOW,
        aiVerdict: "ERROR",
        aiUnverifiedFlag: true,
        aiNextRetryAt: null,
      });
    }
    for (const id of [
      "within-grace",
      "null-retry-fresh",
      "future-retry",
      "flagged-retry",
    ]) {
      expect(harness.stores.milestones.get(id)?.status, id).toBe(
        "AI_PENDING_RETRY",
      );
    }
  });

  it("skips AI_SCREENING, AI_REJECTED, and OPEN_JURY milestones on FLAGGED trees while transitioning identical milestones on non-FLAGGED trees", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [
        makeTree({ id: "tree-flagged", status: "FLAGGED" }),
        makeTree({ id: "tree-open", status: "LISTED" }),
      ],
      milestones: [
        makeMilestone({
          id: "flagged-screening",
          treeId: "tree-flagged",
          status: "AI_SCREENING",
          updatedAt: new Date(NOW.getTime() - 2 * HOUR_MS),
        }),
        makeMilestone({
          id: "open-screening",
          treeId: "tree-open",
          status: "AI_SCREENING",
          updatedAt: new Date(NOW.getTime() - 2 * HOUR_MS),
        }),
        makeMilestone({
          id: "flagged-rejected",
          treeId: "tree-flagged",
          status: "AI_REJECTED",
          rejectedAt: new Date(NOW.getTime() - 49 * HOUR_MS),
          updatedAt: new Date(NOW.getTime() - 49 * HOUR_MS),
        }),
        makeMilestone({
          id: "open-rejected",
          treeId: "tree-open",
          status: "AI_REJECTED",
          rejectedAt: new Date(NOW.getTime() - 49 * HOUR_MS),
          updatedAt: new Date(NOW.getTime() - 49 * HOUR_MS),
        }),
        makeMilestone({
          id: "flagged-unresolved",
          treeId: "tree-flagged",
          status: "OPEN_JURY",
          escalatedJuryAt: new Date(NOW.getTime() - 91 * DAY_MS),
        }),
        makeMilestone({
          id: "open-unresolved",
          treeId: "tree-open",
          status: "OPEN_JURY",
          escalatedJuryAt: new Date(NOW.getTime() - 91 * DAY_MS),
        }),
      ],
    });

    const result = await harness.workers.expireAiRejectedMilestones(
      createSimulatedTreeStepPort(),
    );
    expect(result).toEqual({ expiredFakeCount: 1, expiredUnresolvedCount: 1 });
    expect(
      harness.stores.milestones.get("flagged-screening")?.status,
    ).toBe("AI_SCREENING");
    expect(
      harness.stores.milestones.get("flagged-rejected")?.status,
    ).toBe("AI_REJECTED");
    expect(
      harness.stores.milestones.get("flagged-unresolved")?.status,
    ).toBe("OPEN_JURY");
    expect(harness.stores.milestones.get("open-screening")).toMatchObject({
      status: "OPEN_JURY",
      aiUnverifiedFlag: true,
    });
    expect(harness.stores.milestones.get("open-rejected")?.status).toBe(
      "VERIFIED_FAKE",
    );
    expect(harness.stores.milestones.get("open-unresolved")?.status).toBe(
      "EXPIRED_UNRESOLVED",
    );
  });

  it("increments aiAttempts with +2m/+5m backoff on attempts 1 and 2, then escalates to OPEN_JURY on attempt 3", async () => {
    const { harness } = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ id: "tree-1", status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-1",
            url: "https://cdn.example.com/photo.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_A,
            exifStatus: "STRIPPED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone() {
            throw new Error("OpenRouter 429 timeout");
          },
        },
      },
    );
    const steps = createSimulatedTreeStepPort();

    expect(
      await harness.workers.screenMilestone("milestone-1", steps, undefined, 0),
    ).toEqual({
      outcome: "ai_pending_retry",
      nextAttempt: 1,
      nextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      retryMediaId: "media-1",
    });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_PENDING_RETRY",
      aiAttempts: 1,
      aiNextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      aiVerdict: "ERROR",
    });

    expect(
      await harness.workers.screenMilestone("milestone-1", steps, undefined, 1),
    ).toEqual({
      outcome: "ai_pending_retry",
      nextAttempt: 2,
      nextRetryAt: new Date(NOW.getTime() + 5 * 60 * 1000),
      retryMediaId: "media-1",
    });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_PENDING_RETRY",
      aiAttempts: 2,
      aiNextRetryAt: new Date(NOW.getTime() + 5 * 60 * 1000),
      aiVerdict: "ERROR",
    });

    expect(
      await harness.workers.screenMilestone("milestone-1", steps, undefined, 2),
    ).toEqual({ outcome: "open_jury" });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_JURY",
      aiAttempts: 3,
      aiUnverifiedFlag: true,
      aiVerdict: "ERROR",
      escalatedJuryAt: NOW,
      aiNextRetryAt: null,
    });
    expect(harness.stores.milestones.get("milestone-1")?.status).not.toBe(
      "OPEN_LOCAL",
    );
  });

  it("forces OPEN_JURY for PHASH_MISSING media even when the AI verdict is PASS", async () => {
    const { harness } = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ id: "tree-1", status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-1",
            url: "https://cdn.example.com/photo.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: null,
            exifStatus: "VERIFIED",
            captureWarnings: ["PHASH_MISSING"],
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone() {
            return {
              verdict: "PASS",
              routeTo: "OPEN_LOCAL",
              confidence: 0.95,
              summary: "Looks healthy",
            };
          },
        },
      },
    );

    expect(
      await harness.workers.screenMilestone(
        "milestone-1",
        createSimulatedTreeStepPort(),
      ),
    ).toEqual({ outcome: "open_jury" });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_JURY",
      escalatedJuryAt: NOW,
      aiVerdict: "PASS",
    });
  });

  it("retryAiScreening requeues due AI_PENDING_RETRY milestones with an attempt-scoped event", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [
        makeTree({ id: "tree-1", status: "LISTED" }),
        makeTree({ id: "tree-2", status: "LISTED" }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          treeId: "tree-1",
          status: "AI_PENDING_RETRY",
          aiAttempts: 1,
          aiNextRetryAt: new Date(NOW.getTime() - 1000),
        }),
        makeMilestone({
          id: "milestone-2",
          treeId: "tree-2",
          status: "AI_PENDING_RETRY",
          aiAttempts: 1,
          aiNextRetryAt: new Date(NOW.getTime() + 60_000),
        }),
      ],
      media: [
        {
          id: "media-1",
          url: "https://cdn.example.com/photo.jpg",
          type: "IMAGE",
          handle: "handle-1",
          treeId: "tree-1",
          treeVerificationId: null,
          milestoneId: "milestone-1",
          phash: PHASH_A,
          exifStatus: "STRIPPED",
        },
        {
          id: "media-2",
          url: "https://cdn.example.com/photo-2.jpg",
          type: "IMAGE",
          handle: "handle-2",
          treeId: "tree-2",
          treeVerificationId: null,
          milestoneId: "milestone-2",
          phash: PHASH_B,
          exifStatus: "STRIPPED",
        },
      ],
    });
    const steps = createSimulatedTreeStepPort();

    await expect(harness.workers.retryAiScreening(steps)).resolves.toEqual({
      requeuedCount: 1,
    });
    const emitted = steps.emitted.filter(
      (event) => event.name === "tree/milestone.screen",
    );
    const recoveryKey = cronRecoveryKeyAt(NOW);
    expect(emitted).toEqual([
      {
        id: `${buildTreeEventId.milestoneScreen("milestone-1", "media-1", 1)}:${recoveryKey}`,
        name: "tree/milestone.screen",
        data: {
          milestoneId: "milestone-1",
          mediaId: "media-1",
          attempt: 1,
          recoveryKey,
        },
      },
    ]);
    expect(steps.emitCalls).toHaveLength(1);
    expect(steps.emitCalls[0]?.stepId).toBe(treeStepId.retryAiScreeningBatch);
  });

  it("schedules an AI retry with durable sleep and a deterministic idempotent event id", async () => {
    const { harness } = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ id: "tree-1", status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-1",
            url: "https://cdn.example.com/photo.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_A,
            exifStatus: "STRIPPED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone() {
            throw new Error("OpenRouter timeout");
          },
        },
      },
    );
    const steps = createSimulatedTreeStepPort({ sleep: true });

    const result = await harness.workers.screenMilestone(
      "milestone-1",
      steps,
      "media-1",
      0,
    );

    expect(result).toEqual({
      outcome: "ai_pending_retry",
      nextAttempt: 1,
      nextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      retryMediaId: "media-1",
    });
    expect(steps.sleepCalls).toEqual([
      {
        stepId: treeStepId.screenMilestone.retrySleep(
          "milestone-1",
          "media-1",
          0,
        ),
        duration: "120s",
      },
    ]);
    const retryEmitStepId = treeStepId.screenMilestone.retryEmit(
      "milestone-1",
      "media-1",
      0,
    );
    expect(steps.emitCalls.filter((call) => call.stepId === retryEmitStepId)).toHaveLength(1);
    expect(
      steps.emitted.filter((event) => event.name === "tree/milestone.screen"),
    ).toEqual([
      {
        id: buildTreeEventId.milestoneScreen("milestone-1", "media-1", 1),
        name: "tree/milestone.screen",
        data: { milestoneId: "milestone-1", mediaId: "media-1", attempt: 1 },
      },
    ]);
  });

  it("aligns sleep-retry mediaId and event id with the cron selection for multi-image milestones", async () => {
    const { harness } = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ id: "tree-1", status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-b",
            url: "https://cdn.example.com/photo-b.jpg",
            type: "IMAGE",
            handle: "handle-b",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_B,
            exifStatus: "STRIPPED",
          },
          {
            id: "media-a",
            url: "https://cdn.example.com/photo-a.jpg",
            type: "IMAGE",
            handle: "handle-a",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_A,
            exifStatus: "STRIPPED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone() {
            throw new Error("OpenRouter timeout");
          },
        },
      },
    );
    const steps = createSimulatedTreeStepPort({ sleep: true });

    const result = await harness.workers.screenMilestone(
      "milestone-1",
      steps,
      "media-b",
      0,
    );

    const expectedEvent = {
      id: buildTreeEventId.milestoneScreen("milestone-1", "media-a", 1),
      name: "tree/milestone.screen",
      data: { milestoneId: "milestone-1", mediaId: "media-a", attempt: 1 },
    };
    expect(result).toEqual({
      outcome: "ai_pending_retry",
      nextAttempt: 1,
      nextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      retryMediaId: "media-a",
    });
    expect(steps.sleepCalls).toEqual([
      {
        stepId: treeStepId.screenMilestone.retrySleep(
          "milestone-1",
          "media-a",
          0,
        ),
        duration: "120s",
      },
    ]);
    const sleepEvents = steps.emitted.filter(
      (event) => event.name === "tree/milestone.screen",
    );
    expect(sleepEvents).toEqual([expectedEvent]);

    const cronTime = new Date(NOW.getTime() + 3 * 60 * 1000);
    harness.setNow(cronTime);
    const cronSteps = createSimulatedTreeStepPort();
    await expect(harness.workers.retryAiScreening(cronSteps)).resolves.toEqual({
      requeuedCount: 1,
    });
    const recoveryKey = cronRecoveryKeyAt(cronTime);
    const cronEvents = cronSteps.emitted.filter(
      (event) => event.name === "tree/milestone.screen",
    );
    expect(cronEvents).toEqual([
      {
        id: `${buildTreeEventId.milestoneScreen("milestone-1", "media-a", 1)}:${recoveryKey}`,
        name: "tree/milestone.screen",
        data: {
          milestoneId: "milestone-1",
          mediaId: "media-a",
          attempt: 1,
          recoveryKey,
        },
      },
    ]);
    expect(cronEvents[0]?.id).not.toBe(sleepEvents[0]?.id);
  });

  it("does not sleep or emit a retry event when steps.sleep is omitted", async () => {
    const { harness } = setup(
      {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ id: "tree-1", status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_SCREENING",
          }),
        ],
        media: [
          {
            id: "media-1",
            url: "https://cdn.example.com/photo.jpg",
            type: "IMAGE",
            handle: "handle-1",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_A,
            exifStatus: "STRIPPED",
          },
        ],
      },
      {
        visionScreener: {
          async screenMilestone() {
            throw new Error("OpenRouter timeout");
          },
        },
      },
    );
    const steps = createSimulatedTreeStepPort();

    const result = await harness.workers.screenMilestone(
      "milestone-1",
      steps,
      "media-1",
      0,
    );

    expect(result).toEqual({
      outcome: "ai_pending_retry",
      nextAttempt: 1,
      nextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      retryMediaId: "media-1",
    });
    expect(steps.sleepCalls).toEqual([]);
    expect(steps.emitted.filter((event) => event.name === "tree/milestone.screen")).toEqual([]);
  });

  it("does not sleep or emit a retry when screening resolves to local, jury, or rejected", async () => {
    const routes = [
      {
        verdict: "PASS" as const,
        routeTo: "OPEN_LOCAL" as const,
        confidence: 0.95,
        summary: "Looks healthy",
        expected: "open_local" as const,
      },
      {
        verdict: "NEEDS_REVIEW" as const,
        routeTo: "OPEN_JURY" as const,
        confidence: 0.8,
        summary: "Needs human review",
        expected: "open_jury" as const,
      },
      {
        verdict: "REJECT" as const,
        routeTo: "AI_REJECTED" as const,
        confidence: 0.95,
        summary: "Stock photo detected",
        expected: "ai_rejected" as const,
      },
    ];

    for (const route of routes) {
      const { harness } = setup(
        {
          users: [makeUser({ points: 10 })],
          trees: [makeTree({ id: "tree-1", status: "LISTED" })],
          milestones: [
            makeMilestone({
              id: "milestone-1",
              treeId: "tree-1",
              status: "AI_SCREENING",
            }),
          ],
          media: [
            {
              id: "media-1",
              url: "https://cdn.example.com/photo.jpg",
              type: "IMAGE",
              handle: "handle-1",
              treeId: "tree-1",
              treeVerificationId: null,
              milestoneId: "milestone-1",
              phash: PHASH_A,
              exifStatus: "VERIFIED",
            },
          ],
        },
        {
          visionScreener: {
            async screenMilestone() {
              return route;
            },
          },
        },
      );
      const steps = createSimulatedTreeStepPort({ sleep: true });

      await expect(
        harness.workers.screenMilestone("milestone-1", steps, "media-1", 0),
      ).resolves.toEqual({ outcome: route.expected });
      expect(steps.sleepCalls).toEqual([]);
      expect(
        steps.emitted.filter((event) => event.name === "tree/milestone.screen"),
      ).toEqual([]);
    }
  });

  it("batches all due AI screening retries into one emit call", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [
        makeTree({ id: "tree-1", status: "LISTED" }),
        makeTree({ id: "tree-2", status: "LISTED" }),
        makeTree({ id: "tree-3", status: "LISTED" }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          treeId: "tree-1",
          status: "AI_PENDING_RETRY",
          aiAttempts: 1,
          aiNextRetryAt: new Date(NOW.getTime() - 2000),
        }),
        makeMilestone({
          id: "milestone-2",
          treeId: "tree-2",
          status: "AI_PENDING_RETRY",
          aiAttempts: 2,
          aiNextRetryAt: new Date(NOW.getTime() - 1000),
        }),
        makeMilestone({
          id: "milestone-3",
          treeId: "tree-3",
          status: "AI_PENDING_RETRY",
          aiAttempts: 1,
          aiNextRetryAt: new Date(NOW.getTime() + 60_000),
        }),
      ],
      media: [
        {
          id: "media-1",
          url: "https://cdn.example.com/photo-1.jpg",
          type: "IMAGE",
          handle: "handle-1",
          treeId: "tree-1",
          treeVerificationId: null,
          milestoneId: "milestone-1",
          phash: PHASH_A,
          exifStatus: "STRIPPED",
        },
        {
          id: "media-2",
          url: "https://cdn.example.com/photo-2.jpg",
          type: "IMAGE",
          handle: "handle-2",
          treeId: "tree-2",
          treeVerificationId: null,
          milestoneId: "milestone-2",
          phash: PHASH_B,
          exifStatus: "STRIPPED",
        },
        {
          id: "media-3",
          url: "https://cdn.example.com/photo-3.jpg",
          type: "IMAGE",
          handle: "handle-3",
          treeId: "tree-3",
          treeVerificationId: null,
          milestoneId: "milestone-3",
          phash: PHASH_A,
          exifStatus: "STRIPPED",
        },
      ],
    });
    const steps = createSimulatedTreeStepPort();

    await expect(harness.workers.retryAiScreening(steps)).resolves.toEqual({
      requeuedCount: 2,
    });

    const recoveryKey = cronRecoveryKeyAt(NOW);
    expect(steps.emitCalls).toHaveLength(1);
    expect(steps.emitCalls[0]).toEqual({
      stepId: treeStepId.retryAiScreeningBatch,
      events: [
        {
          id: `${buildTreeEventId.milestoneScreen("milestone-1", "media-1", 1)}:${recoveryKey}`,
          name: "tree/milestone.screen",
          data: {
            milestoneId: "milestone-1",
            mediaId: "media-1",
            attempt: 1,
            recoveryKey,
          },
        },
        {
          id: `${buildTreeEventId.milestoneScreen("milestone-2", "media-2", 2)}:${recoveryKey}`,
          name: "tree/milestone.screen",
          data: {
            milestoneId: "milestone-2",
            mediaId: "media-2",
            attempt: 2,
            recoveryKey,
          },
        },
      ],
    });
  });

  it("does not emit anything when no AI screening retries are due", async () => {
    const { harness } = setup();
    const steps = createSimulatedTreeStepPort();

    await expect(harness.workers.retryAiScreening(steps)).resolves.toEqual({
      requeuedCount: 0,
    });
    expect(steps.emitCalls).toEqual([]);
    expect(steps.emitted).toEqual([]);
  });

  it("uses attempt-scoped screen milestone step ids", () => {
    expect(treeStepId.screenMilestone.load("m-1", "media-1", 0)).not.toBe(
      treeStepId.screenMilestone.load("m-1", "media-1", 1),
    );
    expect(treeStepId.screenMilestone.screen("m-1", "media-1", 0)).not.toBe(
      treeStepId.screenMilestone.screen("m-1", "media-1", 1),
    );
    expect(treeStepId.screenMilestone.apply("m-1", "media-1", 0)).not.toBe(
      treeStepId.screenMilestone.apply("m-1", "media-1", 1),
    );
  });

  it("expires stale ASSIGNED jury assignments past their TTL", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "LISTED" })],
      milestones: [makeMilestone({ status: "OPEN_JURY" })],
      juryAssignments: [
        makeJuryAssignment({
          id: "jury-stale",
          stewardId: "steward-1",
          expiresAt: new Date(NOW.getTime() - 60 * 1000),
        }),
        makeJuryAssignment({
          id: "jury-active",
          stewardId: "steward-2",
          expiresAt: new Date(NOW.getTime() + 10 * 60 * 1000),
        }),
      ],
      disputePanelAssignments: [
        makeDisputePanelAssignment({
          id: "panel-stale",
          reportId: "report-1",
          panelistId: "steward-1",
          expiresAt: new Date(NOW.getTime() - 60 * 1000),
        }),
        makeDisputePanelAssignment({
          id: "panel-active",
          reportId: "report-1",
          panelistId: "steward-2",
          expiresAt: new Date(NOW.getTime() + 10 * 60 * 1000),
        }),
      ],
    });
    const result = await harness.workers.expireStaleJuryAssignments(
      createSimulatedTreeStepPort(),
    );
    expect(result).toEqual({ expiredCount: 2 });
    expect(harness.stores.juryAssignments.get("jury-stale")?.status).toBe(
      "EXPIRED",
    );
    expect(harness.stores.juryAssignments.get("jury-active")?.status).toBe(
      "ASSIGNED",
    );
    expect(harness.stores.disputePanelAssignments.get("panel-stale")?.status).toBe(
      "EXPIRED",
    );
    expect(
      harness.stores.disputePanelAssignments.get("panel-active")?.status,
    ).toBe("ASSIGNED");
  });
});

describe("TreeWorkers v2 collusion-flagged routing", () => {
  function findMilestoneIdForRoute(target: boolean): string {
    for (let index = 0; index < 5000; index += 1) {
      const id = `milestone-collusion-${index}`;
      if (shouldRouteCollusionFlaggedToJury(id) === target) {
        return id;
      }
    }
    throw new Error("Unable to find milestone id for collusion hash split");
  }

  function flaggedPlanterSeed(
    milestoneId: string,
    planterOverrides: Record<string, unknown> = {},
  ): Seed {
    return {
      users: [
        makeUser({
          id: PLANTER.id,
          username: PLANTER.username,
          points: 20,
          trustScore: 80,
          trustTier: "STEWARD",
          collusionFlaggedUntil: daysFromNow(5),
          collusionClusterKey: "ring-1",
          ...planterOverrides,
        }),
      ],
      trees: [makeTree({ id: "tree-1", code: CODE, status: "LISTED" })],
      milestones: [
        makeMilestone({
          id: milestoneId,
          treeId: "tree-1",
          status: "AI_SCREENING",
        }),
      ],
      media: [
        {
          id: "media-1",
          url: "https://cdn.example.com/photo.jpg",
          type: "IMAGE",
          handle: "handle-1",
          treeId: "tree-1",
          treeVerificationId: null,
          milestoneId,
          phash: PHASH_A,
          exifStatus: "VERIFIED",
        },
      ],
    };
  }

  it("routes flagged planter PASS milestones deterministically to OPEN_JURY 50% of the time without overriding AI_REJECTED or AI_PENDING_RETRY", async () => {
    const juryId = findMilestoneIdForRoute(true);
    const localId = findMilestoneIdForRoute(false);
    expect(shouldRouteCollusionFlaggedToJury(juryId)).toBe(true);
    expect(shouldRouteCollusionFlaggedToJury(localId)).toBe(false);

    const passScreener: PartialVisionScreener = {
      async screenMilestone() {
        return {
          verdict: "PASS",
          routeTo: "OPEN_LOCAL",
          confidence: 0.95,
          summary: "Looks healthy",
        };
      },
    };

    const routed = setup(flaggedPlanterSeed(juryId), {
      visionScreener: passScreener,
    });
    expect(
      await routed.harness.workers.screenMilestone(
        juryId,
        createSimulatedTreeStepPort(),
      ),
    ).toEqual({ outcome: "open_jury" });
    expect(routed.harness.stores.milestones.get(juryId)).toMatchObject({
      status: "OPEN_JURY",
      escalatedJuryAt: NOW,
      openedLocalAt: null,
      aiVerdict: "PASS",
    });
    expect(routed.harness.stores.trees.get("tree-1")?.status).toBe("LISTED");

    const notRouted = setup(flaggedPlanterSeed(localId), {
      visionScreener: passScreener,
    });
    expect(
      await notRouted.harness.workers.screenMilestone(
        localId,
        createSimulatedTreeStepPort(),
      ),
    ).toEqual({ outcome: "open_local" });
    expect(notRouted.harness.stores.milestones.get(localId)).toMatchObject({
      status: "OPEN_LOCAL",
      openedLocalAt: NOW,
    });

    const expired = setup(
      flaggedPlanterSeed(juryId, { collusionFlaggedUntil: daysFromNow(-1) }),
      { visionScreener: passScreener },
    );
    expect(
      await expired.harness.workers.screenMilestone(
        juryId,
        createSimulatedTreeStepPort(),
      ),
    ).toEqual({ outcome: "open_local" });
    expect(expired.harness.stores.milestones.get(juryId)?.status).toBe(
      "OPEN_LOCAL",
    );

    const rejected = setup(flaggedPlanterSeed(juryId), {
      visionScreener: {
        async screenMilestone() {
          return {
            verdict: "REJECT",
            routeTo: "AI_REJECTED",
            confidence: 0.95,
            summary: "Stock photo detected",
          };
        },
      },
    });
    expect(
      await rejected.harness.workers.screenMilestone(
        juryId,
        createSimulatedTreeStepPort(),
      ),
    ).toEqual({ outcome: "ai_rejected" });
    expect(rejected.harness.stores.milestones.get(juryId)?.status).toBe(
      "AI_REJECTED",
    );

    const pendingRetry = setup(flaggedPlanterSeed(juryId), {
      visionScreener: {
        async screenMilestone() {
          throw new Error("OpenRouter timeout");
        },
      },
    });
    expect(
      await pendingRetry.harness.workers.screenMilestone(
        juryId,
        createSimulatedTreeStepPort(),
      ),
    ).toEqual({
      outcome: "ai_pending_retry",
      nextAttempt: 1,
      nextRetryAt: new Date(NOW.getTime() + 2 * 60 * 1000),
      retryMediaId: "media-1",
    });
    expect(pendingRetry.harness.stores.milestones.get(juryId)).toMatchObject({
      status: "AI_PENDING_RETRY",
      aiAttempts: 1,
    });
  });
});
