
import { describe, expect, it } from "vitest";

import { buildMediaDeleteEventId } from "@/lib/media/rules";
import { createTestMediaHarness } from "@/lib/media/testing";
import type { CloudinaryAssetInspection } from "@/lib/media/types";
import {
  createInMemoryTreeStores,
  createTestTreeHarness,
  type InMemoryTreeStoreSeed,
} from "@/lib/trees/testing";
import type { TreeCaller } from "@/lib/trees/types";

import {
  NOW,
  OUTSIDER,
  PLANTER,
  VERIFIER,
  eventsNamed,
  makeMedia,
  makeMilestone,
  makeTree,
  makeUser,
} from "./fixtures";

  describe("review focus #1: orphan Cloudinary deletion", () => {
    it("emits media/file.delete when a verified planter's IMAGE with handle hits max_evidence_reached", async () => {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status: "LISTED" })],
          media: [
            makeMedia({ id: "m1", url: "https://cdn.example.com/1.jpg" }),
            makeMedia({ id: "m2", url: "https://cdn.example.com/2.jpg" }),
          ],
        },
      });

      const result = await harness.lifecycle.addTreeEvidence(PLANTER, {
        treeId: "tree-1",
        url: "https://res.cloudinary.com/demo/image/upload/orphan-handle.jpg",
        type: "IMAGE",
        handle: "orphan-handle",
      });

      expect(result).toMatchObject({
        ok: false,
        failure: "max_evidence_reached",
        status: 409,
      });
      expect(harness.events.sent).toEqual([
        {
          id: buildMediaDeleteEventId(
            "cloudinary",
            "orphan-handle",
            "rejected:tree-1",
          ),
          name: "media/file.delete",
          data: {
            provider: "cloudinary",
            handle: "orphan-handle",
            resourceType: "image",
          },
        },
      ]);
      expect(
        eventsNamed(harness.events.sent, "tree/evidence.added"),
      ).toEqual([]);
    });

    it("emits media/file.delete when a verified planter's IMAGE with handle hits tree_not_editable", async () => {
      for (const treeOverrides of [
        { archivedAt: NOW, status: "LISTED" as const },
        { status: "VERIFYING" as const, archivedAt: null },
      ]) {
        const harness = createTestTreeHarness({
          now: NOW,
          seed: {
            users: [makeUser()],
            trees: [makeTree(treeOverrides)],
          },
        });

        const result = await harness.lifecycle.addTreeEvidence(PLANTER, {
          treeId: "tree-1",
          url: "https://res.cloudinary.com/demo/image/upload/not-editable-handle.jpg",
          type: "IMAGE",
          handle: "not-editable-handle",
        });

        expect(result).toMatchObject({
          ok: false,
          failure: "tree_not_editable",
          status: 409,
        });
        expect(harness.events.sent).toEqual([
          {
            id: buildMediaDeleteEventId(
              "cloudinary",
              "not-editable-handle",
              "rejected:tree-1",
            ),
            name: "media/file.delete",
            data: {
              provider: "cloudinary",
              handle: "not-editable-handle",
              resourceType: "image",
            },
          },
        ]);
      }
    });

    it("never emits media/file.delete for duplicate_evidence, forbidden, not_found, VIDEO, or missing handle", async () => {
      const cases: Array<{
        label: string;
        caller: TreeCaller;
        seed: InMemoryTreeStoreSeed;
        input: {
          treeId: string;
          url: string;
          type: "IMAGE" | "VIDEO";
          handle?: string;
        };
        expectedFailure: string;
      }> = [
        {
          label: "duplicate evidence URL",
          caller: PLANTER,
          seed: {
            users: [makeUser()],
            trees: [makeTree({ status: "LISTED" })],
            media: [
              makeMedia({
                id: "m1",
                url: "https://res.cloudinary.com/demo/image/upload/duplicate.jpg",
              }),
            ],
          },
          input: {
            treeId: "tree-1",
            url: "https://res.cloudinary.com/demo/image/upload/duplicate.jpg",
            type: "IMAGE",
            handle: "duplicate",
          },
          expectedFailure: "duplicate_evidence",
        },
        {
          label: "forbidden caller",
          caller: OUTSIDER,
          seed: {
            users: [
              makeUser(),
              makeUser({ id: OUTSIDER.id, username: OUTSIDER.username }),
            ],
            trees: [makeTree({ status: "LISTED" })],
          },
          input: {
            treeId: "tree-1",
            url: "https://res.cloudinary.com/demo/image/upload/forbidden.jpg",
            type: "IMAGE",
            handle: "forbidden",
          },
          expectedFailure: "forbidden",
        },
        {
          label: "missing tree",
          caller: PLANTER,
          seed: { users: [makeUser()] },
          input: {
            treeId: "missing-tree",
            url: "https://res.cloudinary.com/demo/image/upload/missing.jpg",
            type: "IMAGE",
            handle: "missing",
          },
          expectedFailure: "not_found",
        },
        {
          label: "VIDEO at cap",
          caller: PLANTER,
          seed: {
            users: [makeUser()],
            trees: [makeTree({ status: "LISTED" })],
            media: [
              makeMedia({ id: "m1", url: "https://cdn.example.com/1.jpg" }),
              makeMedia({ id: "m2", url: "https://cdn.example.com/2.jpg" }),
            ],
          },
          input: {
            treeId: "tree-1",
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            type: "VIDEO",
            handle: "video-handle",
          },
          expectedFailure: "max_evidence_reached",
        },
        {
          label: "IMAGE at cap with no handle",
          caller: PLANTER,
          seed: {
            users: [makeUser()],
            trees: [makeTree({ status: "LISTED" })],
            media: [
              makeMedia({ id: "m1", url: "https://cdn.example.com/1.jpg" }),
              makeMedia({ id: "m2", url: "https://cdn.example.com/2.jpg" }),
            ],
          },
          input: {
            treeId: "tree-1",
            url: "https://res.cloudinary.com/demo/image/upload/no-handle.jpg",
            type: "IMAGE",
          },
          expectedFailure: "invalid_media",
        },
        {
          label: "IMAGE at cap with blank handle",
          caller: PLANTER,
          seed: {
            users: [makeUser()],
            trees: [makeTree({ status: "LISTED" })],
            media: [
              makeMedia({ id: "m1", url: "https://cdn.example.com/1.jpg" }),
              makeMedia({ id: "m2", url: "https://cdn.example.com/2.jpg" }),
            ],
          },
          input: {
            treeId: "tree-1",
            url: "https://res.cloudinary.com/demo/image/upload/blank-handle.jpg",
            type: "IMAGE",
            handle: "   ",
          },
          expectedFailure: "invalid_media",
        },
      ];

      for (const testCase of cases) {
        const harness = createTestTreeHarness({
          now: NOW,
          seed: testCase.seed,
        });
        const result = await harness.lifecycle.addTreeEvidence(
          testCase.caller,
          testCase.input,
        );
        expect(result, testCase.label).toMatchObject({
          ok: false,
          failure: testCase.expectedFailure,
        });
        expect(
          eventsNamed(harness.events.sent, "media/file.delete"),
          testCase.label,
        ).toEqual([]);
      }
    });
  });

