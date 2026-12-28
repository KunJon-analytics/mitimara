
import { describe, expect, it } from "vitest";

import { buildMediaDeleteEventId } from "@/lib/media/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  NOW,
  OUTSIDER,
  PLANTER,
  daysFromNow,
  makeJuryAssignment,
  makeMedia,
  makeMilestone,
  makeMilestoneVerification,
  makeTree,
  makeUser,
} from "./fixtures";

type Seed = NonNullable<
  Parameters<typeof createTestTreeHarness>[0]
>["seed"];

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

  it("retracts linked v2 milestone evidence, reopens the milestone, preserves aiReuploadUsed, and flips LISTED → PLANTED", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "LISTED" })],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            status: "AI_SCREENING",
            openedLocalAt: NOW,
            aiVerdict: "REJECT",
            aiConfidence: 0.92,
            aiSummary: "Looks off",
            aiRawSignals: { foo: "bar" },
            aiReuploadUsed: true,
          }),
        ],
        media: [
          makeMedia({
            id: "media-1",
            treeId: "tree-1",
            milestoneId: "milestone-1",
            type: "IMAGE",
          }),
        ],
      },
    });

    const result = await harness.lifecycle.deleteTreeEvidence(PLANTER, {
      evidenceId: "media-1",
    });

    expect(result).toEqual({ ok: true, evidenceId: "media-1" });
    expect(harness.stores.media.has("media-1")).toBe(false);
    expect(harness.stores.milestones.get("milestone-1")).toMatchObject({
      status: "AWAITING_EVIDENCE",
      openedLocalAt: null,
      aiVerdict: null,
      aiConfidence: null,
      aiSummary: null,
      aiRawSignals: null,
      aiReuploadUsed: true,
      updatedAt: NOW,
    });
    expect(harness.stores.trees.get("tree-1")?.status).toBe("PLANTED");
  });

  it("blocks linked v2 evidence deletion for AI_REJECTED/OPEN_JURY milestones, votes, active jury leases, expired windows, and FLAGGED trees", async () => {
    const cases: Array<{
      label: string;
      failure: "milestone_not_editable" | "tree_not_editable";
      seed: Seed;
    }> = [
      {
        label: "AI_REJECTED milestone",
        failure: "milestone_not_editable",
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status: "PLANTED" })],
          milestones: [makeMilestone({ status: "AI_REJECTED" })],
          media: [
            makeMedia({
              id: "media-1",
              treeId: "tree-1",
              milestoneId: "milestone-1",
              type: "IMAGE",
            }),
          ],
        },
      },
      {
        label: "OPEN_JURY milestone",
        failure: "milestone_not_editable",
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status: "LISTED" })],
          milestones: [makeMilestone({ status: "OPEN_JURY" })],
          media: [
            makeMedia({
              id: "media-1",
              treeId: "tree-1",
              milestoneId: "milestone-1",
              type: "IMAGE",
            }),
          ],
        },
      },
      {
        label: "existing vote",
        failure: "milestone_not_editable",
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status: "LISTED" })],
          milestones: [makeMilestone({ status: "OPEN_LOCAL" })],
          milestoneVerifications: [makeMilestoneVerification()],
          media: [
            makeMedia({
              id: "media-1",
              treeId: "tree-1",
              milestoneId: "milestone-1",
              type: "IMAGE",
            }),
          ],
        },
      },
      {
        label: "active jury assignment",
        failure: "milestone_not_editable",
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status: "LISTED" })],
          milestones: [makeMilestone({ status: "OPEN_LOCAL" })],
          juryAssignments: [
            makeJuryAssignment({
              milestoneId: "milestone-1",
              status: "ASSIGNED",
              expiresAt: daysFromNow(0.01),
            }),
          ],
          media: [
            makeMedia({
              id: "media-1",
              treeId: "tree-1",
              milestoneId: "milestone-1",
              type: "IMAGE",
            }),
          ],
        },
      },
      {
        label: "expired milestone window",
        failure: "milestone_not_editable",
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status: "ESTABLISHED", isAuthentic: true })],
          milestones: [
            makeMilestone({
              stage: "SURVIVAL_90D",
              status: "AWAITING_EVIDENCE",
              windowOpensAt: daysFromNow(-10),
              windowClosesAt: daysFromNow(-1),
            }),
          ],
          media: [
            makeMedia({
              id: "media-1",
              treeId: "tree-1",
              milestoneId: "milestone-1",
              type: "IMAGE",
            }),
          ],
        },
      },
      {
        label: "FLAGGED v2 tree",
        failure: "tree_not_editable",
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status: "FLAGGED" })],
          milestones: [
            makeMilestone({
              stage: "SURVIVAL_90D",
              status: "AWAITING_EVIDENCE",
            }),
          ],
          media: [
            makeMedia({
              id: "media-1",
              treeId: "tree-1",
              milestoneId: "milestone-1",
              type: "IMAGE",
            }),
          ],
        },
      },
    ];

    for (const testCase of cases) {
      const harness = createTestTreeHarness({
        now: NOW,
        seed: testCase.seed,
      });
      const result = await harness.lifecycle.deleteTreeEvidence(PLANTER, {
        evidenceId: "media-1",
      });
      expect(result, testCase.label).toMatchObject({
        ok: false,
        failure: testCase.failure,
        status: 409,
      });
      expect(harness.stores.media.has("media-1"), testCase.label).toBe(true);
    }
  });

  it("deletes unlinked v2 VIDEO evidence without flipping LISTED → PLANTED and blocks it after jury escalation or votes", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser()],
        trees: [makeTree({ status: "LISTED" })],
        milestones: [makeMilestone()],
        media: [
          makeMedia({
            id: "media-video",
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            type: "VIDEO",
            handle: null,
            treeId: "tree-1",
            milestoneId: null,
          }),
        ],
      },
    });

    expect(
      await harness.lifecycle.deleteTreeEvidence(PLANTER, {
        evidenceId: "media-video",
      }),
    ).toEqual({ ok: true, evidenceId: "media-video" });
    expect(harness.stores.media.has("media-video")).toBe(false);
    expect(harness.stores.trees.get("tree-1")?.status).toBe("LISTED");
    expect(harness.stores.milestones.get("milestone-1")?.status).toBe(
      "AWAITING_EVIDENCE",
    );

    for (const overrides of [
      {
        milestones: [makeMilestone({ status: "OPEN_JURY" })],
        milestoneVerifications: [],
      },
      {
        milestones: [makeMilestone()],
        milestoneVerifications: [makeMilestoneVerification()],
      },
    ]) {
      const blocked = createTestTreeHarness({
        now: NOW,
        seed: {
          users: [makeUser()],
          trees: [makeTree({ status: "LISTED" })],
          media: [
            makeMedia({
              id: "media-video",
              url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
              type: "VIDEO",
              handle: null,
              treeId: "tree-1",
              milestoneId: null,
            }),
          ],
          ...overrides,
        },
      });
      expect(
        await blocked.lifecycle.deleteTreeEvidence(PLANTER, {
          evidenceId: "media-video",
        }),
      ).toMatchObject({
        ok: false,
        failure: "tree_not_editable",
        status: 409,
      });
      expect(blocked.stores.media.has("media-video")).toBe(true);
    }
  });
});
