import { describe, expect, it, vi } from "vitest";

import {
  MIN_POLICING_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  VERIFIER_ECOSYSTEM_REWARD,
} from "@/config/rules";
import { buildMediaDeleteEventId } from "@/lib/media/rules";
import { createTestMediaHarness } from "@/lib/media/testing";
import { createTreeLifecycle, createTreePolicing } from "@/lib/trees/core";
import { buildTreeEventId } from "@/lib/trees/rules";
import {
  SimulatedTreeStepCrash,
  createInMemoryTreeStores,
  createRecordingTreeEvents,
  createSimulatedTreeStepPort,
  createTestTreeHarness,
  type InMemoryLocalBounty,
  type InMemoryMedia,
  type InMemoryParticipantReward,
  type InMemoryTree,
  type InMemoryTreeReport,
  type InMemoryTreeStoreSeed,
  type InMemoryTreeUser,
  type InMemoryTreeVerification,
} from "@/lib/trees/testing";
import type {
  TreeAdminCaller,
  TreeCaller,
  TreeDeps,
  TreeEvent,
} from "@/lib/trees/types";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const CODE = "123e4567-e89b-12d3-a456-426614174abc";
const SUFFIX = "174abc";

const PLANTER: TreeCaller = { id: "planter-1", username: "planter" };
const VERIFIER: TreeCaller = { id: "verifier-1", username: "verifier" };
const OUTSIDER: TreeCaller = { id: "outsider-1", username: "outsider" };
const ADMIN: TreeAdminCaller = {
  id: "admin-1",
  username: "admin",
  isAdmin: true,
};

function daysFromNow(days: number): Date {
  return new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);
}

function makeUser(
  overrides: Partial<InMemoryTreeUser> = {},
): InMemoryTreeUser {
  return {
    id: PLANTER.id,
    username: PLANTER.username,
    points: 10,
    policingPoints: 5,
    ...overrides,
  };
}

function makeTree(overrides: Partial<InMemoryTree> = {}): InMemoryTree {
  return {
    id: "tree-1",
    planterId: PLANTER.id,
    code: CODE,
    latitude: 1.5,
    longitude: 2.5,
    status: "PLANTED",
    additionalInfo: null,
    isAuthentic: false,
    rewardClaimed: false,
    dateVerified: null,
    localBountyId: null,
    createdAt: NOW,
    updatedAt: NOW,
    archivedAt: null,
    ...overrides,
  };
}

function makeMedia(overrides: Partial<InMemoryMedia> = {}): InMemoryMedia {
  return {
    id: "media-1",
    url: "https://cdn.example.com/evidence.jpg",
    type: "IMAGE",
    handle: "handle-1",
    treeId: "tree-1",
    treeVerificationId: null,
    ...overrides,
  };
}

function makeVerification(
  overrides: Partial<InMemoryTreeVerification> = {},
): InMemoryTreeVerification {
  return {
    id: "verification-1",
    treeId: "tree-1",
    verifierId: VERIFIER.id,
    treeIsAuthentic: true,
    additionalInfo: null,
    rewardClaimed: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeReport(
  overrides: Partial<InMemoryTreeReport> = {},
): InMemoryTreeReport {
  return {
    id: "report-1",
    treeId: "tree-1",
    reporterId: OUTSIDER.id,
    report: "This tree looks fake",
    status: "PENDING",
    resolver: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeReward(
  overrides: Partial<InMemoryParticipantReward> = {},
): InMemoryParticipantReward {
  return {
    id: "reward-1",
    localBountyId: "bounty-1",
    userId: PLANTER.id,
    treesPlanted: 0,
    treesVerified: 0,
    isClaimed: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeBounty(
  overrides: Partial<InMemoryLocalBounty> = {},
): InMemoryLocalBounty {
  return {
    id: "bounty-1",
    title: "Bounty",
    centerLatitude: 1.5,
    centerLongitude: 2.5,
    radius: 5,
    startDate: daysFromNow(-1),
    endDate: daysFromNow(1),
    paymentId: "payment-1",
    ...overrides,
  };
}

function eventsNamed(events: readonly TreeEvent[], name: string): TreeEvent[] {
  return events.filter((event) => event.name === name);
}

describe("TreeLifecycle.createTree", () => {
  it("debits 5 points atomically, returns the exact new treeId, emits the planted event, and revalidates /app", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 12 })],
        trees: [
          makeTree({ id: "tree-older-1" }),
          makeTree({ id: "tree-older-2" }),
        ],
      },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 4.5,
      longitude: 5.5,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.treeId).not.toBe("tree-older-1");
    expect(result.treeId).not.toBe("tree-older-2");

    const snapshot = harness.stores.snapshot();
    const created = snapshot.trees.find(
      (tree) => tree.id === result.treeId,
    );
    expect(created).toMatchObject({
      id: result.treeId,
      planterId: PLANTER.id,
      latitude: 4.5,
      longitude: 5.5,
      status: "PLANTED",
      archivedAt: null,
    });
    expect(snapshot.users.find((user) => user.id === PLANTER.id)?.points).toBe(
      7,
    );

    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.treePlanted(result.treeId),
        name: "tree/tree.planted",
        data: { treeId: result.treeId },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("emits a deduplicated tree/tree.planted event ID through the recording event port", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 10 })] },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const event: TreeEvent = {
      id: buildTreeEventId.treePlanted(result.treeId),
      name: "tree/tree.planted",
      data: { treeId: result.treeId },
    };
    await harness.events.send(event);
    await harness.events.send(event);

    expect(harness.events.sent).toHaveLength(1);
    expect(harness.events.attempted).toHaveLength(3);
  });

  it("accepts an active, funded local bounty within radius and links the tree", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 10 })],
        localBounties: [makeBounty()],
      },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1.51,
      longitude: 2.51,
      localBountyId: "bounty-1",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const created = harness.stores.trees.get(result.treeId);
    expect(created?.localBountyId).toBe("bounty-1");
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(5);
  });

  it.each([
    ["unfunded bounty", { paymentId: null }],
    ["not-yet-started bounty", { startDate: daysFromNow(1) }],
    ["expired bounty", { endDate: daysFromNow(-1) }],
    ["bounty far outside radius", { radius: 1 }],
  ] as const)(
    "rejects an ineligible local bounty: %s",
    async (_label, bountyOverrides) => {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser({ points: 10 })],
          localBounties: [makeBounty(bountyOverrides)],
        },
      });

      const result = await harness.lifecycle.createTree(PLANTER, {
        latitude: 40,
        longitude: 50,
        localBountyId: "bounty-1",
      });

      expect(result).toMatchObject({
        ok: false,
        failure: "bounty_not_eligible",
        status: 400,
      });
      expect(harness.stores.users.get(PLANTER.id)?.points).toBe(10);
      expect(harness.stores.trees.size).toBe(0);
      expect(harness.events.sent).toEqual([]);
      expect(harness.revalidatedPaths).toEqual([]);
    },
  );

  it("rejects insufficient points without emitting or revalidating", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 4 })] },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "insufficient_points",
      status: 400,
    });
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(4);
    expect(harness.stores.trees.size).toBe(0);
    expect(harness.events.sent).toEqual([]);
    expect(harness.events.attempted).toEqual([]);
    expect(harness.revalidatedPaths).toEqual([]);
  });
});

