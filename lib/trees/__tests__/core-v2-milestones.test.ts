import { describe, expect, it } from "vitest";

import {
  buildMediaDeleteEventId,
  buildTreeEvidenceAssetFolder,
  buildTreeVerificationAssetFolder,
} from "@/lib/media/rules";
import { createTestMediaHarness } from "@/lib/media/testing";
import { buildTreeEventId } from "@/lib/trees/rules";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";

import {
  NOW,
  PLANTER,
  VERIFIER,
  daysFromNow,
  eventsNamed,
  makeMedia,
  makeMilestone,
  makeMilestoneVerification,
  makeReport,
  makeTree,
  makeUser,
} from "./fixtures";

const HOUR_MS = 60 * 60 * 1000;
const PHASH_PLANTER = "0000000000000000";
const PHASH_DISTINCT = "0000000000007fff";
const PHASH_TOO_CLOSE = "00000000000003ff";

function latOffsetMeters(meters: number): number {
  return (meters / 1000 / 6371) * (180 / Math.PI);
}

type Seed = NonNullable<
  Parameters<typeof createTestTreeHarness>[0]
>["seed"];
type VisionScreener = NonNullable<
  NonNullable<Parameters<typeof createTestTreeHarness>[0]>["visionScreener"]
>;

function continuityScreener(
  checkVerifierContinuity: VisionScreener["checkVerifierContinuity"],
): VisionScreener {
  return {
    async screenMilestone() {
      throw new Error("screenMilestone should not be called in local verification");
    },
    checkVerifierContinuity,
  };
}

function setup(
  seed: Seed = {},
  options: { visionScreener?: VisionScreener } = {},
) {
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
    seed,
    media: mediaHarness.storage,
    visionScreener: options.visionScreener,
  });
  return { harness, mediaHarness };
}

describe("TreeLifecycle v2 createTree", () => {
  it("creates Tree + PLANTING AWAITING_EVIDENCE milestone, debits effective stake, and stores speciesName", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10, trustTier: "SEEDLING" })],
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1.5,
      longitude: 2.5,
      speciesName: "Oak",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const snapshot = harness.stores.snapshot();
    const tree = snapshot.trees.find((item) => item.id === result.treeId);
    expect(tree).toMatchObject({
      planterId: PLANTER.id,
      speciesName: "Oak",
      status: "PLANTED",
    });
    expect(snapshot.users.find((user) => user.id === PLANTER.id)?.points).toBe(5);
    const milestone = snapshot.milestones.find(
      (item) => item.treeId === result.treeId,
    );
    expect(milestone).toMatchObject({
      stage: "PLANTING",
      status: "AWAITING_EVIDENCE",
      legacyGrandfathered: false,
    });
  });

  it("enforces the daily Trust Tier plant cap and RESTRICTED effective stake multiplier", async () => {
    const capped = setup({
      users: [makeUser({ points: 50, trustTier: "SEEDLING" })],
      trees: [
        makeTree({ id: "tree-a", createdAt: NOW }),
        makeTree({ id: "tree-b", createdAt: NOW }),
        makeTree({ id: "tree-c", createdAt: NOW }),
      ],
    });
    const cappedResult = await capped.harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });
    expect(cappedResult).toMatchObject({
      ok: false,
      failure: "daily_plant_limit",
      status: 429,
    });

    const restricted = setup({
      users: [makeUser({ points: 10, trustTier: "RESTRICTED" })],
    });
    const restrictedResult = await restricted.harness.lifecycle.createTree(
      PLANTER,
      { latitude: 1, longitude: 2 },
    );
    expect(restrictedResult.ok).toBe(true);
    expect(
      restricted.harness.stores.users.get(PLANTER.id)?.points,
    ).toBe(0);
  });

  it("authorizes verification upload gating for non-planter, open-local, non-restricted callers", async () => {
    const base = {
      users: [
        makeUser({ points: 10 }),
        makeUser({
          id: VERIFIER.id,
          username: VERIFIER.username,
          trustTier: "SEEDLING" as const,
          points: 10,
        }),
      ],
      trees: [
        makeTree({
          status: "LISTED",
        }),
      ],
      milestones: [
        makeMilestone({
          status: "OPEN_LOCAL",
          openedLocalAt: NOW,
        }),
      ],
    };
    const { harness } = setup(base);
    expect(
      await harness.lifecycle.authorizeVerificationUpload(VERIFIER, "tree-1"),
    ).toEqual({ ok: true, treeId: "tree-1" });
    expect(
      await harness.lifecycle.authorizeVerificationUpload(PLANTER, "tree-1"),
    ).toMatchObject({ ok: false, failure: "self_verification", status: 403 });

    const restricted = setup({
      ...base,
      users: [
        makeUser({ points: 10 }),
        makeUser({
          id: VERIFIER.id,
          username: VERIFIER.username,
          trustTier: "RESTRICTED",
          points: 10,
        }),
      ],
    });
    expect(
      await restricted.harness.lifecycle.authorizeVerificationUpload(
        VERIFIER,
        "tree-1",
      ),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });

    const already = setup({
      ...base,
      milestoneVerifications: [
        makeMilestoneVerification({ verifierId: VERIFIER.id }),
      ],
    });
    expect(
      await already.harness.lifecycle.authorizeVerificationUpload(
        VERIFIER,
        "tree-1",
      ),
    ).toMatchObject({ ok: false, failure: "already_verified", status: 409 });

    const noOpen = setup({
      ...base,
      milestones: [makeMilestone({ status: "OPEN_JURY" })],
    });
    expect(
      await noOpen.harness.lifecycle.authorizeVerificationUpload(
        VERIFIER,
        "tree-1",
      ),
    ).toMatchObject({ ok: false, failure: "verification_closed", status: 409 });
  });
});

