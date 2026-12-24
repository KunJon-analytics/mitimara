
import { describe, expect, it } from "vitest";

import { buildMediaDeleteEventId } from "@/lib/media/rules";
import {
  createTestTreeHarness,
  type InMemoryTreeStoreSeed,
} from "@/lib/trees/testing";
import type { TreeCaller } from "@/lib/trees/types";

import {
  NOW,
  OUTSIDER,
  PLANTER,
  eventsNamed,
  makeMedia,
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