describe("TreeLifecycle.editTreeInfo", () => {
  it("enforces planter ownership, archivedAt: null, and editable statuses", async () => {
    const ownerHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser(), makeUser({ id: OUTSIDER.id, username: OUTSIDER.username })],
        trees: [makeTree()],
      },
    });

    expect(
      await ownerHarness.lifecycle.editTreeInfo(OUTSIDER, {
        treeId: "tree-1",
        additionalInfo: "Nope",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });
    expect(ownerHarness.events.sent).toEqual([]);

    const archivedHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ archivedAt: NOW })],
      },
    });
    expect(
      await archivedHarness.lifecycle.editTreeInfo(PLANTER, {
        treeId: "tree-1",
        additionalInfo: "Nope",
      }),
    ).toMatchObject({ ok: false, failure: "tree_not_editable", status: 409 });
    expect(archivedHarness.events.sent).toEqual([]);

    for (const status of [
      "VERIFYING",
      "VERIFIED",
      "PLANTERS_PAID",
      "VERIFIERS_PAID",
      "MATURED",
    ] as const) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status })],
        },
      });
      expect(
        await harness.lifecycle.editTreeInfo(PLANTER, {
          treeId: "tree-1",
          additionalInfo: "Nope",
        }),
      ).toMatchObject({
        ok: false,
        failure: "tree_not_editable",
        status: 409,
      });
      expect(harness.events.sent).toEqual([]);
    }
  });

  it("allows PLANTED and LISTED trees and returns not_found for missing trees", async () => {
    for (const status of ["PLANTED", "LISTED"] as const) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status })],
        },
      });
      const result = await harness.lifecycle.editTreeInfo(PLANTER, {
        treeId: "tree-1",
        additionalInfo: `Updated ${status}`,
      });
      expect(result).toEqual({ ok: true, treeId: "tree-1" });
      expect(harness.stores.trees.get("tree-1")?.additionalInfo).toBe(
        `Updated ${status}`,
      );
    }

    const missingHarness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser()] },
    });
    expect(
      await missingHarness.lifecycle.editTreeInfo(PLANTER, {
        treeId: "missing",
        additionalInfo: "x",
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
  });

  it("emits two distinct tree/info.updated event IDs for sequential edits with distinct updatedAt", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "LISTED" })],
      },
    });

    const firstAt = new Date(NOW.getTime());
    const secondAt = new Date(NOW.getTime() + 60_000);

    harness.setNow(firstAt);
    const first = await harness.lifecycle.editTreeInfo(PLANTER, {
      treeId: "tree-1",
      additionalInfo: "First edit",
    });
    expect(first).toEqual({ ok: true, treeId: "tree-1" });

    harness.setNow(secondAt);
    const second = await harness.lifecycle.editTreeInfo(PLANTER, {
      treeId: "tree-1",
      additionalInfo: "Second edit",
    });
    expect(second).toEqual({ ok: true, treeId: "tree-1" });

    const infoEvents = eventsNamed(harness.events.sent, "tree/info.updated");
    expect(infoEvents).toHaveLength(2);
    expect(infoEvents[0]?.id).toBe(
      buildTreeEventId.infoUpdated("tree-1", firstAt),
    );
    expect(infoEvents[1]?.id).toBe(
      buildTreeEventId.infoUpdated("tree-1", secondAt),
    );
    expect(infoEvents[0]?.id).not.toBe(infoEvents[1]?.id);
    expect(harness.stores.trees.get("tree-1")?.additionalInfo).toBe(
      "Second edit",
    );
    expect(harness.revalidatedPaths).toEqual(["/app", "/app"]);
  });
});