describe("TreeLifecycle v2 milestone evidence", () => {
  it("validates capture, attaches media, moves to AI_SCREENING, and emits tree/milestone.screen", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });

    const result = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const snapshot = harness.stores.snapshot();
    expect(snapshot.milestones[0]).toMatchObject({
      status: "AI_SCREENING",
      aiReuploadUsed: false,
    });
    expect(snapshot.trees[0]?.status).toBe("LISTED");
    const media = snapshot.media.find((item) => item.id === result.mediaId);
    expect(media).toMatchObject({
      milestoneId: "milestone-1",
      treeId: "tree-1",
      phash: PHASH_DISTINCT,
      exifStatus: "STRIPPED",
    });
    expect(eventsNamed(harness.events.sent, "tree/milestone.screen")).toEqual([
      {
        id: buildTreeEventId.milestoneScreen("milestone-1", result.mediaId),
        name: "tree/milestone.screen",
        data: { milestoneId: "milestone-1", mediaId: result.mediaId },
      },
    ]);
  });

  it("emits distinct tree/milestone.screen event IDs with distinct mediaIds for an AI_REJECTED free re-upload", async () => {
    const { harness, mediaHarness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });

    const first = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/first.jpg",
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const current = harness.stores.milestones.get("milestone-1");
    expect(current).toBeDefined();
    harness.stores.milestones.set("milestone-1", {
      ...current!,
      status: "AI_REJECTED",
      aiReuploadUsed: false,
      updatedAt: NOW,
    });
    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-2",
      phash: "00000000ffffffff",
      imageMetadata: {},
    });

    const second = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/second.jpg",
      type: "IMAGE",
      handle: "handle-2",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.mediaId).not.toBe(first.mediaId);

    const events = eventsNamed(harness.events.sent, "tree/milestone.screen");
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      id: buildTreeEventId.milestoneScreen("milestone-1", first.mediaId),
      data: { milestoneId: "milestone-1", mediaId: first.mediaId },
    });
    expect(events[1]).toMatchObject({
      id: buildTreeEventId.milestoneScreen("milestone-1", second.mediaId),
      data: { milestoneId: "milestone-1", mediaId: second.mediaId },
    });
    expect(events[0]?.id).not.toBe(events[1]?.id);
  });

  it("rejects duplicate pHash evidence and stale EXIF photos", async () => {
    const duplicate = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
      media: [
        {
          id: "media-existing",
          url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/old.jpg",
          type: "IMAGE",
          handle: "old-handle",
          treeId: "tree-1",
          treeVerificationId: null,
          phash: PHASH_PLANTER,
        },
      ],
    });
    duplicate.mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: "000000000000003f",
      imageMetadata: {},
    });
    const dupResult = await duplicate.harness.lifecycle.submitMilestoneEvidence(
      PLANTER,
      {
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      },
    );
    expect(dupResult).toMatchObject({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
    });

    const stale = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    stale.mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: PHASH_DISTINCT,
      imageMetadata: {
        DateTimeOriginal: new Date(NOW.getTime() - 25 * HOUR_MS)
          .toISOString()
          .slice(0, 19)
          .replace("T", " "),
        OffsetTimeOriginal: "+00:00",
      },
    });
    const staleResult = await stale.harness.lifecycle.submitMilestoneEvidence(
      PLANTER,
      {
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      },
    );
    expect(staleResult).toMatchObject({
      ok: false,
      failure: "stale_photo",
      status: 400,
    });
  });

  it("allows one free re-upload within 48h after AI_REJECTED and rejects repeated or expired re-upload", async () => {
    const reupload = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [
        makeMilestone({
          status: "AI_REJECTED",
          aiReuploadUsed: false,
          updatedAt: new Date(NOW.getTime() - HOUR_MS),
        }),
      ],
    });
    const ok = await reupload.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/retry.jpg",
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
    });
    expect(ok.ok).toBe(true);
    expect(reupload.harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_SCREENING",
      aiReuploadUsed: true,
    });

    for (const overrides of [
      { aiReuploadUsed: true, updatedAt: new Date(NOW.getTime() - HOUR_MS) },
      { aiReuploadUsed: false, updatedAt: new Date(NOW.getTime() - 49 * HOUR_MS) },
    ]) {
      const blocked = setup({
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ status: "PLANTED" })],
        milestones: [makeMilestone({ status: "AI_REJECTED", ...overrides })],
      });
      const result = await blocked.harness.lifecycle.submitMilestoneEvidence(
        PLANTER,
        {
          milestoneId: "milestone-1",
          url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/retry.jpg",
          type: "IMAGE",
          handle: "handle-1",
          capturedLat: 1.5,
          capturedLng: 2.5,
          capturedAt: NOW.toISOString(),
        },
      );
      expect(result).toMatchObject({
        ok: false,
        failure: "milestone_not_editable",
        status: 409,
      });
    }
  });

  it("enforces the adaptive GPS gate on survival milestones and costs 1 policing point to contest AI rejection", async () => {
    const survival = setup({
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
        }),
      ],
    });
    const far = await survival.harness.lifecycle.submitMilestoneEvidence(
      PLANTER,
      {
        milestoneId: "milestone-90",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: latOffsetMeters(160),
        capturedLng: 0,
        capturedAt: NOW.toISOString(),
      },
    );
    expect(far).toMatchObject({
      ok: false,
      failure: "outside_physical_radius",
      status: 403,
    });

    const contest = setup({
      users: [
        makeUser({ points: 10 }),
        makeUser({
          id: PLANTER.id,
          username: PLANTER.username,
          points: 10,
          policingPoints: 1,
        }),
      ],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [
        makeMilestone({
          status: "AI_REJECTED",
          updatedAt: new Date(NOW.getTime() - HOUR_MS),
        }),
      ],
      media: [
        makeMedia({
          id: "media-rejected",
          treeId: "tree-1",
          milestoneId: "milestone-1",
          type: "IMAGE",
        }),
      ],
    });
    contest.harness.stores.users.set(PLANTER.id, {
      ...makeUser({ points: 10, policingPoints: 1 }),
    });
    const contested = await contest.harness.lifecycle.contestAiRejection(
      PLANTER,
      { milestoneId: "milestone-1", reason: "Sapling is clearly visible" },
    );
    expect(contested).toEqual({ ok: true, milestoneId: "milestone-1" });
    expect(
      contest.harness.stores.users.get(PLANTER.id)?.policingPoints,
    ).toBe(0);
    expect(contest.harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_JURY",
      escalatedJuryAt: NOW,
    });
  });
});

