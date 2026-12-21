
import { describe, expect, it } from "vitest";

import {
  buildTreeEventId,
  formatEvidenceAddedNotice,
  formatTreeInfoUpdatedNotice,
  formatTreePlantedNotice,
} from "@/lib/trees/rules";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import { treeStepId } from "@/lib/trees/workers";

import {
  NOW,
  PLANTER_ID,
  makeMedia,
  makeTree,
  makeUser,
} from "./fixtures";

describe("TreeWorkers simple notifications", () => {
  it("notifyTreePlanted emits the formatted Telegram message and returns sent true", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ id: PLANTER_ID, username: "planter" })],
        trees: [
          makeTree({
            id: "tree-1",
            planterId: PLANTER_ID,
            latitude: 4.5,
            longitude: 5.5,
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyTreePlanted("tree-1", steps);

    expect(result).toEqual({ sent: true });
    expect(steps.runCounts[treeStepId.treePlanted.load("tree-1")]).toBe(1);
    expect(steps.emitCounts[treeStepId.treePlanted.notice("tree-1")]).toBe(1);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgTreePlanted("tree-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatTreePlantedNotice(
            {
              planterUsername: "planter",
              latitude: 4.5,
              longitude: 5.5,
            },
            harness.config,
          ),
          type: "BROADCAST",
        },
      },
    ]);
  });

  it("notifyTreePlanted returns sent false on a missing tree", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyTreePlanted(
      "missing-tree",
      steps,
    );

    expect(result).toEqual({ sent: false });
    expect(harness.events.sent).toEqual([]);
  });

  it("notifyTreeInfoUpdated emits a timestamp-keyed Telegram message and returns sent true", async () => {
    const updatedAt = new Date("2026-12-20T08:30:00.000Z");
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ id: PLANTER_ID, username: "planter" })],
        trees: [
          makeTree({
            id: "tree-1",
            planterId: PLANTER_ID,
            additionalInfo: "Now with more leaves",
            updatedAt,
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyTreeInfoUpdated(
      "tree-1",
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(steps.runCounts[treeStepId.treeInfoUpdated.load("tree-1")]).toBe(1);
    expect(steps.emitCounts[treeStepId.treeInfoUpdated.notice("tree-1")]).toBe(
      1,
    );
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgTreeInfoUpdated("tree-1", updatedAt),
        name: "notifications/telegram.post",
        data: {
          message: formatTreeInfoUpdatedNotice(
            {
              planterUsername: "planter",
              additionalInfo: "Now with more leaves",
            },
            harness.config,
          ),
          type: "BROADCAST",
        },
      },
    ]);
  });

  it("notifyTreeInfoUpdated returns sent false on a missing tree", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyTreeInfoUpdated(
      "missing-tree",
      steps,
    );

    expect(result).toEqual({ sent: false });
    expect(harness.events.sent).toEqual([]);
  });

  it("notifyEvidenceAdded emits the formatted Telegram message and returns sent true", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ id: PLANTER_ID, username: "planter" })],
        trees: [makeTree({ id: "tree-1", planterId: PLANTER_ID })],
        media: [
          makeMedia({
            id: "media-1",
            treeId: "tree-1",
            url: "https://cdn.example.com/tree.png",
            type: "IMAGE",
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyEvidenceAdded(
      "media-1",
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(steps.runCounts[treeStepId.evidenceAdded.load("media-1")]).toBe(1);
    expect(steps.emitCounts[treeStepId.evidenceAdded.notice("media-1")]).toBe(
      1,
    );
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgEvidenceAdded("media-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatEvidenceAddedNotice(
            {
              type: "IMAGE",
              url: "https://cdn.example.com/tree.png",
              planterUsername: "planter",
            },
            harness.config,
          ),
          type: "BROADCAST",
        },
      },
    ]);
  });

  it("notifyEvidenceAdded returns sent false on missing evidence", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyEvidenceAdded(
      "missing-evidence",
      steps,
    );

    expect(result).toEqual({ sent: false });
    expect(harness.events.sent).toEqual([]);
  });
});