describe("TreeLifecycle.authorizeEvidenceUpload and addTreeEvidence", () => {
  it("authorizes editable planter-owned trees under the evidence cap and rejects others", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser(), makeUser({ id: OUTSIDER.id, username: OUTSIDER.username })],
        trees: [
          makeTree({ id: "tree-planted", planterId: PLANTER.id }),
          makeTree({ id: "tree-listed", planterId: PLANTER.id, status: "LISTED" }),
          makeTree({ id: "tree-capped", planterId: PLANTER.id, status: "LISTED" }),
          makeTree({
            id: "tree-archived",
            planterId: PLANTER.id,
            archivedAt: NOW,
          }),
          makeTree({
            id: "tree-verifying",
            planterId: PLANTER.id,
            status: "VERIFYING",
          }),
        ],
        media: [
          makeMedia({ id: "m1", url: "https://cdn.example.com/1.jpg", treeId: "tree-capped" }),
          makeMedia({ id: "m2", url: "https://cdn.example.com/2.jpg", treeId: "tree-capped" }),
        ],
      },
    });

    expect(
      await harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-planted"),
    ).toEqual({ ok: true, treeId: "tree-planted" });
    expect(
      await harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-listed"),
    ).toEqual({ ok: true, treeId: "tree-listed" });
    expect(
      await harness.lifecycle.authorizeEvidenceUpload(OUTSIDER, "tree-planted"),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });
    expect(
      await harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-capped"),
    ).toMatchObject({
      ok: false,
      failure: "max_evidence_reached",
      status: 409,
    });
    expect(
      await harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-archived"),
    ).toMatchObject({ ok: false, failure: "tree_not_editable", status: 409 });
    expect(
      await harness.lifecycle.authorizeEvidenceUpload(PLANTER, "tree-verifying"),
    ).toMatchObject({ ok: false, failure: "tree_not_editable", status: 409 });
    expect(
      await harness.lifecycle.authorizeEvidenceUpload(PLANTER, "missing"),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
  });

  it("adds evidence, transitions PLANTED -> LISTED, emits evidence.added, and revalidates", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "PLANTED" })],
      },
    });

    const result = await harness.lifecycle.addTreeEvidence(PLANTER, {
      treeId: "tree-1",
      url: "https://res.cloudinary.com/demo/image/upload/new-handle.jpg",
      type: "IMAGE",
      handle: "new-handle",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.treeId).toBe("tree-1");
    expect(harness.stores.trees.get("tree-1")?.status).toBe("LISTED");
    expect(harness.stores.media.get(result.evidenceId)).toMatchObject({
      treeId: "tree-1",
      url: "https://res.cloudinary.com/demo/image/upload/new-handle.jpg",
      type: "IMAGE",
      handle: "new-handle",
    });
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.evidenceAdded(result.evidenceId),
        name: "tree/evidence.added",
        data: { evidenceId: result.evidenceId },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("enforces archived status and the < 2 evidence cap on add", async () => {
    const archivedHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ archivedAt: NOW })],
      },
    });
    expect(
      await archivedHarness.lifecycle.addTreeEvidence(PLANTER, {
        treeId: "tree-1",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        type: "VIDEO",
      }),
    ).toMatchObject({ ok: false, failure: "tree_not_editable", status: 409 });
    expect(archivedHarness.stores.media.size).toBe(0);
    expect(archivedHarness.events.sent).toEqual([]);

    const cappedHarness = createTestTreeHarness({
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
    expect(
      await cappedHarness.lifecycle.addTreeEvidence(PLANTER, {
        treeId: "tree-1",
        url: "https://www.youtube.com/embed/dQw4w9WgXcQ",
        type: "VIDEO",
      }),
    ).toMatchObject({
      ok: false,
      failure: "max_evidence_reached",
      status: 409,
    });
    expect(cappedHarness.stores.media.size).toBe(2);
  });

  it("rejects invalid media with invalid_media before any DB write or delete event", async () => {
    const cases: Array<{
      label: string;
      input: {
        treeId: string;
        url: string;
        type: "IMAGE" | "VIDEO";
        handle?: string;
      };
    }> = [
      {
        label: "non-Cloudinary IMAGE",
        input: {
          treeId: "tree-1",
          url: "https://cdn.example.com/evidence.jpg",
          type: "IMAGE",
          handle: "evidence",
        },
      },
      {
        label: "wrong cloud name",
        input: {
          treeId: "tree-1",
          url: "https://res.cloudinary.com/other-cloud/image/upload/photo.jpg",
          type: "IMAGE",
          handle: "photo",
        },
      },
      {
        label: "mismatched handle",
        input: {
          treeId: "tree-1",
          url: "https://res.cloudinary.com/demo/image/upload/photo.jpg",
          type: "IMAGE",
          handle: "different",
        },
      },
      {
        label: "whitespace-padded handle",
        input: {
          treeId: "tree-1",
          url: "https://res.cloudinary.com/demo/image/upload/photo.jpg",
          type: "IMAGE",
          handle: " photo ",
        },
      },
      {
        label: "non-YouTube VIDEO",
        input: {
          treeId: "tree-1",
          url: "https://vimeo.com/123456",
          type: "VIDEO",
          handle: "video",
        },
      },
    ];

    for (const testCase of cases) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status: "PLANTED" })],
        },
      });

      const result = await harness.lifecycle.addTreeEvidence(
        PLANTER,
        testCase.input,
      );

      expect(result, testCase.label).toMatchObject({
        ok: false,
        failure: "invalid_media",
        status: 400,
      });
      expect(harness.stores.media.size, testCase.label).toBe(0);
      expect(harness.stores.trees.get("tree-1")?.status, testCase.label).toBe(
        "PLANTED",
      );
      expect(harness.events.sent, testCase.label).toEqual([]);
      expect(harness.revalidatedPaths, testCase.label).toEqual([]);
    }
  });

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
});

describe("TreeLifecycle.deleteTreeEvidence", () => {
  it("deletes media, transitions LISTED -> PLANTED when the last item is removed, and emits uploadthing media/file.delete for ufs.sh/f URLs", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "LISTED" })],
        media: [
          makeMedia({
            id: "media-ufs",
            url: "https://ufs.sh/f/abc123",
            handle: "abc123",
            treeId: "tree-1",
          }),
        ],
      },
    });

    const result = await harness.lifecycle.deleteTreeEvidence(PLANTER, {
      evidenceId: "media-ufs",
    });

    expect(result).toEqual({ ok: true, evidenceId: "media-ufs" });
    expect(harness.stores.media.has("media-ufs")).toBe(false);
    expect(harness.stores.trees.get("tree-1")?.status).toBe("PLANTED");
    expect(harness.events.sent).toEqual([
      {
        id: buildMediaDeleteEventId("uploadthing", "abc123", "evidence:media-ufs"),
        name: "media/file.delete",
        data: {
          provider: "uploadthing",
          handle: "abc123",
          resourceType: "image",
        },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("keeps LISTED status when evidence remains and emits cloudinary deletion otherwise", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "LISTED" })],
        media: [
          makeMedia({
            id: "media-cloud",
            url: "https://res.cloudinary.com/demo/image/upload/cloud-handle.jpg",
            handle: "cloud-handle",
            treeId: "tree-1",
          }),
          makeMedia({
            id: "media-other",
            url: "https://cdn.example.com/b.jpg",
            handle: null,
            treeId: "tree-1",
          }),
        ],
      },
    });

    const result = await harness.lifecycle.deleteTreeEvidence(PLANTER, {
      evidenceId: "media-cloud",
    });

    expect(result).toEqual({ ok: true, evidenceId: "media-cloud" });
    expect(harness.stores.trees.get("tree-1")?.status).toBe("LISTED");
    expect(harness.events.sent).toEqual([
      {
        id: buildMediaDeleteEventId(
          "cloudinary",
          "cloud-handle",
          "evidence:media-cloud",
        ),
        name: "media/file.delete",
        data: {
          provider: "cloudinary",
          handle: "cloud-handle",
          resourceType: "image",
        },
      },
    ]);
  });

  it("emits no deletion event for a spoofed ufs.sh substring in an unrelated URL", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "LISTED" })],
        media: [
          makeMedia({
            id: "media-spoof",
            url: "https://evil.com/?ufs.sh/f/abc",
            handle: "abc",
            treeId: "tree-1",
          }),
        ],
      },
    });

    const result = await harness.lifecycle.deleteTreeEvidence(PLANTER, {
      evidenceId: "media-spoof",
    });

    expect(result).toEqual({ ok: true, evidenceId: "media-spoof" });
    expect(harness.stores.media.has("media-spoof")).toBe(false);
    expect(harness.events.sent).toEqual([]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("does not emit file deletion when handle is null and still revalidates", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "LISTED" })],
        media: [
          makeMedia({
            id: "media-no-handle",
            url: "https://cdn.example.com/no-handle.jpg",
            handle: null,
            treeId: "tree-1",
          }),
        ],
      },
    });

    const result = await harness.lifecycle.deleteTreeEvidence(PLANTER, {
      evidenceId: "media-no-handle",
    });

    expect(result).toEqual({ ok: true, evidenceId: "media-no-handle" });
    expect(harness.events.sent).toEqual([]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("rejects archived and VERIFYING trees without deleting media or emitting", async () => {
    for (const treeOverrides of [
      { archivedAt: NOW, status: "LISTED" as const },
      { status: "VERIFYING" as const, archivedAt: null },
    ]) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser()],
          trees: [makeTree(treeOverrides)],
          media: [makeMedia({ id: "media-1", treeId: "tree-1" })],
        },
      });

      const result = await harness.lifecycle.deleteTreeEvidence(PLANTER, {
        evidenceId: "media-1",
      });

      expect(result).toMatchObject({
        ok: false,
        failure: "tree_not_editable",
        status: 409,
      });
      expect(harness.stores.media.has("media-1")).toBe(true);
      expect(harness.events.sent).toEqual([]);
    }
  });

  it("rejects non-planters and missing evidence", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({ id: OUTSIDER.id, username: OUTSIDER.username }),
        ],
        trees: [makeTree({ status: "LISTED" })],
        media: [makeMedia({ id: "media-1", treeId: "tree-1" })],
      },
    });

    expect(
      await harness.lifecycle.deleteTreeEvidence(OUTSIDER, {
        evidenceId: "media-1",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });
    expect(harness.stores.media.has("media-1")).toBe(true);

    expect(
      await harness.lifecycle.deleteTreeEvidence(PLANTER, {
        evidenceId: "missing-media",
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
  });
});