describe("TreeLifecycle v2 local verification", () => {
  function localSeed(overrides: Record<string, unknown> = {}) {
    return {
      users: [
        makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" as const }),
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
      media: [
        {
          id: "media-planter",
          url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/planter.jpg",
          type: "IMAGE" as const,
          handle: "planter-handle",
          treeId: "tree-1",
          treeVerificationId: null,
          milestoneId: "milestone-1",
          phash: PHASH_PLANTER,
        },
      ],
      ...overrides,
    };
  }

  async function submit(
    harness: ReturnType<typeof createTestTreeHarness>,
    overrides: Record<string, unknown> = {},
  ) {
    return harness.lifecycle.submitLocalVerification(VERIFIER, {
      milestoneId: "milestone-1",
      latitude: 0,
      longitude: 0,
      isAuthentic: true,
      mediaUrl:
        "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
      mediaHandle: "handle-1",
      capturedLat: 0,
      capturedLng: 0,
      capturedAt: NOW.toISOString(),
      ...overrides,
    });
  }

  it("rejects 160m GPS, pHash within Hamming <= 10 of the planter photo, direct referrers, and the 4th verification of a planter in 30 days", async () => {
    const far = setup(localSeed());
    expect(await submit(far.harness, { latitude: latOffsetMeters(160) })).toMatchObject({
      ok: false,
      failure: "outside_physical_radius",
      status: 403,
    });

    const samePhoto = setup(localSeed());
    samePhoto.mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: PHASH_TOO_CLOSE,
      imageMetadata: {},
    });
    expect(await submit(samePhoto.harness)).toMatchObject({
      ok: false,
      failure: "verifier_photo_not_distinct",
      status: 409,
    });

    const referred = setup(
      localSeed({
        users: [
          makeUser({ points: 10, referrer: "verifier" }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "SEEDLING",
          }),
        ],
      }),
    );
    expect(await submit(referred.harness)).toMatchObject({
      ok: false,
      failure: "referral_collusion_blocked",
      status: 403,
    });

    const prior = setup(
      localSeed({
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
          }),
          makeMilestone({
            id: "m-old-1",
            treeId: "tree-old-1",
            status: "VERIFIED_AUTHENTIC",
          }),
          makeMilestone({
            id: "m-old-2",
            treeId: "tree-old-2",
            status: "VERIFIED_AUTHENTIC",
          }),
          makeMilestone({
            id: "m-old-3",
            treeId: "tree-old-3",
            status: "VERIFIED_AUTHENTIC",
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            latitude: 0,
            longitude: 0,
            status: "LISTED",
          }),
          makeTree({ id: "tree-old-1", status: "ESTABLISHED", isAuthentic: true }),
          makeTree({ id: "tree-old-2", status: "ESTABLISHED", isAuthentic: true }),
          makeTree({ id: "tree-old-3", status: "ESTABLISHED", isAuthentic: true }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-old-1",
            milestoneId: "m-old-1",
            verifierId: VERIFIER.id,
            createdAt: daysFromNow(-1),
          }),
          makeMilestoneVerification({
            id: "mver-old-2",
            milestoneId: "m-old-2",
            verifierId: VERIFIER.id,
            createdAt: daysFromNow(-2),
          }),
          makeMilestoneVerification({
            id: "mver-old-3",
            milestoneId: "m-old-3",
            verifierId: VERIFIER.id,
            createdAt: daysFromNow(-3),
          }),
        ],
      }),
    );
    expect(await submit(prior.harness)).toMatchObject({
      ok: false,
      failure: "collusion_pair_limit",
      status: 409,
    });
  });

  it("rejects RESTRICTED-tier callers at the submitLocalVerification mutation boundary", async () => {
    const restricted = setup(
      localSeed({
        users: [
          makeUser({ points: 10 }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "RESTRICTED" as const,
          }),
        ],
      }),
    );
    expect(await submit(restricted.harness)).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
      message: "Restricted accounts cannot verify trees",
    });
  });

  it("settles atomically on the second matching local vote with bridge points and trust updates", async () => {
    const { harness } = setup(
      localSeed({
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prior",
            verifierId: "verifier-prior",
            treeIsAuthentic: true,
          }),
        ],
      }),
      {
        visionScreener: continuityScreener(async () => ({
          ok: true,
          matched: true,
        })),
      },
    );
    harness.stores.users.set("verifier-prior", {
      id: "verifier-prior",
      username: "prior",
      points: 10,
      policingPoints: 0,
      trustScore: 40,
      trustTier: "SEEDLING",
    });

    const result = await submit(harness, {
      latitude: 0.0001,
      longitude: 0.0001,
      capturedLat: 0.0001,
      capturedLng: 0.0001,
    });
    expect(result).toMatchObject({
      ok: true,
      settled: true,
      milestoneStatus: "VERIFIED_AUTHENTIC",
    });
    const snapshot = harness.stores.snapshot();
    expect(snapshot.milestones[0]).toMatchObject({
      status: "VERIFIED_AUTHENTIC",
      verifiedAt: NOW,
    });
    expect(snapshot.trees[0]).toMatchObject({
      status: "ESTABLISHED",
      isAuthentic: true,
      dateVerified: NOW,
    });
    expect(snapshot.users.find((user) => user.id === PLANTER.id)).toMatchObject({
      points: 10 + 5 + 5,
      trustScore: 44,
    });
    expect(snapshot.users.find((user) => user.id === VERIFIER.id)).toMatchObject({
      points: 20 - 3 + 3 + 1,
      trustScore: 42,
      accurateVerifications: 1,
      totalVerifications: 1,
    });
    expect(
      snapshot.milestoneVerifications.find(
        (verification) => verification.verifierId === VERIFIER.id,
      ),
    ).toMatchObject({
      channel: "LOCAL_PHYSICAL",
      stakeDebited: 3,
      rewardSettled: true,
    });
    const notifyEvents = eventsNamed(
      harness.events.sent,
      "notifications/user.notify",
    );
    expect(notifyEvents).toHaveLength(1);
    expect(notifyEvents[0]).toMatchObject({
      name: "notifications/user.notify",
      data: {
        notifications: expect.arrayContaining([
          expect.objectContaining({
            userId: PLANTER.id,
            type: "VERIFICATION_VERDICT",
            dedupeKey: "milestone-verdict:milestone-1:VERIFIED_AUTHENTIC",
            subroute: "/app/tree/tree-1",
          }),
        ]),
      },
    });
  });

  it("validates verification media canonical URL and folder and persists secureUrl", async () => {
    const wrongFolder = setup(localSeed());
    wrongFolder.mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: PHASH_DISTINCT,
      imageMetadata: {},
      secureUrl:
        "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
      assetFolder: "mitimara/tree-verifications/other-tree",
    });
    expect(await submit(wrongFolder.harness)).toMatchObject({
      ok: false,
      failure: "invalid_media_folder",
      status: 400,
    });

    const canonical = setup(localSeed());
    const canonicalUrl =
      "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/canonical.jpg";
    canonical.mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: PHASH_DISTINCT,
      imageMetadata: {},
      secureUrl: canonicalUrl,
      assetFolder: buildTreeVerificationAssetFolder("tree-1"),
    });
    const result = await submit(canonical.harness, {
      mediaUrl: canonicalUrl,
    });
    expect(result.ok).toBe(true);
    expect(
      [...canonical.harness.stores.media.values()].some(
        (media) =>
          media.url === canonicalUrl &&
          media.milestoneVerificationId !== null &&
          media.milestoneVerificationId !== undefined,
      ),
    ).toBe(true);
  });

  it("re-checks RESTRICTED tier, collusion, and duplicate pHash inside the submitLocalVerification transaction", async () => {
    const directInput = (overrides: Record<string, unknown> = {}) => ({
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
      phash: PHASH_DISTINCT,
      exifStatus: "STRIPPED" as const,
      exifTakenAt: null,
      exifLat: null,
      exifLng: null,
      distanceMeters: 0,
      ...overrides,
    });

    const restricted = setup(
      localSeed({
        users: [
          makeUser({ points: 10 }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 20,
            trustTier: "RESTRICTED",
          }),
        ],
      }),
    );
    expect(
      await restricted.harness.stores.ports.lifecycle.submitLocalVerification(
        directInput(),
        NOW,
      ),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });
    expect(restricted.harness.stores.users.get(VERIFIER.id)?.points).toBe(20);

    const colluding = setup(
      localSeed({
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
          }),
          makeMilestone({ id: "m-old-1", treeId: "tree-old-1", status: "VERIFIED_AUTHENTIC" }),
          makeMilestone({ id: "m-old-2", treeId: "tree-old-2", status: "VERIFIED_AUTHENTIC" }),
          makeMilestone({ id: "m-old-3", treeId: "tree-old-3", status: "VERIFIED_AUTHENTIC" }),
        ],
        trees: [
          makeTree({ id: "tree-1", latitude: 0, longitude: 0, status: "LISTED" }),
          makeTree({ id: "tree-old-1", status: "ESTABLISHED", isAuthentic: true }),
          makeTree({ id: "tree-old-2", status: "ESTABLISHED", isAuthentic: true }),
          makeTree({ id: "tree-old-3", status: "ESTABLISHED", isAuthentic: true }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({ id: "mver-old-1", milestoneId: "m-old-1", verifierId: VERIFIER.id, createdAt: daysFromNow(-1) }),
          makeMilestoneVerification({ id: "mver-old-2", milestoneId: "m-old-2", verifierId: VERIFIER.id, createdAt: daysFromNow(-2) }),
          makeMilestoneVerification({ id: "mver-old-3", milestoneId: "m-old-3", verifierId: VERIFIER.id, createdAt: daysFromNow(-3) }),
        ],
      }),
    );
    expect(
      await colluding.harness.stores.ports.lifecycle.submitLocalVerification(
        directInput(),
        NOW,
      ),
    ).toMatchObject({
      ok: false,
      failure: "collusion_pair_limit",
      status: 409,
    });
    expect(colluding.harness.stores.users.get(VERIFIER.id)?.points).toBe(20);

    const duplicate = setup(localSeed());
    expect(
      await duplicate.harness.stores.ports.lifecycle.submitLocalVerification(
        directInput({ phash: "000000000000003f" }),
        NOW,
      ),
    ).toMatchObject({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
    });
    expect(duplicate.harness.stores.users.get(VERIFIER.id)?.points).toBe(20);
  });

  it("escalates to OPEN_JURY instead of settling when verifier pHash is null (PHASH_MISSING)", async () => {
    const { harness, mediaHarness } = setup(
      localSeed({
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prior",
            verifierId: "verifier-prior",
            treeIsAuthentic: true,
          }),
        ],
      }),
      {
        visionScreener: continuityScreener(async () => ({
          ok: true,
          matched: true,
        })),
      },
    );
    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: null,
      imageMetadata: { Format: "JPEG" },
    });

    const result = await submit(harness);

    expect(result).toMatchObject({
      ok: true,
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_JURY",
      escalatedJuryAt: NOW,
    });
    const verification = [...harness.stores.milestoneVerifications.values()].find(
      (item) => item.verifierId === VERIFIER.id,
    );
    expect(verification).toMatchObject({
      captureWarnings: expect.arrayContaining(["PHASH_MISSING"]),
    });
    const verifierMedia = [...harness.stores.media.values()].find(
      (item) => item.milestoneVerificationId === verification?.id,
    );
    expect(verifierMedia?.captureWarnings).toEqual(
      expect.arrayContaining(["PHASH_MISSING"]),
    );
  });

  it("escalates to OPEN_JURY on continuity mismatch or null instead of settling local quorum", async () => {
    const cases = [
      {
        label: "mismatch",
        continuity: async () => ({ ok: true as const, matched: false }),
        expectedMatched: false,
        expectedWarning: "AI_CONTINUITY_MISMATCH",
      },
      {
        label: "unverified",
        continuity: async () => ({ ok: false as const, matched: null }),
        expectedMatched: null,
        expectedWarning: "AI_CONTINUITY_UNVERIFIED",
      },
    ];

    for (const testCase of cases) {
      const { harness } = setup(
        localSeed({
          milestoneVerifications: [
            makeMilestoneVerification({
              id: "mver-prior",
              verifierId: "verifier-prior",
              treeIsAuthentic: true,
            }),
          ],
        }),
        { visionScreener: continuityScreener(testCase.continuity) },
      );

      const result = await submit(harness);
      expect(result, testCase.label).toMatchObject({
        ok: true,
        settled: false,
        milestoneStatus: "OPEN_JURY",
      });
      expect(harness.stores.milestones.get("milestone-1"), testCase.label).toMatchObject({
        status: "OPEN_JURY",
        escalatedJuryAt: NOW,
        aiUnverifiedFlag: true,
      });
      const verification = [...harness.stores.milestoneVerifications.values()].find(
        (item) => item.verifierId === VERIFIER.id,
      );
      expect(verification, testCase.label).toMatchObject({
        aiContinuityMatched: testCase.expectedMatched,
        aiContinuityCheckedAt: NOW,
        captureWarnings: expect.arrayContaining([testCase.expectedWarning]),
      });
      expect(harness.stores.milestones.get("milestone-1")?.status, testCase.label).not.toBe(
        "VERIFIED_AUTHENTIC",
      );
    }
  });

  it("fails closed to OPEN_JURY when no vision screener is available for continuity", async () => {
    const { harness } = setup(
      localSeed({
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-prior",
            verifierId: "verifier-prior",
            treeIsAuthentic: true,
          }),
        ],
      }),
    );

    const result = await submit(harness);

    expect(result).toMatchObject({
      ok: true,
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    const verification = [...harness.stores.milestoneVerifications.values()].find(
      (item) => item.verifierId === VERIFIER.id,
    );
    expect(verification).toMatchObject({
      aiContinuityMatched: null,
      captureWarnings: expect.arrayContaining(["AI_CONTINUITY_UNVERIFIED"]),
    });
  });

  it("normalizes omitted aiContinuityMatched to null and fails closed at the store boundary", async () => {
    const { harness } = setup(localSeed());
    const result = await harness.stores.ports.lifecycle.submitLocalVerification(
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
        phash: PHASH_DISTINCT,
        exifStatus: "STRIPPED",
        exifTakenAt: null,
        exifLat: null,
        exifLng: null,
        distanceMeters: 0,
      },
      NOW,
    );
    expect(result).toMatchObject({
      ok: true,
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    const verification = [...harness.stores.milestoneVerifications.values()].find(
      (item) => item.verifierId === VERIFIER.id,
    );
    expect(verification).toMatchObject({
      aiContinuityMatched: null,
      captureWarnings: expect.arrayContaining(["AI_CONTINUITY_UNVERIFIED"]),
    });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_JURY",
      aiUnverifiedFlag: true,
    });
  });
});

