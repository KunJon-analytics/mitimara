
import { describe, expect, it } from "vitest";

import {
  buildTreeEventId,
  formatVerificationAddedNotice,
} from "@/lib/trees/rules";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import { treeStepId } from "@/lib/trees/workers";

import {
  NOW,
  PLANTER_ID,
  VERIFIER_ID,
  makeTree,
  makeUser,
  makeVerification,
} from "./fixtures";

describe("TreeWorkers.notifyVerificationAdded", () => {
  it("still sends the Telegram broadcast after the tree already progressed to MATURED, without emitting tree/verification.completed", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter" }),
          makeUser({ id: VERIFIER_ID, username: "verifier" }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: true,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            verifierId: VERIFIER_ID,
            treeIsAuthentic: true,
            additionalInfo: "Looks healthy",
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyVerificationAdded(
      "verification-1",
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(
      harness.events.sent.filter(
        (event) => event.name === "tree/verification.completed",
      ),
    ).toEqual([]);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgVerificationAdded("verification-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatVerificationAddedNotice(
            {
              verifierUsername: "verifier",
              verificationIsAuthentic: true,
              treeStatus: "MATURED",
              treeIsAuthentic: true,
              additionalInfo: "Looks healthy",
            },
            harness.config,
          ),
          type: "BROADCAST",
        },
      },
    ]);
  });

  it("emits the fallback tree/verification.completed event only when the tree status is still VERIFIED", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter" }),
          makeUser({ id: VERIFIER_ID, username: "verifier" }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "VERIFIED",
            isAuthentic: false,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            verifierId: VERIFIER_ID,
            treeIsAuthentic: false,
            additionalInfo: null,
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyVerificationAdded(
      "verification-1",
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(
      steps.emitCounts[
        treeStepId.verificationAdded.verificationCompleted("tree-1")
      ],
    ).toBe(1);
    expect(harness.events.sent).toEqual(
      expect.arrayContaining([
        {
          id: buildTreeEventId.verificationCompleted("tree-1"),
          name: "tree/verification.completed",
          data: { treeId: "tree-1" },
        },
        {
          id: buildTreeEventId.tgVerificationAdded("verification-1"),
          name: "notifications/telegram.post",
          data: {
            message: formatVerificationAddedNotice(
              {
                verifierUsername: "verifier",
                verificationIsAuthentic: false,
                treeStatus: "VERIFIED",
                treeIsAuthentic: false,
                additionalInfo: null,
              },
              harness.config,
            ),
            type: "BROADCAST",
          },
        },
      ]),
    );
    expect(harness.events.sent).toHaveLength(2);
  });

  it("returns sent false on missing verification", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyVerificationAdded(
      "missing-verification",
      steps,
    );

    expect(result).toEqual({ sent: false });
    expect(harness.events.sent).toEqual([]);
  });
});