describe("TreeLifecycle.submitVerification", () => {
  it("debits 3 points atomically, records the verification, transitions to VERIFYING, and emits verification.added", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({ id: VERIFIER.id, username: VERIFIER.username, points: 10 }),
        ],
        trees: [makeTree({ status: "LISTED", code: CODE })],
      },
    });

    const result = await harness.lifecycle.submitVerification(VERIFIER, {
      treeId: "tree-1",
      code: SUFFIX,
      isAuthentic: true,
      additionalInfo: "Looks good",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.treeStatus).toBe("VERIFYING");

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === VERIFIER.id)?.points,
    ).toBe(7);
    expect(
      snapshot.verifications.find(
        (verification) => verification.id === result.verificationId,
      ),
    ).toMatchObject({
      treeId: "tree-1",
      verifierId: VERIFIER.id,
      treeIsAuthentic: true,
      additionalInfo: "Looks good",
      rewardClaimed: false,
    });
    expect(snapshot.trees.find((tree) => tree.id === "tree-1")?.status).toBe(
      "VERIFYING",
    );

    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.verificationAdded(result.verificationId),
        name: "tree/verification.added",
        data: { verificationId: result.verificationId },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("rejects 1-5 character suffixes with wrong_tree_code without debiting or emitting", async () => {
    for (const badCode of ["a", "ab", "abc", "4abc", "74abc", "6174abc"]) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [
            makeUser(),
            makeUser({
              id: VERIFIER.id,
              username: VERIFIER.username,
              points: 10,
            }),
          ],
          trees: [makeTree({ status: "LISTED", code: CODE })],
        },
      });

      const result = await harness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: badCode,
        isAuthentic: true,
      });

      expect(result, badCode).toMatchObject({
        ok: false,
        failure: "wrong_tree_code",
        status: 400,
      });
      expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(10);
      expect(harness.stores.verifications.size).toBe(0);
      expect(harness.events.sent).toEqual([]);
    }
  });

  it("accepts the trimmed case-insensitive full UUID and six-character suffix", async () => {
    for (const validCode of [CODE.toUpperCase(), `  ${SUFFIX.toUpperCase()}  `]) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [
            makeUser(),
            makeUser({
              id: VERIFIER.id,
              username: VERIFIER.username,
              points: 10,
            }),
          ],
          trees: [makeTree({ status: "LISTED", code: CODE })],
        },
      });
      const result = await harness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: validCode,
        isAuthentic: false,
      });
      expect(result.ok, validCode).toBe(true);
    }
  });

  it("rejects self-verification, duplicate verifier, archived trees, and closed trees", async () => {
    const selfHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 10 })],
        trees: [makeTree({ status: "LISTED", code: CODE })],
      },
    });
    expect(
      await selfHarness.lifecycle.submitVerification(PLANTER, {
        treeId: "tree-1",
        code: SUFFIX,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "self_verification", status: 403 });
    expect(selfHarness.stores.users.get(PLANTER.id)?.points).toBe(10);
    expect(selfHarness.events.sent).toEqual([]);

    const duplicateHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [makeTree({ status: "VERIFYING", code: CODE })],
        verifications: [
          makeVerification({
            treeId: "tree-1",
            verifierId: VERIFIER.id,
          }),
        ],
      },
    });
    expect(
      await duplicateHarness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: SUFFIX,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "already_verified", status: 409 });
    expect(duplicateHarness.stores.users.get(VERIFIER.id)?.points).toBe(10);

    const archivedHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [
          makeTree({ status: "LISTED", code: CODE, archivedAt: NOW }),
        ],
      },
    });
    expect(
      await archivedHarness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: SUFFIX,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
    expect(archivedHarness.stores.users.get(VERIFIER.id)?.points).toBe(10);

    for (const status of ["VERIFIED", "MATURED"] as const) {
      const closedHarness = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [
            makeUser(),
            makeUser({
              id: VERIFIER.id,
              username: VERIFIER.username,
              points: 10,
            }),
          ],
          trees: [makeTree({ status, code: CODE })],
        },
      });
      expect(
        await closedHarness.lifecycle.submitVerification(VERIFIER, {
          treeId: "tree-1",
          code: SUFFIX,
          isAuthentic: true,
        }),
      ).toMatchObject({
        ok: false,
        failure: "verification_closed",
        status: 409,
      });
      expect(closedHarness.events.sent).toEqual([]);
    }
  });

  it("rejects insufficient verifier points without debiting or emitting", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 2,
          }),
        ],
        trees: [makeTree({ status: "LISTED", code: CODE })],
      },
    });

    expect(
      await harness.lifecycle.submitVerification(VERIFIER, {
        treeId: "tree-1",
        code: SUFFIX,
        isAuthentic: true,
      }),
    ).toMatchObject({ ok: false, failure: "insufficient_points", status: 400 });
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(2);
    expect(harness.stores.verifications.size).toBe(0);
    expect(harness.events.sent).toEqual([]);
  });

  it("retries injected P2034 conflicts and applies the debit once", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [makeTree({ status: "LISTED", code: CODE })],
      },
    });

    harness.stores.failNextWithP2034();

    const result = await harness.lifecycle.submitVerification(VERIFIER, {
      treeId: "tree-1",
      code: SUFFIX,
      isAuthentic: true,
    });

    expect(result.ok).toBe(true);
    expect(harness.stores.stats).toEqual({
      p2034Injected: 1,
      p2034Retries: 1,
    });
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(7);
    expect(harness.stores.verifications.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("rolls back the debit and tree status when the optional verification Media.url is duplicated", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [makeTree({ status: "LISTED", code: CODE })],
        media: [
          makeMedia({
            id: "existing-media",
            url: "https://cdn.example.com/dup.jpg",
            treeId: "tree-1",
          }),
        ],
      },
    });

    const result = await harness.lifecycle.submitVerification(VERIFIER, {
      treeId: "tree-1",
      code: SUFFIX,
      isAuthentic: true,
      type: "IMAGE",
      url: "https://cdn.example.com/dup.jpg",
    });

    expect(result).toMatchObject({
      ok: false,
      failure: "duplicate_evidence",
      status: 409,
    });
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(10);
    expect(harness.stores.trees.get("tree-1")?.status).toBe("LISTED");
    expect(harness.stores.verifications.size).toBe(0);
    expect(harness.stores.media.size).toBe(1);
    expect(harness.events.sent).toEqual([]);
    expect(harness.revalidatedPaths).toEqual([]);
  });

  it("creates optional verification media and emits both added and completed events on quorum completion", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
          }),
        ],
        trees: [makeTree({ status: "VERIFYING", code: CODE })],
        verifications: [
          makeVerification({
            id: "verification-existing",
            treeId: "tree-1",
            verifierId: "verifier-0",
            treeIsAuthentic: true,
          }),
        ],
      },
    });

    const result = await harness.lifecycle.submitVerification(VERIFIER, {
      treeId: "tree-1",
      code: SUFFIX,
      isAuthentic: true,
      type: "IMAGE",
      url: "https://cdn.example.com/verification.jpg",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.treeStatus).toBe("VERIFIED");

    const tree = harness.stores.trees.get("tree-1");
    expect(tree).toMatchObject({
      status: "VERIFIED",
      isAuthentic: true,
      dateVerified: NOW,
    });
    expect(harness.stores.users.get(VERIFIER.id)?.points).toBe(7);

    const createdMedia = [...harness.stores.media.values()].find(
      (media) => media.url === "https://cdn.example.com/verification.jpg",
    );
    expect(createdMedia).toMatchObject({
      type: "IMAGE",
      treeVerificationId: result.verificationId,
      treeId: null,
    });

    expect(harness.events.sent.map((event) => event.name)).toEqual([
      "tree/verification.added",
      "tree/verification.completed",
    ]);
    expect(harness.events.sent[0]).toMatchObject({
      id: buildTreeEventId.verificationAdded(result.verificationId),
      data: { verificationId: result.verificationId },
    });
    expect(harness.events.sent[1]).toMatchObject({
      id: buildTreeEventId.verificationCompleted("tree-1"),
      data: { treeId: "tree-1" },
    });
  });
});