describe("TreePolicing v2 report eligibility", () => {
  it("allows repeat report after a DECLINED report and blocks ESTABLISHED trees with 0 verified milestones", async () => {
    const { harness } = setup({
      users: [
        makeUser({ points: 10 }),
        makeUser({
          id: "outsider-1",
          username: "outsider",
          points: 10,
          policingPoints: 2,
        }),
      ],
      trees: [
        makeTree({
          id: "tree-1",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          status: "VERIFIED_AUTHENTIC",
        }),
      ],
      reports: [
        makeReport({
          id: "report-old",
          treeId: "tree-1",
          status: "DECLINED",
          resolver: "admin",
        }),
      ],
    });
    const outsider = { id: "outsider-1", username: "outsider" };

    const repeat = await harness.policing.createTreeReport(outsider, {
      treeId: "tree-1",
      report: "Second report on this tree",
    });
    expect(repeat.ok).toBe(true);

    const zeroMilestone = setup({
      users: [
        makeUser({ points: 10 }),
        makeUser({
          id: "outsider-1",
          username: "outsider",
          points: 10,
          policingPoints: 2,
        }),
      ],
      trees: [
        makeTree({
          id: "tree-1",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
      ],
    });
    expect(
      await zeroMilestone.harness.policing.createTreeReport(outsider, {
        treeId: "tree-1",
        report: "No verified milestone",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });
  });
});

describe("TreeLifecycle v2 evidence signing gate", () => {
  const dayZeroMedia = [
    {
      id: "media-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/day0-a.jpg",
      type: "IMAGE" as const,
      handle: "day0-a",
      treeId: "tree-1",
      treeVerificationId: null,
    },
    {
      id: "media-2",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/day0-b.jpg",
      type: "IMAGE" as const,
      handle: "day0-b",
      treeId: "tree-1",
      treeVerificationId: null,
    },
  ];

  it("authorizes an ESTABLISHED tree with an open SURVIVAL_90D window and Day-0 media", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [
        makeTree({
          status: "ESTABLISHED",
          isAuthentic: true,
          dateVerified: daysFromNow(-80),
        }),
      ],
      media: dayZeroMedia,
      milestones: [
        makeMilestone({
          id: "milestone-90",
          stage: "SURVIVAL_90D",
          status: "AWAITING_EVIDENCE",
          windowOpensAt: daysFromNow(-2),
          windowClosesAt: daysFromNow(10),
        }),
      ],
    });
    expect(
      await harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-1"),
    ).toEqual({ ok: true, treeId: "tree-1" });
  });

  it("authorizes an AI_REJECTED milestone with a free re-upload even at the legacy media cap", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "ESTABLISHED", isAuthentic: true })],
      media: dayZeroMedia,
      milestones: [
        makeMilestone({
          status: "AI_REJECTED",
          aiReuploadUsed: false,
          updatedAt: new Date(NOW.getTime() - HOUR_MS),
        }),
      ],
    });
    expect(
      await harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-1"),
    ).toEqual({ ok: true, treeId: "tree-1" });
  });

  it("rejects AI_REJECTED after the free re-upload was used and SURVIVAL_90D outside its window", async () => {
    const used = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "ESTABLISHED", isAuthentic: true })],
      media: dayZeroMedia,
      milestones: [
        makeMilestone({
          status: "AI_REJECTED",
          aiReuploadUsed: true,
          updatedAt: new Date(NOW.getTime() - HOUR_MS),
        }),
      ],
    });
    expect(
      await used.harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-1"),
    ).toMatchObject({ ok: false, status: 409 });

    const closed = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "ESTABLISHED", isAuthentic: true })],
      media: dayZeroMedia,
      milestones: [
        makeMilestone({
          id: "milestone-90",
          stage: "SURVIVAL_90D",
          status: "AWAITING_EVIDENCE",
          windowOpensAt: daysFromNow(-20),
          windowClosesAt: daysFromNow(-1),
        }),
      ],
    });
    expect(
      await closed.harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-1"),
    ).toMatchObject({ ok: false, status: 409 });
  });
});

describe("TreeLifecycle v2 legacy bypass closure", () => {
  it("rejects legacy IMAGE addTreeEvidence and submitVerification on Tree with a milestone while allowing VIDEO", async () => {
    const { harness } = setup({
      users: [
        makeUser({ points: 10 }),
        makeUser({
          id: VERIFIER.id,
          username: VERIFIER.username,
          points: 10,
        }),
      ],
      trees: [makeTree({ status: "LISTED" })],
      milestones: [makeMilestone()],
    });

    expect(
      await harness.lifecycle.addTreeEvidence(PLANTER, {
        treeId: "tree-1",
        url: "https://res.cloudinary.com/demo/image/upload/legacy-handle.jpg",
        type: "IMAGE",
        handle: "legacy-handle",
      }),
    ).toMatchObject({
      ok: false,
      failure: "verification_v2_required",
      status: 409,
    });

    expect(
      await harness.lifecycle.addTreeEvidence(PLANTER, {
        treeId: "tree-1",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        type: "VIDEO",
      }),
    ).toEqual({ ok: true, treeId: "tree-1", evidenceId: expect.any(String) });

    expect(
      await harness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: "174abc",
        isAuthentic: true,
      }),
    ).toMatchObject({
      ok: false,
      failure: "verification_v2_required",
      status: 409,
    });
  });

  it("skips legacy completeVerification for any Tree that has a milestone", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [
        makeTree({
          status: "VERIFIED",
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          status: "VERIFIED_AUTHENTIC",
        }),
      ],
    });
    const result = await harness.workers.completeVerification(
      "tree-1",
      createSimulatedTreeStepPort(),
    );
    expect(result).toEqual({ outcome: "ignored" });
    expect(harness.stores.trees.get("tree-1")?.status).toBe("VERIFIED");
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(10);
    expect(harness.events.sent).toEqual([]);
  });
});

