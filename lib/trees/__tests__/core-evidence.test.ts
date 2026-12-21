
import { describe, expect, it } from "vitest";

import { buildTreeEventId } from "@/lib/trees/rules";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  NOW,
  OUTSIDER,
  PLANTER,
  makeMedia,
  makeTree,
  makeUser,
} from "./fixtures";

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
});