describe("TreePolicing.createTreeReport", () => {
  it("debits 1 policing point, persists PENDING report, emits enriched event, and revalidates", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: true,
            code: CODE,
          }),
        ],
      },
    });

    const result = await harness.policing.createTreeReport(OUTSIDER, {
      treeId: "tree-1",
      report: "The evidence does not match the location",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === OUTSIDER.id)?.policingPoints,
    ).toBe(1);
    expect(snapshot.reports).toEqual([
      expect.objectContaining({
        id: result.reportId,
        treeId: "tree-1",
        reporterId: OUTSIDER.id,
        report: "The evidence does not match the location",
        status: "PENDING",
        resolver: null,
      }),
    ]);

    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.treeReported(result.reportId),
        name: "tree/tree.reported",
        data: {
          treeId: "tree-1",
          report: "The evidence does not match the location",
          reporterId: OUTSIDER.id,
          reportId: result.reportId,
          reporterUsername: OUTSIDER.username,
          treeIsAuthentic: true,
        },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("evaluates eligibility against fresh in-memory state and rejects archived, non-MATURED, already-reported, role-denied, and 0-policing-point cases", async () => {
    const baseSeed = {
      users: [
        makeUser(),
        makeUser({
          id: OUTSIDER.id,
          username: OUTSIDER.username,
          points: 10,
          policingPoints: 2,
        }),
      ],
      trees: [
        makeTree({ status: "MATURED", isAuthentic: true, code: CODE }),
      ],
    };

    const archived = createTestTreeHarness({
      now: NOW,
      seed: {
        ...baseSeed,
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: true,
            code: CODE,
            archivedAt: NOW,
          }),
        ],
      },
    });
    expect(
      await archived.policing.createTreeReport(OUTSIDER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });

    const immature = createTestTreeHarness({
      now: NOW,
      seed: {
        ...baseSeed,
        trees: [makeTree({ status: "LISTED", isAuthentic: true, code: CODE })],
      },
    });
    expect(
      await immature.policing.createTreeReport(OUTSIDER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });

    const alreadyReported = createTestTreeHarness({
      now: NOW,
      seed: {
        ...baseSeed,
        reports: [makeReport({ treeId: "tree-1", reporterId: OUTSIDER.id })],
      },
    });
    expect(
      await alreadyReported.policing.createTreeReport(OUTSIDER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({
      ok: false,
      failure: "already_reported",
      status: 409,
    });

    const roleDenied = createTestTreeHarness({
      now: NOW,
      seed: baseSeed,
    });
    expect(
      await roleDenied.policing.createTreeReport(PLANTER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({ ok: false, failure: "forbidden", status: 403 });

    const noPoints = createTestTreeHarness({
      now: NOW,
      seed: baseSeed,
    });
    const outsider = noPoints.stores.users.get(OUTSIDER.id);
    expect(outsider).toBeDefined();
    noPoints.stores.users.set(OUTSIDER.id, {
      ...outsider!,
      policingPoints: 0,
    });
    expect(
      await noPoints.policing.createTreeReport(OUTSIDER, {
        treeId: "tree-1",
        report: "x",
      }),
    ).toMatchObject({
      ok: false,
      failure: "insufficient_policing_points",
      status: 400,
    });
    expect(noPoints.stores.users.get(OUTSIDER.id)?.policingPoints).toBe(0);
    expect(noPoints.events.sent).toEqual([]);
  });

  it("retries injected P2034 conflicts and debits/creates once", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser(),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({ status: "MATURED", isAuthentic: true, code: CODE }),
        ],
      },
    });

    harness.stores.failNextWithP2034();

    const result = await harness.policing.createTreeReport(OUTSIDER, {
      treeId: "tree-1",
      report: "Conflict retry",
    });

    expect(result.ok).toBe(true);
    expect(harness.stores.stats).toEqual({
      p2034Injected: 1,
      p2034Retries: 1,
    });
    expect(
      harness.stores.users.get(OUTSIDER.id)?.policingPoints,
    ).toBe(1);
    expect(harness.stores.reports.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });
});