describe("TreeLifecycle v2 milestone evidence hardening", () => {
  const canonicalUrl =
    "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/canonical.jpg";

  it("rejects VIDEO milestone evidence with 400", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    expect(
      await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-1",
        url: canonicalUrl,
        type: "VIDEO",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      }),
    ).toMatchObject({ ok: false, status: 400 });
  });

  it("rejects http URLs, mismatched secure_url, and wrong Cloudinary folders", async () => {
    const httpCase = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    expect(
      await httpCase.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-1",
        url: "http://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      }),
    ).toMatchObject({
      ok: false,
      failure: "invalid_media_url",
      status: 400,
    });

    const mismatchCase = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    mismatchCase.mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: PHASH_DISTINCT,
      imageMetadata: {},
      secureUrl: canonicalUrl,
      assetFolder: buildTreeEvidenceAssetFolder("tree-1"),
    });
    expect(
      await mismatchCase.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/other.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      }),
    ).toMatchObject({
      ok: false,
      failure: "media_url_mismatch",
      status: 400,
    });

    const folderCase = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    folderCase.mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: PHASH_DISTINCT,
      imageMetadata: {},
      secureUrl: canonicalUrl,
      assetFolder: "mitimara/tree-evidence/other-tree",
    });
    expect(
      await folderCase.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-1",
        url: canonicalUrl,
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      }),
    ).toMatchObject({
      ok: false,
      failure: "invalid_media_folder",
      status: 400,
    });
  });

  it("persists the Cloudinary secure_url as the canonical media URL", async () => {
    const { harness, mediaHarness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: PHASH_DISTINCT,
      imageMetadata: {},
      secureUrl: canonicalUrl,
      assetFolder: buildTreeEvidenceAssetFolder("tree-1"),
    });
    const result = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: canonicalUrl,
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(harness.stores.media.get(result.mediaId)?.url).toBe(canonicalUrl);
  });

  it("deletes the prior rejected photo on AI_REJECTED free re-upload and emits media/file.delete cleanup", async () => {
    const { harness, mediaHarness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    const first = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/handle-1.jpg",
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const milestone = harness.stores.milestones.get("milestone-1");
    harness.stores.milestones.set("milestone-1", {
      ...milestone!,
      status: "AI_REJECTED",
      aiReuploadUsed: false,
      updatedAt: NOW,
    });
    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-2",
      phash: "00000000ffffffff",
      imageMetadata: {},
    });
    const second = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/handle-2.jpg",
      type: "IMAGE",
      handle: "handle-2",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second).not.toHaveProperty("replacedMedia");

    expect(harness.stores.media.get(first.mediaId)).toBeUndefined();
    expect(harness.stores.media.get(second.mediaId)).toMatchObject({
      milestoneId: "milestone-1",
      treeId: "tree-1",
    });
    expect(eventsNamed(harness.events.sent, "media/file.delete")).toEqual([
      {
        id: buildMediaDeleteEventId(
          "cloudinary",
          "handle-1",
          `replaced-ai-rejected:${first.mediaId}`,
        ),
        name: "media/file.delete",
        data: {
          provider: "cloudinary",
          handle: "handle-1",
          resourceType: "image",
        },
      },
    ]);
  });

  it("checks pHash duplicates before deleting prior AI_REJECTED media", async () => {
    const { harness, mediaHarness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [
        makeMilestone({
          status: "AI_REJECTED",
          aiReuploadUsed: false,
          updatedAt: new Date(NOW.getTime() - HOUR_MS),
        }),
      ],
      media: [
        makeMedia({
          id: "media-old-rejected",
          url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/handle-1.jpg",
          handle: "handle-1",
          treeId: "tree-1",
          milestoneId: "milestone-1",
          phash: "0000000000000000",
        }),
      ],
    });
    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-2",
      phash: "000000000000003f",
      imageMetadata: {},
    });

    const result = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/handle-2.jpg",
      type: "IMAGE",
      handle: "handle-2",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
    });
    expect(harness.stores.media.get("media-old-rejected")).toMatchObject({
      milestoneId: "milestone-1",
    });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_REJECTED",
      aiReuploadUsed: false,
    });
    expect(eventsNamed(harness.events.sent, "media/file.delete")).toEqual([]);
  });

  it("keeps v2 supplemental VIDEO uploads from flipping PLANTED to LISTED and locks them to PLANTING AWAITING_EVIDENCE with zero verifications", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    const added = await harness.lifecycle.addTreeEvidence(PLANTER, {
      treeId: "tree-1",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      type: "VIDEO",
    });
    expect(added).toEqual({
      ok: true,
      treeId: "tree-1",
      evidenceId: expect.any(String),
    });
    if (!added.ok) return;
    expect(harness.stores.trees.get("tree-1")?.status).toBe("PLANTED");
    expect(harness.stores.media.get(added.evidenceId)).toMatchObject({
      type: "VIDEO",
      treeId: "tree-1",
    });

    for (const status of [
      "AI_SCREENING",
      "OPEN_LOCAL",
      "OPEN_JURY",
      "AI_REJECTED",
    ] as const) {
      const locked = setup({
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ status: "LISTED" })],
        milestones: [makeMilestone({ status })],
      });
      expect(
        await locked.harness.lifecycle.addTreeEvidence(PLANTER, {
          treeId: "tree-1",
          url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          type: "VIDEO",
        }),
      ).toMatchObject({
        ok: false,
        failure: "tree_not_editable",
        status: 409,
      });
      expect(locked.harness.stores.snapshot().media).toHaveLength(0);
    }

    const voted = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "LISTED" })],
      milestones: [makeMilestone()],
      milestoneVerifications: [
        makeMilestoneVerification({ milestoneId: "milestone-1" }),
      ],
    });
    expect(
      await voted.harness.lifecycle.addTreeEvidence(PLANTER, {
        treeId: "tree-1",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        type: "VIDEO",
      }),
    ).toMatchObject({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
    });
    expect(voted.harness.stores.snapshot().media).toHaveLength(0);
  });

  it("enforces survival evidence window opensAt and closesAt server-side", async () => {
    const seedFor = (milestoneOverrides: Parameters<typeof makeMilestone>[0]) =>
      setup({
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
            ...milestoneOverrides,
          }),
        ],
      });

    const notOpen = seedFor({
      windowOpensAt: daysFromNow(1),
      windowClosesAt: daysFromNow(10),
    });
    expect(
      await notOpen.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-90",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      }),
    ).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });

    const closed = seedFor({
      windowOpensAt: daysFromNow(-10),
      windowClosesAt: daysFromNow(-1),
    });
    expect(
      await closed.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-90",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      }),
    ).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });

    const open = seedFor({
      windowOpensAt: daysFromNow(-2),
      windowClosesAt: daysFromNow(10),
    });
    expect(
      await open.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-90",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      }),
    ).toMatchObject({ ok: true });

    const rejectedClosed = seedFor({
      status: "AI_REJECTED",
      aiReuploadUsed: false,
      updatedAt: new Date(NOW.getTime() - HOUR_MS),
      windowClosesAt: daysFromNow(-1),
    });
    expect(
      await rejectedClosed.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-90",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
      }),
    ).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });
  });

  it("enforces AI rejection contest grace window and photo presence server-side", async () => {
    const seed = (input: {
      updatedAt: Date;
      windowClosesAt?: Date | null;
      withPhoto: boolean;
    }) =>
      setup({
        users: [makeUser({ points: 10, policingPoints: 2 })],
        trees: [makeTree({ status: "LISTED" })],
        milestones: [
          makeMilestone({
            status: "AI_REJECTED",
            aiReuploadUsed: false,
            updatedAt: input.updatedAt,
            windowClosesAt: input.windowClosesAt ?? null,
          }),
        ],
        ...(input.withPhoto
          ? {
              media: [
                makeMedia({
                  id: "media-rejected",
                  treeId: "tree-1",
                  milestoneId: "milestone-1",
                  type: "IMAGE",
                }),
              ],
            }
          : {}),
      });

    const expiredGrace = seed({
      updatedAt: new Date(NOW.getTime() - 49 * HOUR_MS),
      withPhoto: true,
    });
    const expiredGraceResult =
      await expiredGrace.harness.lifecycle.contestAiRejection(PLANTER, {
        milestoneId: "milestone-1",
        reason: "Still visible",
      });
    expect(expiredGraceResult).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });
    expect(
      expiredGrace.harness.stores.users.get(PLANTER.id)?.policingPoints,
    ).toBe(2);

    const closedWindow = seed({
      updatedAt: new Date(NOW.getTime() - HOUR_MS),
      windowClosesAt: daysFromNow(-1),
      withPhoto: true,
    });
    expect(
      await closedWindow.harness.lifecycle.contestAiRejection(PLANTER, {
        milestoneId: "milestone-1",
        reason: "Still visible",
      }),
    ).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });

    const noPhoto = seed({
      updatedAt: new Date(NOW.getTime() - HOUR_MS),
      withPhoto: false,
    });
    const noPhotoResult = await noPhoto.harness.lifecycle.contestAiRejection(
      PLANTER,
      { milestoneId: "milestone-1", reason: "Still visible" },
    );
    expect(noPhotoResult).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
      message: "Photo evidence is required to contest an AI rejection",
    });
    expect(noPhoto.harness.stores.users.get(PLANTER.id)?.policingPoints).toBe(2);

    const eligible = seed({
      updatedAt: new Date(NOW.getTime() - HOUR_MS),
      windowClosesAt: daysFromNow(1),
      withPhoto: true,
    });
    expect(
      await eligible.harness.lifecycle.contestAiRejection(PLANTER, {
        milestoneId: "milestone-1",
        reason: "Still visible",
      }),
    ).toEqual({ ok: true, milestoneId: "milestone-1" });
    expect(
      eligible.harness.stores.users.get(PLANTER.id)?.policingPoints,
    ).toBe(1);
  });

  it("locks editTreeInfo on v2 trees after jury escalation or PLANTING verification", async () => {
    const jury = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "LISTED" })],
      milestones: [makeMilestone({ status: "OPEN_JURY" })],
    });
    expect(
      await jury.harness.lifecycle.editTreeInfo(PLANTER, {
        treeId: "tree-1",
        additionalInfo: "updated",
      }),
    ).toMatchObject({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
    });
    expect(jury.harness.stores.trees.get("tree-1")?.additionalInfo).toBeNull();

    const voted = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "LISTED" })],
      milestones: [makeMilestone()],
      milestoneVerifications: [
        makeMilestoneVerification({ milestoneId: "milestone-1" }),
      ],
    });
    expect(
      await voted.harness.lifecycle.editTreeInfo(PLANTER, {
        treeId: "tree-1",
        additionalInfo: "updated",
      }),
    ).toMatchObject({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
    });

    const awaiting = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "LISTED" })],
      milestones: [makeMilestone()],
    });
    expect(
      await awaiting.harness.lifecycle.editTreeInfo(PLANTER, {
        treeId: "tree-1",
        additionalInfo: "updated",
      }),
    ).toEqual({ ok: true, treeId: "tree-1" });
  });
});