const HOUR_MS = 60 * 60 * 1000;
const PHASH_ZERO = "0000000000000000";
const PHASH_DISTANCE_6 = "000000000000003f";
const PHASH_DISTANCE_10 = "00000000000003ff";
const PHASH_DISTINCT = "0000000000007fff";
const MILESTONE_URL =
  "https://res.cloudinary.com/demo/image/upload/handle-1.jpg";
const VERIFICATION_URL =
  "https://res.cloudinary.com/demo/image/upload/handle-1.jpg";

function latOffsetMeters(meters: number): number {
  return (meters / 1000 / 6371) * (180 / Math.PI);
}

function defaultInspection(
  overrides: Partial<CloudinaryAssetInspection> = {},
): CloudinaryAssetInspection {
  return {
    publicId: "handle-1",
    phash: PHASH_DISTINCT,
    imageMetadata: {},
    ...overrides,
  };
}

function milestoneSeed(overrides: InMemoryTreeStoreSeed = {}) {
  return {
    users: [makeUser({ points: 10 })],
    trees: [makeTree({ status: "PLANTED" as const, latitude: 0, longitude: 0 })],
    milestones: [makeMilestone()],
    ...overrides,
  };
}

function setupMilestone(
  seed: InMemoryTreeStoreSeed = milestoneSeed(),
  inspection: CloudinaryAssetInspection | null = defaultInspection(),
) {
  const mediaHarness = createTestMediaHarness({
    now: NOW,
    config: { cloudinaryCloudName: "demo" },
  });
  mediaHarness.cloudinaryInspector.setDefaultInspection(inspection);
  const harness = createTestTreeHarness({
    now: NOW,
    seed,
    media: mediaHarness.storage,
  });
  return { harness, mediaHarness };
}