describe("TreePolicing.resolveReport", () => {
  it("requires PENDING status and returns 409 report_not_pending on double resolution", async () => {
    const harness = createTestTreeHarness({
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
            status: "MATURED",
            isAuthentic: true,
            code: CODE,
          }),
        ],
        reports: [makeReport({ id: "report-1", treeId: "tree-1" })],
      },
    });

    const first = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "DECLINED",
      notes: "Report lacks merit",
    });
    expect(first).toEqual({ ok: true, reportId: "report-1" });

    const second = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Try again",
    });
    expect(second).toMatchObject({
      ok: false,
      failure: "report_not_pending",
      status: 409,
    });

    expect(harness.stores.reports.get("report-1")?.status).toBe("DECLINED");
    expect(harness.stores.trees.get("tree-1")?.archivedAt).toBeNull();
    expect(harness.stores.adminLogs.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("returns not_found for a missing report", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    expect(
      await harness.policing.resolveReport(ADMIN, {
        reportId: "missing",
        resolution: "DECLINED",
        notes: "x",
      }),
    ).toMatchObject({ ok: false, failure: "not_found", status: 404 });
  });

  it("handles DECLINED + REAL without point, tree, or bounty changes and logs the admin action", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: true,
            localBountyId: "bounty-1",
            rewardClaimed: true,
            code: CODE,
          }),
        ],
        localBounties: [makeBounty()],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER.id,
            treesPlanted: 2,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            treeId: "tree-1",
            verifierId: VERIFIER.id,
            treeIsAuthentic: true,
            rewardClaimed: true,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "DECLINED",
      notes: "Tree is real",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(snapshot.reports[0]).toMatchObject({
      id: "report-1",
      status: "DECLINED",
      resolver: ADMIN.username,
    });
    expect(snapshot.trees[0]).toMatchObject({
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
    });
    expect(snapshot.users.find((u) => u.id === PLANTER.id)).toMatchObject({
      points: 10,
      policingPoints: 1,
    });
    expect(snapshot.users.find((u) => u.id === OUTSIDER.id)).toMatchObject({
      points: 10,
      policingPoints: 1,
    });
    expect(snapshot.users.find((u) => u.id === VERIFIER.id)).toMatchObject({
      points: 10,
      policingPoints: 1,
    });
    expect(snapshot.participantRewards[0]).toMatchObject({
      userId: PLANTER.id,
      treesPlanted: 2,
      treesVerified: 0,
    });
    expect(snapshot.verifications[0]).toMatchObject({
      id: "verification-1",
      rewardClaimed: true,
    });
    expect(snapshot.adminLogs).toEqual([
      expect.objectContaining({
        action: "REPORT_RESOLUTION_report-1",
        reason: "Tree is real",
        admin: ADMIN.username,
      }),
    ]);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.reportResolved("report-1"),
        name: "tree/report.resolved",
        data: {
          reportId: "report-1",
          notes: "Tree is real",
          treeId: "tree-1",
          resolution: "DECLINED",
          resolver: ADMIN.username,
          treeWasAuthentic: true,
        },
      },
    ]);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("handles DECLINED + FAKE by archiving the tree with no point or bounty changes", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: false,
            code: CODE,
          }),
        ],
        reports: [
          makeReport({ id: "report-1", treeId: "tree-1", reporterId: OUTSIDER.id }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "DECLINED",
      notes: "Fake tree remains archived",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });
    expect(harness.stores.trees.get("tree-1")).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
    });
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(10);
    expect(harness.events.sent[0]).toMatchObject({
      name: "tree/report.resolved",
      data: { treeWasAuthentic: false, resolution: "DECLINED" },
    });
  });

  it("handles AGREED + FAKE by restoring the tree, rewarding true verifiers, clamping balances, guarding bounties, and setting rewardClaimed flags", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 0, policingPoints: 0 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-true",
            username: "verifier-true",
            points: 12,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false",
            username: "verifier-false",
            points: 2,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-claimed",
            username: "verifier-claimed",
            points: 5,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-missing",
            username: "verifier-missing",
            points: 0,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: false,
            localBountyId: "bounty-1",
            rewardClaimed: false,
            code: CODE,
          }),
        ],
        localBounties: [makeBounty()],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER.id,
            treesPlanted: 1,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-true",
            userId: "verifier-true",
            treesVerified: 0,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-false",
            userId: "verifier-false",
            treesVerified: 1,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-claimed",
            userId: "verifier-claimed",
            treesVerified: 3,
            isClaimed: true,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-true",
            treeId: "tree-1",
            verifierId: "verifier-true",
            treeIsAuthentic: true,
            rewardClaimed: false,
          }),
          makeVerification({
            id: "verification-false",
            treeId: "tree-1",
            verifierId: "verifier-false",
            treeIsAuthentic: false,
            rewardClaimed: true,
          }),
          makeVerification({
            id: "verification-claimed",
            treeId: "tree-1",
            verifierId: "verifier-claimed",
            treeIsAuthentic: false,
            rewardClaimed: true,
          }),
          makeVerification({
            id: "verification-missing",
            treeId: "tree-1",
            verifierId: "verifier-missing",
            treeIsAuthentic: false,
            rewardClaimed: true,
          }),
        ],
        reports: [
          makeReport({ id: "report-1", treeId: "tree-1", reporterId: PLANTER.id }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Planter contest upheld",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(snapshot.reports[0]).toMatchObject({
      status: "AGREED",
      resolver: ADMIN.username,
    });
    expect(snapshot.trees[0]).toMatchObject({
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
    });

    const usersById = Object.fromEntries(
      snapshot.users.map((user) => [user.id, user]),
    );
    expect(usersById[PLANTER.id]).toMatchObject({
      points: PLANTER_ECOSYSTEM_REWARD,
      policingPoints: MIN_POLICING_POINTS,
    });
    expect(usersById[OUTSIDER.id]).toMatchObject({
      points: 10,
      policingPoints: 1,
    });
    expect(usersById["verifier-true"]).toMatchObject({
      points: 12 + VERIFIER_ECOSYSTEM_REWARD,
      policingPoints: 1,
    });
    expect(usersById["verifier-false"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById["verifier-claimed"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById["verifier-missing"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });

    const verificationsById = Object.fromEntries(
      snapshot.verifications.map((verification) => [
        verification.id,
        verification,
      ]),
    );
    expect(verificationsById["verification-true"].rewardClaimed).toBe(true);
    expect(verificationsById["verification-false"].rewardClaimed).toBe(false);
    expect(verificationsById["verification-claimed"].rewardClaimed).toBe(false);
    expect(verificationsById["verification-missing"].rewardClaimed).toBe(false);

    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]).toMatchObject({
      treesPlanted: 2,
      treesVerified: 0,
      isClaimed: false,
    });
    expect(rewardsById["reward-true"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 1,
      isClaimed: false,
    });
    expect(rewardsById["reward-false"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 0,
      isClaimed: false,
    });
    expect(rewardsById["reward-claimed"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 3,
      isClaimed: true,
    });
    expect(snapshot.participantRewards).toHaveLength(4);

    expect(snapshot.adminLogs).toHaveLength(1);
    expect(snapshot.adminLogs[0]).toMatchObject({
      action: "REPORT_RESOLUTION_report-1",
      reason: "Planter contest upheld",
      admin: ADMIN.username,
    });

    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.reportResolved("report-1"),
        name: "tree/report.resolved",
        data: {
          reportId: "report-1",
          notes: "Planter contest upheld",
          treeId: "tree-1",
          resolution: "AGREED",
          resolver: ADMIN.username,
          treeWasAuthentic: false,
        },
      },
    ]);
  });

  it("handles AGREED + REAL by archiving, rewarding reporter, clamping penalties, guarding missing/claimed bounties, and flipping verifier flags", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-true",
            username: "verifier-true",
            points: 5,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-true-claimed",
            username: "verifier-true-claimed",
            points: 4,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false",
            username: "verifier-false",
            points: 4,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false-missing",
            username: "verifier-false-missing",
            points: 1,
            policingPoints: 1,
          }),
          makeUser({
            id: "verifier-false-claimed",
            username: "verifier-false-claimed",
            points: 1,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: true,
            localBountyId: "bounty-1",
            rewardClaimed: true,
            code: CODE,
          }),
        ],
        localBounties: [makeBounty()],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER.id,
            treesPlanted: 1,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-true",
            userId: "verifier-true",
            treesVerified: 1,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-true-claimed",
            userId: "verifier-true-claimed",
            treesVerified: 3,
            isClaimed: true,
          }),
          makeReward({
            id: "reward-false",
            userId: "verifier-false",
            treesVerified: 2,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-false-claimed",
            userId: "verifier-false-claimed",
            treesVerified: 4,
            isClaimed: true,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-true",
            treeId: "tree-1",
            verifierId: "verifier-true",
            treeIsAuthentic: true,
            rewardClaimed: true,
          }),
          makeVerification({
            id: "verification-true-claimed",
            treeId: "tree-1",
            verifierId: "verifier-true-claimed",
            treeIsAuthentic: true,
            rewardClaimed: true,
          }),
          makeVerification({
            id: "verification-false",
            treeId: "tree-1",
            verifierId: "verifier-false",
            treeIsAuthentic: false,
            rewardClaimed: false,
          }),
          makeVerification({
            id: "verification-false-missing",
            treeId: "tree-1",
            verifierId: "verifier-false-missing",
            treeIsAuthentic: false,
            rewardClaimed: false,
          }),
          makeVerification({
            id: "verification-false-claimed",
            treeId: "tree-1",
            verifierId: "verifier-false-claimed",
            treeIsAuthentic: false,
            rewardClaimed: false,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Outsider report confirmed",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });

    const snapshot = harness.stores.snapshot();
    expect(snapshot.trees[0]).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });

    const usersById = Object.fromEntries(
      snapshot.users.map((user) => [user.id, user]),
    );
    expect(usersById[PLANTER.id]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById[OUTSIDER.id]).toMatchObject({
      points: 10,
      policingPoints: 1 + POLICING_REWARDS,
    });
    expect(usersById["verifier-true"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById["verifier-true-claimed"]).toMatchObject({
      points: 0,
      policingPoints: 1,
    });
    expect(usersById["verifier-false"]).toMatchObject({
      points: 4 + VERIFIER_ECOSYSTEM_REWARD,
      policingPoints: 1,
    });
    expect(usersById["verifier-false-missing"]).toMatchObject({
      points: 1 + VERIFIER_ECOSYSTEM_REWARD,
      policingPoints: 1,
    });
    expect(usersById["verifier-false-claimed"]).toMatchObject({
      points: 1 + VERIFIER_ECOSYSTEM_REWARD,
      policingPoints: 1,
    });

    const verificationsById = Object.fromEntries(
      snapshot.verifications.map((verification) => [
        verification.id,
        verification,
      ]),
    );
    expect(verificationsById["verification-true"].rewardClaimed).toBe(false);
    expect(
      verificationsById["verification-true-claimed"].rewardClaimed,
    ).toBe(false);
    expect(verificationsById["verification-false"].rewardClaimed).toBe(true);
    expect(
      verificationsById["verification-false-missing"].rewardClaimed,
    ).toBe(true);
    expect(
      verificationsById["verification-false-claimed"].rewardClaimed,
    ).toBe(true);

    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]).toMatchObject({
      treesPlanted: 0,
      treesVerified: 0,
    });
    expect(rewardsById["reward-true"]).toMatchObject({
      treesVerified: 0,
    });
    expect(rewardsById["reward-true-claimed"]).toMatchObject({
      treesVerified: 3,
    });
    expect(rewardsById["reward-false"]).toMatchObject({
      treesVerified: 3,
    });
    expect(rewardsById["reward-false-claimed"]).toMatchObject({
      treesVerified: 4,
      isClaimed: true,
    });

    const missingReward = snapshot.participantRewards.find(
      (reward) => reward.userId === "verifier-false-missing",
    );
    expect(missingReward).toMatchObject({
      localBountyId: "bounty-1",
      treesPlanted: 0,
      treesVerified: 1,
      isClaimed: false,
    });

    expect(snapshot.adminLogs[0]).toMatchObject({
      action: "REPORT_RESOLUTION_report-1",
      reason: "Outsider report confirmed",
      admin: ADMIN.username,
    });

    expect(harness.events.sent[0]).toMatchObject({
      id: buildTreeEventId.reportResolved("report-1"),
      name: "tree/report.resolved",
      data: {
        treeWasAuthentic: true,
        resolution: "AGREED",
      },
    });
  });

  it("retries injected P2034 conflicts and applies resolution exactly once", async () => {
    const harness = createTestTreeHarness({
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
          makeTree({ status: "MATURED", isAuthentic: true, code: CODE }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
          }),
        ],
      },
    });

    harness.stores.failNextWithP2034();

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Retry resolution",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });
    expect(harness.stores.stats).toEqual({
      p2034Injected: 1,
      p2034Retries: 1,
    });
    expect(harness.stores.users.get(PLANTER.id)?.points).toBe(0);
    expect(
      harness.stores.users.get(OUTSIDER.id)?.policingPoints,
    ).toBe(2 + POLICING_REWARDS);
    expect(harness.stores.adminLogs.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("clamps negative legacy bounty counts to zero when incrementing", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 0, policingPoints: 0 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: false,
            localBountyId: "bounty-1",
            rewardClaimed: false,
            code: CODE,
          }),
        ],
        localBounties: [makeBounty()],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER.id,
            treesPlanted: -2,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-verifier",
            userId: VERIFIER.id,
            treesVerified: -1,
            isClaimed: false,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-true",
            treeId: "tree-1",
            verifierId: VERIFIER.id,
            treeIsAuthentic: true,
            rewardClaimed: false,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: PLANTER.id,
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Planter contest upheld",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });
    const snapshot = harness.stores.snapshot();
    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]?.treesPlanted).toBe(0);
    expect(rewardsById["reward-verifier"]?.treesVerified).toBe(0);
  });

  it("repairs negative legacy bounty counts to zero when decrementing", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ points: 10, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER.id,
            username: OUTSIDER.username,
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: VERIFIER.id,
            username: VERIFIER.username,
            points: 10,
            policingPoints: 1,
          }),
        ],
        trees: [
          makeTree({
            status: "MATURED",
            isAuthentic: true,
            localBountyId: "bounty-1",
            rewardClaimed: true,
            code: CODE,
          }),
        ],
        localBounties: [makeBounty()],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER.id,
            treesPlanted: -2,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-verifier",
            userId: VERIFIER.id,
            treesVerified: -1,
            isClaimed: false,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-true",
            treeId: "tree-1",
            verifierId: VERIFIER.id,
            treeIsAuthentic: true,
            rewardClaimed: true,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER.id,
          }),
        ],
      },
    });

    const result = await harness.policing.resolveReport(ADMIN, {
      reportId: "report-1",
      resolution: "AGREED",
      notes: "Outsider report confirmed",
    });

    expect(result).toEqual({ ok: true, reportId: "report-1" });
    const snapshot = harness.stores.snapshot();
    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]?.treesPlanted).toBe(0);
    expect(rewardsById["reward-verifier"]?.treesVerified).toBe(0);
  });
});