describe("TreePolicing v2 report eligibility hardening", () => {
  it("allows the planter to contest a VERIFIED_FAKE matured tree", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10, policingPoints: 5 })],
      trees: [
        makeTree({
          id: "tree-1",
          status: "MATURED",
          isAuthentic: false,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          status: "VERIFIED_FAKE",
          verifiedAt: NOW,
        }),
      ],
    });
    expect(
      await harness.policing.createTreeReport(PLANTER, {
        treeId: "tree-1",
        report: "My tree is authentic",
      }),
    ).toEqual({ ok: true, reportId: expect.any(String) });
  });

  it("blocks v2 milestone verifiers from reporting and rejects foreign milestone ids", async () => {
    const verifier = { id: "v2-verifier", username: "v2-verifier" };
    const blocked = setup({
      users: [
        makeUser({ points: 10 }),
        makeUser({
          id: verifier.id,
          username: verifier.username,
          points: 10,
          policingPoints: 2,
        }),
      ],
      trees: [
        makeTree({
          id: "tree-1",
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          status: "VERIFIED_AUTHENTIC",
        }),
      ],
      milestoneVerifications: [
        makeMilestoneVerification({
          id: "mver-1",
          milestoneId: "milestone-1",
          verifierId: verifier.id,
        }),
      ],
    });
    expect(
      await blocked.harness.policing.createTreeReport(verifier, {
        treeId: "tree-1",
        report: "Verifier cannot report",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });

    const outsider = { id: "outsider-1", username: "outsider" };
    const foreign = setup({
      users: [
        makeUser({ points: 10 }),
        makeUser({
          id: outsider.id,
          username: outsider.username,
          points: 10,
          policingPoints: 2,
        }),
      ],
      trees: [
        makeTree({
          id: "tree-1",
          status: "MATURED",
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          status: "VERIFIED_AUTHENTIC",
        }),
      ],
    });
    expect(
      await foreign.harness.policing.createTreeReport(outsider, {
        treeId: "tree-1",
        report: "Foreign milestone",
        milestoneId: "foreign-milestone",
      }),
    ).toMatchObject({
      ok: false,
      failure: "invalid_milestone",
      status: 400,
    });
  });
});

