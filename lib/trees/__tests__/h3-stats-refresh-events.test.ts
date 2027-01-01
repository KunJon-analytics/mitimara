import { subMonths } from "date-fns";
import { describe, expect, it } from "vitest";

import { MONTHS_BEFORE_TREES_ARCHIVE } from "@/config/rules";
import { createTestMediaHarness } from "@/lib/media/testing";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";

import {
  NOW,
  PLANTER,
  makeMedia,
  makeMilestone,
  makeTree,
  makeUser,
} from "./fixtures";

const CODE = "123e4567-e89b-12d3-a456-426614174abc";
const PHASH = "000000000000007f";

describe("H3 cell stats refresh event emissions", () => {
  it("emits h3/cell-stats.refresh after an AI screening transition", async () => {
    const mediaHarness = createTestMediaHarness({
      now: NOW,
      config: { cloudinaryCloudName: "demo" },
    });
    mediaHarness.cloudinaryInspector.setDefaultInspection({
      publicId: "handle-1",
      phash: PHASH,
      imageMetadata: {},
    });
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 10 })],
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
            phash: PHASH,
            exifStatus: "STRIPPED",
          },
        ],
      },
      media: mediaHarness.storage,
      visionScreener: {
        checkVerifierContinuity: async () => ({ ok: true, matched: true }),
        async screenMilestone() {
          return {
            verdict: "PASS",
            routeTo: "OPEN_LOCAL",
            confidence: 0.9,
            summary: "Sapling visible",
          };
        },
      },
    });
    const steps = createSimulatedTreeStepPort();

    const result = await harness.workers.screenMilestone(
      "milestone-1",
      steps,
    );
    expect(result).toEqual({ outcome: "open_local" });
    const refreshEvents = steps.emitted.filter(
      (event) => event.name === "h3/cell-stats.refresh",
    );
    expect(refreshEvents).toHaveLength(1);
    expect(refreshEvents[0]).toMatchObject({
      name: "h3/cell-stats.refresh",
      data: { treeId: "tree-1" },
    });
  });

  it("emits h3/cell-stats.refresh after contesting an AI rejection", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({
            id: PLANTER.id,
            username: PLANTER.username,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            planterId: PLANTER.id,
            status: "PLANTED",
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            status: "AI_REJECTED",
            rejectedAt: NOW,
            updatedAt: NOW,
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
      },
    });

    const result = await harness.lifecycle.contestAiRejection(PLANTER, {
      milestoneId: "milestone-1",
      reason: "Sapling is clearly visible behind the fence",
    });
    expect(result).toEqual({ ok: true, milestoneId: "milestone-1" });

    const refreshEvents = harness.events.sent.filter(
      (event) => event.name === "h3/cell-stats.refresh",
    );
    expect(refreshEvents).toHaveLength(1);
    expect(refreshEvents[0]).toMatchObject({
      name: "h3/cell-stats.refresh",
      data: { treeId: "tree-1" },
    });
    expect(refreshEvents[0]?.id).toContain("milestone-1");
  });

  it("emits a reconciliation refresh event after archiving outdated trees", async () => {
    const cutoff = subMonths(NOW, MONTHS_BEFORE_TREES_ARCHIVE);
    const old = new Date(cutoff.getTime() - 24 * 60 * 60 * 1000);
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({ id: "old-tree", status: "PLANTED", updatedAt: old }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort();

    const result = await harness.workers.archiveOutdated(steps);
    expect(result).toEqual({ archivedCount: 1 });
    const refreshEvents = steps.emitted.filter(
      (event) => event.name === "h3/cell-stats.refresh",
    );
    expect(refreshEvents).toHaveLength(1);
    expect(refreshEvents[0]?.data).toEqual({});
  });
});
