import { describe, expect, it } from "vitest";

import { createTestMediaHarness } from "@/lib/media/testing";
import { r1BridgePoints } from "@/config/rules";
import { buildTreeEventId } from "@/lib/trees/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  NOW,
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

function setup(seed: Seed = {}) {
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

  it("enforces 150m captured GPS on survival milestones and costs 1 policing point to contest AI rejection", async () => {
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
    );
    harness.stores.users.set("verifier-prior", {
      id: "verifier-prior",
      username: "prior",
      points: 10,
      policingPoints: 0,
      trustScore: 40,
      trustTier: "SEEDLING",
    });

    const result = await submit(harness);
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
      points: 10 + r1BridgePoints.planting,
      trustScore: 44,
    });
    expect(snapshot.users.find((user) => user.id === VERIFIER.id)).toMatchObject({
      points: 20 - 3 + r1BridgePoints.localVerify,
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