function submitMilestone(
  harness: ReturnType<typeof createTestTreeHarness>,
  overrides: Partial<{
    milestoneId: string;
    url: string;
    type: "IMAGE" | "VIDEO";
    handle: string;
    capturedLat: number;
    capturedLng: number;
    capturedAt: string;
  }> = {},
) {
  return harness.lifecycle.submitMilestoneEvidence(PLANTER, {
    milestoneId: "milestone-1",
    url: MILESTONE_URL,
    type: "IMAGE",
    handle: "handle-1",
    capturedLat: 0,
    capturedLng: 0,
    capturedAt: NOW.toISOString(),
    ...overrides,
  });
}

function expectDeleteEvent(
  harness: ReturnType<typeof createTestTreeHarness>,
  handle: string,
  dedupeKey: string,
) {
  expect(harness.events.sent).toEqual([
    {
      id: buildMediaDeleteEventId("cloudinary", handle, dedupeKey),
      name: "media/file.delete",
      data: {
        provider: "cloudinary",
        handle,
        resourceType: "image",
      },
    },
  ]);
}

describe("milestone evidence orphan cleanup", () => {
  it("emits media/file.delete when a submitted photo fails post-ownership capture checks", async () => {
    const cases: Array<{
      label: string;
      failure: "stale_photo" | "capture_timestamp_invalid" | "exif_location_mismatch" | "duplicate_evidence";
      seed?: InMemoryTreeStoreSeed;
      inspection: CloudinaryAssetInspection;
    }> = [
      {
        label: "stale_photo",
        failure: "stale_photo",
        inspection: defaultInspection({
          imageMetadata: {
            DateTimeOriginal: "2026:12:20 11:00:00",
            OffsetTimeOriginal: "+00:00",
          },
        }),
      },
      {
        label: "capture_timestamp_invalid",
        failure: "capture_timestamp_invalid",
        inspection: defaultInspection({
          imageMetadata: {
            DateTimeOriginal: "2026:12:21 12:20:00",
            OffsetTimeOriginal: "+00:00",
          },
        }),
      },
      {
        label: "exif_location_mismatch",
        failure: "exif_location_mismatch",
        inspection: defaultInspection({
          imageMetadata: {
            GPSLatitude: latOffsetMeters(300),
            GPSLongitude: 0,
          },
        }),
      },
      {
        label: "duplicate_evidence",
        failure: "duplicate_evidence",
        seed: milestoneSeed({
          media: [makeMedia({ id: "existing", phash: PHASH_ZERO })],
        }),
        inspection: defaultInspection({ phash: PHASH_DISTANCE_6 }),
      },
    ];

    for (const testCase of cases) {
      const { harness } = setupMilestone(
        testCase.seed ?? milestoneSeed(),
        testCase.inspection,
      );
      const result = await submitMilestone(harness);
      expect(result, testCase.label).toMatchObject({
        ok: false,
        failure: testCase.failure,
      });
      expectDeleteEvent(
        harness,
        "handle-1",
        "rejected-milestone:milestone-1:handle-1",
      );
    }
  });

  it("emits media/file.delete when attachment fails with duplicate_evidence or milestone_not_editable", async () => {
    const duplicate = setupMilestone(
      milestoneSeed({
        media: [
          makeMedia({
            id: "existing",
            url: "https://res.cloudinary.com/demo/image/upload/existing-other.jpg",
            handle: "handle-existing",
            phash: PHASH_DISTINCT,
          }),
        ],
      }),
    );
    const duplicateResult = await submitMilestone(duplicate.harness);
    expect(duplicateResult).toMatchObject({
      ok: false,
      failure: "duplicate_evidence",
    });
    expectDeleteEvent(
      duplicate.harness,
      "handle-1",
      "rejected-milestone:milestone-1:handle-1",
    );

    const stores = createInMemoryTreeStores(milestoneSeed());
    const mediaHarness = createTestMediaHarness({
      now: NOW,
      config: { cloudinaryCloudName: "demo" },
    });
    mediaHarness.cloudinaryInspector.setDefaultInspection(defaultInspection());
    const wrappedMedia = {
      ...mediaHarness.storage,
      inspectAndValidateUpload: async (
        input: Parameters<
          typeof mediaHarness.storage.inspectAndValidateUpload
        >[0],
      ) => {
        const result =
          await mediaHarness.storage.inspectAndValidateUpload(input);
        const milestone = stores.milestones.get("milestone-1");
        if (milestone) {
          stores.milestones.set("milestone-1", {
            ...milestone,
            status: "AI_SCREENING",
          });
        }
        return result;
      },
    };
    const raced = createTestTreeHarness({
      now: NOW,
      stores,
      media: wrappedMedia,
    });
    const racedResult = await submitMilestone(raced);
    expect(racedResult).toMatchObject({
      ok: false,
      failure: "milestone_not_editable",
    });
    expectDeleteEvent(
      raced,
      "handle-1",
      "rejected-milestone:milestone-1:handle-1",
    );
  });

  it("never deletes on ownership, missing asset, folder, or URL security failures", async () => {
    const cases: Array<{
      label: string;
      caller?: TreeCaller;
      milestoneId?: string;
      url?: string;
      seed?: InMemoryTreeStoreSeed;
      inspection?: CloudinaryAssetInspection | null;
      expectedFailure: string;
    }> = [
      {
        label: "forbidden caller",
        caller: OUTSIDER,
        expectedFailure: "forbidden",
      },
      {
        label: "missing milestone",
        milestoneId: "missing-milestone",
        expectedFailure: "not_found",
      },
      {
        label: "asset_not_found",
        inspection: null,
        expectedFailure: "asset_not_found",
      },
      {
        label: "invalid_media_folder",
        inspection: defaultInspection({
          assetFolder: "mitimara/tree-evidence/other-tree",
        }),
        expectedFailure: "invalid_media_folder",
      },
      {
        label: "invalid_media_url",
        url: "http://res.cloudinary.com/demo/image/upload/handle-1.jpg",
        expectedFailure: "invalid_media_url",
      },
      {
        label: "media_url_mismatch",
        inspection: defaultInspection({
          secureUrl:
            "https://res.cloudinary.com/demo/image/upload/other-image.jpg",
        }),
        expectedFailure: "media_url_mismatch",
      },
    ];

    for (const testCase of cases) {
      const { harness } = setupMilestone(
        testCase.seed ?? milestoneSeed(),
        testCase.inspection === undefined
          ? defaultInspection()
          : testCase.inspection,
      );
      const result = testCase.caller
        ? await harness.lifecycle.submitMilestoneEvidence(
            testCase.caller,
            {
              milestoneId: testCase.milestoneId ?? "milestone-1",
              url: testCase.url ?? MILESTONE_URL,
              type: "IMAGE",
              handle: "handle-1",
              capturedLat: 0,
              capturedLng: 0,
              capturedAt: NOW.toISOString(),
            },
          )
        : await submitMilestone(harness, {
            ...(testCase.milestoneId !== undefined
              ? { milestoneId: testCase.milestoneId }
              : {}),
            ...(testCase.url !== undefined ? { url: testCase.url } : {}),
          });
      expect(result, testCase.label).toMatchObject({
        ok: false,
        failure: testCase.expectedFailure,
      });
      expect(
        eventsNamed(harness.events.sent, "media/file.delete"),
        testCase.label,
      ).toEqual([]);
    }
  });
});