describe("TreeLifecycle v2 Task 4 dMRV spacing, adaptive gate, GPS telemetry and spoof routing", () => {
  it("marks PLANTING milestones for a landmark photo only in sparse areas", async () => {
    const sparse = setup({
      users: [
        makeUser({ id: "planter-1", username: "planter", points: 10 }),
      ],
    });
    const sparseResult = await sparse.harness.lifecycle.createTree(PLANTER, {
      latitude: 0,
      longitude: 0,
    });
    expect(sparseResult.ok).toBe(true);
    if (!sparseResult.ok) return;
    expect(
      sparse.harness.stores.milestones.values().next().value,
    ).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: true,
    });

    const active = setup({
      users: [
        makeUser({ id: "planter-1", username: "planter", points: 10 }),
        makeUser({ id: "verifier-1", username: "verifier", points: 10 }),
      ],
      trees: [makeTree({ id: "tree-old", planterId: "other-planter" })],
      milestones: [
        makeMilestone({ id: "milestone-old", treeId: "tree-old" }),
      ],
      milestoneVerifications: [
        makeMilestoneVerification({
          id: "mver-near",
          milestoneId: "milestone-old",
          verifierId: "verifier-1",
          verifierLatitude: latOffsetMeters(500),
          verifierLongitude: 0,
          createdAt: daysFromNow(-5),
        }),
      ],
    });
    const activeResult = await active.harness.lifecycle.createTree(PLANTER, {
      latitude: 0,
      longitude: 0,
    });
    expect(activeResult.ok).toBe(true);
    if (!activeResult.ok) return;
    const created = [...active.harness.stores.milestones.values()].find(
      (milestone) => milestone.treeId === activeResult.treeId,
    );
    expect(created).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: false,
    });
  });

  it("applies the adaptive 50 m / 100 m gate to survival evidence and persists GPS telemetry", async () => {
    const seed = () => ({
      users: [makeUser({ points: 10 })],
      trees: [
        makeTree({
          id: "tree-1",
          latitude: 0,
          longitude: 0,
          status: "ESTABLISHED" as const,
          isAuthentic: true,
          dateVerified: daysFromNow(-80),
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-90",
          stage: "SURVIVAL_90D" as const,
          status: "AWAITING_EVIDENCE" as const,
          windowOpensAt: daysFromNow(-2),
          windowClosesAt: daysFromNow(10),
        }),
      ],
    });

    const adaptive = setup(seed());
    const pass = await adaptive.harness.lifecycle.submitMilestoneEvidence(
      PLANTER,
      {
        milestoneId: "milestone-90",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: latOffsetMeters(75),
        capturedLng: 0,
        capturedAt: NOW.toISOString(),
        gpsAccuracyMeters: 35,
        gpsAltitudeMeters: 1650,
        gpsSpeedMps: 1.4,
        isLandmarkPhoto: true,
      },
    );
    expect(pass.ok).toBe(true);
    if (!pass.ok) return;
    expect(adaptive.harness.stores.media.get(pass.mediaId)).toMatchObject({
      gpsAccuracyMeters: 35,
      gpsAltitudeMeters: 1650,
      gpsSpeedMps: 1.4,
      isLandmarkPhoto: false,
    });

    const tight = setup(seed());
    expect(
      await tight.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-90",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: latOffsetMeters(75),
        capturedLng: 0,
        capturedAt: NOW.toISOString(),
        gpsAccuracyMeters: 8,
      }),
    ).toMatchObject({
      ok: false,
      failure: "outside_physical_radius",
      status: 403,
    });
  });

  it("never tags the rural primary planting photo as a landmark photo, but tags the dedicated second wide-angle photo true", async () => {
    const { harness, mediaHarness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          status: "AWAITING_EVIDENCE",
          requiresLandmarkPhoto: true,
        }),
      ],
    });

    const primary = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/primary.jpg",
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
      isLandmarkPhoto: false,
    });
    expect(primary.ok).toBe(true);
    if (!primary.ok) return;
    expect(harness.stores.media.get(primary.mediaId)).toMatchObject({
      isLandmarkPhoto: false,
    });
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AI_SCREENING",
    });
    expect(eventsNamed(harness.events.sent, "tree/milestone.screen")).toHaveLength(1);

    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-2",
      phash: "00ff00ff00ff00ff",
      imageMetadata: {},
    });
    const landmark = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/landmark.jpg",
      type: "IMAGE",
      handle: "handle-2",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
      isLandmarkPhoto: true,
    });
    expect(landmark.ok).toBe(true);
    if (!landmark.ok) return;
    expect(harness.stores.media.get(landmark.mediaId)).toMatchObject({
      isLandmarkPhoto: true,
    });
    expect(harness.stores.milestones.get("milestone-1")?.status).toBe(
      "AI_SCREENING",
    );
    expect(eventsNamed(harness.events.sent, "tree/milestone.screen")).toHaveLength(1);

    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-3",
      phash: "0ff00ff00ff00ff0",
      imageMetadata: {},
    });
    expect(
      await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/third.jpg",
        type: "IMAGE",
        handle: "handle-3",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
        isLandmarkPhoto: true,
      }),
    ).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
      status: 409,
    });
  });

  it("ignores isLandmarkPhoto when the milestone does not require a landmark photo", async () => {
    const { harness } = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          status: "AWAITING_EVIDENCE",
          requiresLandmarkPhoto: false,
        }),
      ],
    });

    const result = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/primary.jpg",
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1.5,
      capturedLng: 2.5,
      capturedAt: NOW.toISOString(),
      isLandmarkPhoto: true,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(harness.stores.media.get(result.mediaId)).toMatchObject({
      isLandmarkPhoto: false,
    });
  });

  it("allows attaching a dedicated second wide-angle landmark photo during screening, retry, local, and jury states without changing milestone state", async () => {
    for (const status of [
      "AI_SCREENING",
      "AI_PENDING_RETRY",
      "OPEN_LOCAL",
      "OPEN_JURY",
    ] as const) {
      const { harness } = setup({
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status,
            requiresLandmarkPhoto: true,
            escalatedJuryAt: status === "OPEN_JURY" ? NOW : null,
          }),
        ],
        media: [
          {
            id: "media-primary",
            url: "https://cdn.example.com/primary.jpg",
            type: "IMAGE",
            handle: "handle-primary",
            treeId: "tree-1",
            treeVerificationId: null,
            milestoneId: "milestone-1",
            phash: PHASH_PLANTER,
            exifStatus: "STRIPPED",
          },
        ],
      });

      const result = await harness.lifecycle.submitMilestoneEvidence(PLANTER, {
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/landmark.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.5,
        capturedLng: 2.5,
        capturedAt: NOW.toISOString(),
        isLandmarkPhoto: true,
      });
      expect(result.ok, status).toBe(true);
      if (!result.ok) continue;
      expect(harness.stores.media.get(result.mediaId), status).toMatchObject({
        isLandmarkPhoto: true,
      });
      expect(harness.stores.milestones.get("milestone-1"), status).toMatchObject(
        {
          status,
          escalatedJuryAt: status === "OPEN_JURY" ? NOW : null,
        },
      );
      expect(
        eventsNamed(harness.events.sent, "tree/milestone.screen"),
        status,
      ).toHaveLength(0);
    }
  });

  it("persists spoof capture warnings and routes milestone evidence directly to OPEN_JURY", async () => {
    const zeroAccuracy = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    const result = await zeroAccuracy.harness.lifecycle.submitMilestoneEvidence(
      PLANTER,
      {
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.3123,
        capturedLng: 2.5321,
        capturedAt: NOW.toISOString(),
        gpsAccuracyMeters: 0,
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(zeroAccuracy.harness.stores.media.get(result.mediaId)).toMatchObject(
      {
        captureWarnings: expect.arrayContaining(["ZERO_GPS_ACCURACY"]),
      },
    );
    expect(zeroAccuracy.harness.stores.milestones.get("milestone-1")).toMatchObject(
      {
        status: "OPEN_JURY",
        escalatedJuryAt: NOW,
      },
    );

    const integerCoords = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED" })],
      milestones: [makeMilestone()],
    });
    await integerCoords.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1,
      capturedLng: 36,
      capturedAt: NOW.toISOString(),
      gpsAccuracyMeters: 12,
    });
    expect(integerCoords.harness.stores.milestones.get("milestone-1")).toMatchObject(
      { status: "OPEN_JURY" },
    );
    expect(
      [...integerCoords.harness.stores.media.values()].some((media) =>
        media.captureWarnings?.includes("EXACT_INTEGER_COORDS"),
      ),
    ).toBe(true);

    const ipMismatch = setup({
      users: [makeUser({ points: 10 })],
      trees: [makeTree({ status: "PLANTED", countryCode: "KE" })],
      milestones: [makeMilestone()],
    });
    await ipMismatch.harness.lifecycle.submitMilestoneEvidence(PLANTER, {
      milestoneId: "milestone-1",
      url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
      type: "IMAGE",
      handle: "handle-1",
      capturedLat: 1.3123,
      capturedLng: 2.5321,
      capturedAt: NOW.toISOString(),
      gpsAccuracyMeters: 12,
      ipCountryCode: "US",
    });
    expect(ipMismatch.harness.stores.milestones.get("milestone-1")).toMatchObject(
      { status: "OPEN_JURY" },
    );
    expect(
      [...ipMismatch.harness.stores.media.values()].some((media) =>
        media.captureWarnings?.includes("IP_COUNTRY_MISMATCH"),
      ),
    ).toBe(true);
  });

  it("detects impossible travel against the planter's latest submission within 24h", async () => {
    const travel = setup({
      users: [makeUser({ points: 10 })],
      trees: [
        makeTree({ id: "tree-old", planterId: PLANTER.id }),
        makeTree({ id: "tree-1", status: "PLANTED" }),
      ],
      milestones: [
        makeMilestone({ id: "milestone-old", treeId: "tree-old" }),
        makeMilestone({ id: "milestone-1", treeId: "tree-1" }),
      ],
      media: [
        makeMedia({
          id: "media-prior",
          treeId: "tree-old",
          milestoneId: "milestone-old",
          capturedLatitude: latOffsetMeters(11_000),
          capturedLongitude: 0,
          capturedAt: new Date(NOW.getTime() - 3 * 60 * 1000),
        }),
      ],
    });
    const result = await travel.harness.lifecycle.submitMilestoneEvidence(
      PLANTER,
      {
        milestoneId: "milestone-1",
        url: "https://res.cloudinary.com/demo/image/upload/v1/tree-evidence/photo.jpg",
        type: "IMAGE",
        handle: "handle-1",
        capturedLat: 1.3123,
        capturedLng: 2.5321,
        capturedAt: NOW.toISOString(),
        gpsAccuracyMeters: 12,
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(travel.harness.stores.media.get(result.mediaId)).toMatchObject({
      captureWarnings: expect.arrayContaining(["IMPOSSIBLE_TRAVEL"]),
    });
    expect(travel.harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_JURY",
    });
  });

  it("applies the adaptive gate to local verification and persists telemetry plus spoof escalation", async () => {
    const localSeed = () => ({
      users: [
        makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" as const }),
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
          countryCode: "KE",
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          status: "OPEN_LOCAL",
          openedLocalAt: NOW,
        }),
      ],
    });

    const adaptive = setup(localSeed(), {
      visionScreener: continuityScreener(async () => ({
        ok: true,
        matched: true,
      })),
    });
    const pass = await adaptive.harness.lifecycle.submitLocalVerification(
      VERIFIER,
      {
        milestoneId: "milestone-1",
        latitude: latOffsetMeters(75),
        longitude: 0,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: latOffsetMeters(75),
        capturedLng: 0,
        capturedAt: NOW.toISOString(),
        gpsAccuracyMeters: 35,
        gpsAltitudeMeters: 1650,
        gpsSpeedMps: 1.2,
      },
    );
    expect(pass.ok).toBe(true);
    if (!pass.ok) return;
    const verification = adaptive.harness.stores.milestoneVerifications.get(
      pass.verificationId,
    );
    expect(verification).toMatchObject({
      gpsAccuracyMeters: 35,
      gpsAltitudeMeters: 1650,
      gpsSpeedMps: 1.2,
      appliedMaxDistanceMeters: 100,
    });

    const tight = setup(localSeed(), {
      visionScreener: continuityScreener(async () => ({
        ok: true,
        matched: true,
      })),
    });
    expect(
      await tight.harness.lifecycle.submitLocalVerification(VERIFIER, {
        milestoneId: "milestone-1",
        latitude: latOffsetMeters(75),
        longitude: 0,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: latOffsetMeters(75),
        capturedLng: 0,
        capturedAt: NOW.toISOString(),
        gpsAccuracyMeters: 8,
      }),
    ).toMatchObject({
      ok: false,
      failure: "outside_physical_radius",
      status: 403,
    });

    const spoofed = setup(localSeed(), {
      visionScreener: continuityScreener(async () => ({
        ok: true,
        matched: true,
      })),
    });
    const spoofResult = await spoofed.harness.lifecycle.submitLocalVerification(
      VERIFIER,
      {
        milestoneId: "milestone-1",
        latitude: 0,
        longitude: 0,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: 0,
        capturedLng: 0,
        capturedAt: NOW.toISOString(),
        gpsAccuracyMeters: 0,
        ipCountryCode: "US",
      },
    );
    expect(spoofResult).toMatchObject({
      ok: true,
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    if (!spoofResult.ok) return;
    const spoofVerification =
      spoofed.harness.stores.milestoneVerifications.get(
        spoofResult.verificationId,
      );
    expect(spoofVerification).toMatchObject({
      captureWarnings: expect.arrayContaining([
        "ZERO_GPS_ACCURACY",
        "IP_COUNTRY_MISMATCH",
      ]),
    });
    expect(spoofed.harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "OPEN_JURY",
    });
  });

  it("flags spoofed captured-photo coordinates for local verification when walking position is clean", async () => {
    const baseSeed = () => ({
      users: [
        makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" as const }),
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
          countryCode: "KE",
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-1",
          status: "OPEN_LOCAL",
          openedLocalAt: NOW,
        }),
      ],
    });
    const screener = continuityScreener(async () => ({
      ok: true,
      matched: true,
    }));

    const integerCaptured = setup(baseSeed(), {
      visionScreener: screener,
    });
    const integerResult =
      await integerCaptured.harness.lifecycle.submitLocalVerification(
        VERIFIER,
        {
          milestoneId: "milestone-1",
          latitude: latOffsetMeters(15),
          longitude: 0,
          isAuthentic: true,
          mediaUrl:
            "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
          mediaHandle: "handle-1",
          capturedLat: 1,
          capturedLng: 36,
          capturedAt: NOW.toISOString(),
          gpsAccuracyMeters: 12,
        },
      );
    expect(integerResult).toMatchObject({
      ok: true,
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    if (!integerResult.ok) return;
    expect(
      integerCaptured.harness.stores.milestoneVerifications.get(
        integerResult.verificationId,
      ),
    ).toMatchObject({
      captureWarnings: expect.arrayContaining(["EXACT_INTEGER_COORDS"]),
    });

    const travel = setup(
      {
        ...baseSeed(),
        trees: [
          makeTree({
            id: "tree-1",
            latitude: 0,
            longitude: 0,
            status: "LISTED",
            countryCode: "KE",
          }),
          makeTree({
            id: "tree-old",
            planterId: PLANTER.id,
            latitude: 0,
            longitude: 0,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
          }),
          makeMilestone({ id: "milestone-old", treeId: "tree-old" }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-old",
            milestoneId: "milestone-old",
            verifierId: VERIFIER.id,
          }),
        ],
        media: [
          makeMedia({
            id: "media-prior",
            treeId: "tree-old",
            milestoneVerificationId: "mver-old",
            capturedLatitude: latOffsetMeters(2_000),
            capturedLongitude: 0,
            capturedAt: new Date(NOW.getTime() - 3 * 60 * 1000),
          }),
        ],
      },
      { visionScreener: screener },
    );
    const travelResult = await travel.harness.lifecycle.submitLocalVerification(
      VERIFIER,
      {
        milestoneId: "milestone-1",
        latitude: latOffsetMeters(15),
        longitude: 0,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: latOffsetMeters(20_000),
        capturedLng: 0,
        capturedAt: NOW.toISOString(),
        gpsAccuracyMeters: 12,
      },
    );
    expect(travelResult).toMatchObject({
      ok: true,
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    if (!travelResult.ok) return;
    expect(
      travel.harness.stores.milestoneVerifications.get(
        travelResult.verificationId,
      ),
    ).toMatchObject({
      captureWarnings: expect.arrayContaining(["IMPOSSIBLE_TRAVEL"]),
    });
  });

  it("flags spoofed walking coordinates for local verification when captured-photo coordinates are clean", async () => {
    const screener = continuityScreener(async () => ({
      ok: true,
      matched: true,
    }));
    const users = () => [
      makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" as const }),
      makeUser({
        id: VERIFIER.id,
        username: VERIFIER.username,
        points: 20,
        trustScore: 40,
        trustTier: "SEEDLING" as const,
      }),
    ];

    const integerWalking = setup(
      {
        users: users(),
        trees: [
          makeTree({
            id: "tree-1",
            latitude: 1,
            longitude: 36,
            status: "LISTED",
            countryCode: "KE",
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
          }),
        ],
      },
      { visionScreener: screener },
    );
    const integerResult =
      await integerWalking.harness.lifecycle.submitLocalVerification(
        VERIFIER,
        {
          milestoneId: "milestone-1",
          latitude: 1,
          longitude: 36,
          isAuthentic: true,
          mediaUrl:
            "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
          mediaHandle: "handle-1",
          capturedLat: 1.0003,
          capturedLng: 36.0003,
          capturedAt: NOW.toISOString(),
          gpsAccuracyMeters: 12,
        },
      );
    expect(integerResult).toMatchObject({
      ok: true,
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    if (!integerResult.ok) return;
    expect(
      integerWalking.harness.stores.milestoneVerifications.get(
        integerResult.verificationId,
      ),
    ).toMatchObject({
      captureWarnings: expect.arrayContaining(["EXACT_INTEGER_COORDS"]),
    });

    const travel = setup(
      {
        users: users(),
        trees: [
          makeTree({
            id: "tree-1",
            latitude: 0,
            longitude: 0,
            status: "LISTED",
            countryCode: "KE",
          }),
          makeTree({
            id: "tree-old",
            planterId: PLANTER.id,
            latitude: 0,
            longitude: 0,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "OPEN_LOCAL",
            openedLocalAt: NOW,
          }),
          makeMilestone({ id: "milestone-old", treeId: "tree-old" }),
        ],
        milestoneVerifications: [
          makeMilestoneVerification({
            id: "mver-old",
            milestoneId: "milestone-old",
            verifierId: VERIFIER.id,
          }),
        ],
        media: [
          makeMedia({
            id: "media-prior",
            treeId: "tree-old",
            milestoneVerificationId: "mver-old",
            capturedLatitude: latOffsetMeters(11_000),
            capturedLongitude: 0,
            capturedAt: new Date(NOW.getTime() - 3 * 60 * 1000),
          }),
        ],
      },
      { visionScreener: screener },
    );
    const travelResult = await travel.harness.lifecycle.submitLocalVerification(
      VERIFIER,
      {
        milestoneId: "milestone-1",
        latitude: latOffsetMeters(15),
        longitude: 0,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: latOffsetMeters(11_000),
        capturedLng: 0,
        capturedAt: NOW.toISOString(),
        gpsAccuracyMeters: 12,
      },
    );
    expect(travelResult).toMatchObject({
      ok: true,
      settled: false,
      milestoneStatus: "OPEN_JURY",
    });
    if (!travelResult.ok) return;
    expect(
      travel.harness.stores.milestoneVerifications.get(
        travelResult.verificationId,
      ),
    ).toMatchObject({
      captureWarnings: expect.arrayContaining(["IMPOSSIBLE_TRAVEL"]),
    });
  });
});