describe("error handling", () => {
  it("invokes onEventError and still returns ok when post-commit event emission fails", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 10 })] },
    });
    const error = new Error("event stream down");
    harness.events.failNext(error);

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });

    expect(result.ok).toBe(true);
    expect(harness.eventErrors).toEqual([
      { error, eventName: "tree/tree.planted" },
    ]);
    expect(harness.stores.trees.size).toBe(1);
    expect(harness.revalidatedPaths).toEqual(["/app"]);
  });

  it("invokes onEventError and still returns ok when revalidateApp fails", async () => {
    const onEventError = vi.fn();
    const revalidateError = new Error("revalidate failed");
    const harness = createTestTreeHarness({
      now: NOW,
      seed: { users: [makeUser({ points: 10 })] },
      onEventError,
      revalidateApp: async () => {
        throw revalidateError;
      },
    });

    const result = await harness.lifecycle.createTree(PLANTER, {
      latitude: 1,
      longitude: 2,
    });

    expect(result.ok).toBe(true);
    expect(onEventError).toHaveBeenCalledWith(
      revalidateError,
      "tree/tree.planted",
    );
    expect(harness.eventErrors).toEqual([
      { error: revalidateError, eventName: "tree/tree.planted" },
    ]);
    expect(harness.stores.trees.size).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("maps thrown store failures to provider_unavailable 503 retryable", async () => {
    const stores = createInMemoryTreeStores();
    const events = createRecordingTreeEvents();
    const config = { appUrl: "https://app.example.test", siteName: "MitiMara" };
    const failingDeps: TreeDeps = {
      stores: {
        ...stores.ports,
        lifecycle: {
          ...stores.ports.lifecycle,
          createTree: async () => {
            throw new Error("database down");
          },
        },
        policing: {
          ...stores.ports.policing,
          resolveReport: async () => {
            throw new Error("database down");
          },
        },
      },
      events,
      config,
      media: createTestMediaHarness({ config: { cloudinaryCloudName: "demo" } })
        .storage,
      now: () => NOW,
    };

    const lifecycle = createTreeLifecycle(failingDeps);
    const policing = createTreePolicing(failingDeps);

    expect(
      await lifecycle.createTree(PLANTER, { latitude: 1, longitude: 2 }),
    ).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
    });
    expect(
      await policing.resolveReport(ADMIN, {
        reportId: "report-1",
        resolution: "DECLINED",
        notes: "x",
      }),
    ).toMatchObject({
      ok: false,
      failure: "provider_unavailable",
      status: 503,
      retryable: true,
    });
  });
});