function verificationSeed(overrides: InMemoryTreeStoreSeed = {}) {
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
        status: "LISTED" as const,
      }),
    ],
    milestones: [
      makeMilestone({
        id: "milestone-1",
        status: "OPEN_LOCAL" as const,
        openedLocalAt: NOW,
      }),
    ],
    media: [
      makeMedia({
        id: "media-planter",
        url: "https://res.cloudinary.com/demo/image/upload/planter.jpg",
        type: "IMAGE" as const,
        handle: "planter-handle",
        treeId: "tree-1",
        milestoneId: "milestone-1",
        phash: PHASH_ZERO,
      }),
    ],
    ...overrides,
  };
}

function setupVerification(
  seed: InMemoryTreeStoreSeed = verificationSeed(),
  inspection: CloudinaryAssetInspection | null = defaultInspection(),
) {
  const mediaHarness = createTestMediaHarness({
    now: NOW,
    config: { cloudinaryCloudName: "demo" },
  });
  mediaHarness.cloudinaryInspector.setDefaultInspection(inspection);
  const harness = createTestTreeHarness({
    now: NOW,
    seed,
    media: mediaHarness.storage,
  });
  return { harness, mediaHarness };
}

function submitVerification(
  harness: ReturnType<typeof createTestTreeHarness>,
  overrides: Partial<{
    milestoneId: string;
    mediaUrl: string;
    mediaHandle: string;
    latitude: number;
    longitude: number;
  }> = {},
) {
  return harness.lifecycle.submitLocalVerification(VERIFIER, {
    milestoneId: "milestone-1",
    latitude: 0,
    longitude: 0,
    isAuthentic: true,
    mediaUrl: VERIFICATION_URL,
    mediaHandle: "handle-1",
    capturedLat: 0,
    capturedLng: 0,
    capturedAt: NOW.toISOString(),
    ...overrides,
  });
}

describe("local verification orphan cleanup", () => {
  it("emits media/file.delete when capture fails after ownership and distinct-photo checks", async () => {
    const cases: Array<{
      label: string;
      failure: "verifier_photo_not_distinct" | "stale_photo";
      inspection: CloudinaryAssetInspection;
    }> = [
      {
        label: "verifier_photo_not_distinct",
        failure: "verifier_photo_not_distinct",
        inspection: defaultInspection({ phash: PHASH_DISTANCE_10 }),
      },
      {
        label: "stale_photo",
        failure: "stale_photo",
        inspection: defaultInspection({
          imageMetadata: {
            DateTimeOriginal: new Date(NOW.getTime() - 25 * HOUR_MS)
              .toISOString()
              .slice(0, 19)
              .replace("T", " "),
            OffsetTimeOriginal: "+00:00",
          },
        }),
      },
    ];

    for (const testCase of cases) {
      const { harness } = setupVerification(
        verificationSeed(),
        testCase.inspection,
      );
      const result = await submitVerification(harness);
      expect(result, testCase.label).toMatchObject({
        ok: false,
        failure: testCase.failure,
      });
      expectDeleteEvent(
        harness,
        "handle-1",
        "rejected-verification:milestone-1:handle-1",
      );
    }
  });

  it("emits media/file.delete when the verification store rejects after capture passes", async () => {
    const { harness } = setupVerification(
      verificationSeed({
        media: [
          makeMedia({
            id: "media-planter",
            url: "https://res.cloudinary.com/demo/image/upload/planter.jpg",
            type: "IMAGE",
            handle: "planter-handle",
            treeId: "tree-1",
            milestoneId: "milestone-1",
            phash: PHASH_ZERO,
          }),
          makeMedia({
            id: "existing-verification",
            url: VERIFICATION_URL,
            type: "IMAGE",
            handle: "handle-1",
            treeId: null,
            milestoneId: null,
            phash: null,
          }),
        ],
      }),
    );
    const result = await submitVerification(harness);
    expect(result).toMatchObject({
      ok: false,
      failure: "duplicate_evidence",
    });
    expectDeleteEvent(
      harness,
      "handle-1",
      "rejected-verification:milestone-1:handle-1",
    );
  });

  it("never deletes on forbidden, missing asset, folder, or URL security failures", async () => {
    const cases: Array<{
      label: string;
      seed?: InMemoryTreeStoreSeed;
      mediaUrl?: string;
      inspection?: CloudinaryAssetInspection | null;
      expectedFailure: string;
    }> = [
      {
        label: "forbidden restricted verifier",
        seed: verificationSeed({
          users: [
            makeUser({ points: 10, trustScore: 40, trustTier: "SEEDLING" }),
            makeUser({
              id: VERIFIER.id,
              username: VERIFIER.username,
              points: 20,
              trustScore: 40,
              trustTier: "RESTRICTED",
            }),
          ],
        }),
        expectedFailure: "forbidden",
      },
      {
        label: "asset_not_found",
        inspection: null,
        expectedFailure: "asset_not_found",
      },
      {
        label: "invalid_media_folder",
        inspection: defaultInspection({
          assetFolder: "mitimara/tree-verifications/other-tree",
        }),
        expectedFailure: "invalid_media_folder",
      },
      {
        label: "invalid_media_url",
        mediaUrl: "http://res.cloudinary.com/demo/image/upload/handle-1.jpg",
        expectedFailure: "invalid_media_url",
      },
      {
        label: "media_url_mismatch",
        inspection: defaultInspection({
          secureUrl:
            "https://res.cloudinary.com/demo/image/upload/other-image.jpg",
        }),
        expectedFailure: "media_url_mismatch",
      },
    ];

    for (const testCase of cases) {
      const { harness } = setupVerification(
        testCase.seed ?? verificationSeed(),
        testCase.inspection === undefined
          ? defaultInspection()
          : testCase.inspection,
      );
      const result = await submitVerification(
        harness,
        testCase.mediaUrl ? { mediaUrl: testCase.mediaUrl } : {},
      );
      expect(result, testCase.label).toMatchObject({
        ok: false,
        failure: testCase.expectedFailure,
      });
      expect(
        eventsNamed(harness.events.sent, "media/file.delete"),
        testCase.label,
      ).toEqual([]);
    }
  });

  it("never deletes when store rejects verification with already_verified", async () => {
    const stores = createInMemoryTreeStores(verificationSeed());
    const mediaHarness = createTestMediaHarness({
      now: NOW,
      config: { cloudinaryCloudName: "demo" },
    });
    mediaHarness.cloudinaryInspector.setDefaultInspection(defaultInspection());
    const wrappedMedia = {
      ...mediaHarness.storage,
      inspectAndValidateUpload: async (
        input: Parameters<
          typeof mediaHarness.storage.inspectAndValidateUpload
        >[0],
      ) => {
        const result =
          await mediaHarness.storage.inspectAndValidateUpload(input);
        stores.milestoneVerifications.set("existing-verification", {
          id: "existing-verification",
          milestoneId: "milestone-1",
          verifierId: VERIFIER.id,
          channel: "LOCAL_PHYSICAL",
          treeIsAuthentic: true,
          verifierLatitude: 0,
          verifierLongitude: 0,
          distanceMeters: 0,
          stakeDebited: 3,
          additionalInfo: null,
          rewardSettled: false,
          createdAt: NOW,
          updatedAt: NOW,
        });
        return result;
      },
    };
    const harness = createTestTreeHarness({
      now: NOW,
      stores,
      media: wrappedMedia,
    });
    const result = await submitVerification(harness);
    expect(result).toMatchObject({
      ok: false,
      failure: "already_verified",
    });
    expect(eventsNamed(harness.events.sent, "media/file.delete")).toEqual([]);
  });
});