describe("test harness primitives", () => {
  it("recording events dedups by id and supports failNext", async () => {
    const events = createRecordingTreeEvents();
    const event: TreeEvent = {
      id: "tree/tree.planted:tree-1",
      name: "tree/tree.planted",
      data: { treeId: "tree-1" },
    };
    const error = new Error("nope");

    events.failNext(error);
    await expect(events.send(event)).rejects.toBe(error);
    expect(events.sent).toEqual([]);
    expect(events.attempted).toEqual([event]);

    await events.send(event);
    await events.send(event);
    expect(events.sent).toEqual([event]);
    expect(events.attempted).toHaveLength(3);
  });

  it("simulated step port memoizes run/emit and supports failAt crash injection", async () => {
    const events = createRecordingTreeEvents();
    const steps = createSimulatedTreeStepPort({
      events,
      failAt: "send-tree",
    });
    let runs = 0;
    const result = await steps.run("compute", async () => {
      runs += 1;
      return { treeId: "tree-1" };
    });
    expect(result).toEqual({ treeId: "tree-1" });
    expect(runs).toBe(1);
    expect(steps.runCounts.compute).toBe(1);

    await expect(
      steps.run("compute", async () => {
        runs += 1;
        return { treeId: "tree-1" };
      }),
    ).resolves.toEqual({ treeId: "tree-1" });
    expect(runs).toBe(1);

    const event: TreeEvent = {
      id: buildTreeEventId.tgTreePlanted("tree-1"),
      name: "notifications/telegram.post",
      data: { message: "hi", type: "BROADCAST" },
    };
    await expect(steps.emit("send-tree", event)).rejects.toBeInstanceOf(
      SimulatedTreeStepCrash,
    );
    expect(steps.lastCrashStep).toBe("send-tree");
    expect(steps.runCounts.compute).toBe(1);

    await steps.emit("send-tree", event);
    expect(events.sent).toEqual([event]);
    expect(steps.emitCounts["send-tree"]).toBe(1);
  });
});
