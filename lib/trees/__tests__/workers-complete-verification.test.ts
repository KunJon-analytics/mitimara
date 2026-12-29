
import { describe, expect, it } from "vitest";

import {
  PLANTER_ECOSYSTEM_REWARD,
  VERIFIER_ECOSYSTEM_REWARD,
} from "@/config/rules";
import { buildTreeEventId, formatTreeMaturedNotice } from "@/lib/trees/rules";
import {
  SimulatedTreeStepCrash,
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";
import { treeStepId } from "@/lib/trees/workers";

import {
  NOW,
  PLANTER_ID,
  VERIFIER_2_ID,
  VERIFIER_ID,
  makeBounty,
  makeMedia,
  makeReward,
  makeTree,
  makeUser,
  makeVerification,
} from "./fixtures";

describe("TreeWorkers.completeVerification", () => {
  it("matures an authentic VERIFIED tree in one atomic step, sets rewardClaimed, credits points, skips claimed bounties, and emits the Telegram broadcast", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter", points: 10 }),
          makeUser({ id: VERIFIER_ID, username: "verifier", points: 7 }),
          makeUser({
            id: VERIFIER_2_ID,
            username: "verifier2",
            points: 4,
            policingPoints: 5,
          }),
        ],
        localBounties: [makeBounty()],
        trees: [
          makeTree({
            id: "tree-1",
            status: "VERIFIED",
            isAuthentic: true,
            localBountyId: "bounty-1",
          }),
        ],
        media: [makeMedia({ id: "media-1", treeId: "tree-1" })],
        verifications: [
          makeVerification({
            id: "verification-1",
            verifierId: VERIFIER_ID,
            treeIsAuthentic: true,
          }),
          makeVerification({
            id: "verification-2",
            verifierId: VERIFIER_2_ID,
            treeIsAuthentic: false,
          }),
        ],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER_ID,
            treesPlanted: 3,
            isClaimed: true,
          }),
          makeReward({
            id: "reward-verifier-1",
            userId: VERIFIER_ID,
            treesVerified: 2,
            isClaimed: false,
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.completeVerification(
      "tree-1",
      steps,
    );

    expect(result).toEqual({ outcome: "matured" });

    const snapshot = harness.stores.snapshot();
    expect(snapshot.trees.find((tree) => tree.id === "tree-1")).toMatchObject({
      status: "MATURED",
      isAuthentic: true,
      rewardClaimed: true,
    });
    expect(
      snapshot.verifications.find(
        (verification) => verification.id === "verification-1",
      )?.rewardClaimed,
    ).toBe(true);
    expect(
      snapshot.verifications.find(
        (verification) => verification.id === "verification-2",
      )?.rewardClaimed,
    ).toBe(false);
    expect(
      snapshot.users.find((user) => user.id === PLANTER_ID)?.points,
    ).toBe(10 + PLANTER_ECOSYSTEM_REWARD);
    expect(
      snapshot.users.find((user) => user.id === VERIFIER_ID)?.points,
    ).toBe(7 + VERIFIER_ECOSYSTEM_REWARD);
    expect(
      snapshot.users.find((user) => user.id === VERIFIER_2_ID)?.points,
    ).toBe(4);

    const rewards = snapshot.participantRewards;
    expect(
      rewards.find(
        (reward) =>
          reward.userId === PLANTER_ID && reward.localBountyId === "bounty-1",
      )?.treesPlanted,
    ).toBe(3);
    expect(
      rewards.find(
        (reward) =>
          reward.userId === VERIFIER_ID &&
          reward.localBountyId === "bounty-1",
      )?.treesVerified,
    ).toBe(3);

    expect(
      steps.runCounts[treeStepId.verificationCompleted.settle("tree-1")],
    ).toBe(1);
    expect(
      steps.emitCounts[treeStepId.verificationCompleted.notice("tree-1")],
    ).toBe(1);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgTreeMatured("tree-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatTreeMaturedNotice(
            {
              treeId: "tree-1",
              isAuthentic: true,
              mediaEvidence: [
                {
                  url: "https://cdn.example.com/evidence.jpg",
                  type: "IMAGE",
                },
              ],
            },
            harness.config,
          ),
          type: "BROADCAST",
        },
      },
    ]);
  });

  it("retries a Serializable P2034 conflict and applies the maturity mutation exactly once", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ id: PLANTER_ID, points: 10 })],
        trees: [
          makeTree({
            id: "tree-1",
            status: "VERIFIED",
            isAuthentic: true,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            verifierId: VERIFIER_ID,
            treeIsAuthentic: true,
          }),
        ],
      },
    });
    harness.stores.failNextWithP2034(1);
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.completeVerification(
      "tree-1",
      steps,
    );

    expect(result).toEqual({ outcome: "matured" });
    expect(harness.stores.stats.p2034Retries).toBe(1);
    expect(
      harness.stores.users.get(PLANTER_ID)?.points,
    ).toBe(10 + PLANTER_ECOSYSTEM_REWARD);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("replays after a simulated crash at the emit step without re-running the DB mutation or duplicating the broadcast", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ id: PLANTER_ID, points: 10 })],
        trees: [
          makeTree({
            id: "tree-1",
            status: "VERIFIED",
            isAuthentic: true,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            verifierId: VERIFIER_ID,
            treeIsAuthentic: true,
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({
      events: harness.events,
      failAt: treeStepId.verificationCompleted.notice("tree-1"),
    });

    await expect(
      harness.workers.completeVerification("tree-1", steps),
    ).rejects.toBeInstanceOf(SimulatedTreeStepCrash);

    const result = await harness.workers.completeVerification(
      "tree-1",
      steps,
    );

    expect(result).toEqual({ outcome: "matured" });
    expect(
      steps.runCounts[treeStepId.verificationCompleted.settle("tree-1")],
    ).toBe(1);
    expect(
      steps.emitCounts[treeStepId.verificationCompleted.notice("tree-1")],
    ).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
    expect(
      harness.stores.users.get(PLANTER_ID)?.points,
    ).toBe(10 + PLANTER_ECOSYSTEM_REWARD);
  });

  it("soft-caps legacy maturity planter and verifier credits at 500", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter", points: 500 }),
          makeUser({ id: VERIFIER_ID, username: "verifier", points: 497 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "VERIFIED",
            isAuthentic: true,
            localBountyId: null,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            verifierId: VERIFIER_ID,
            treeIsAuthentic: true,
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.completeVerification(
      "tree-1",
      steps,
    );
    expect(result).toEqual({ outcome: "matured" });

    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.users.find((user) => user.id === PLANTER_ID)?.points,
    ).toBe(500);
    expect(
      snapshot.users.find((user) => user.id === VERIFIER_ID)?.points,
    ).toBe(500);
  });

  it("skips creating or incrementing ParticipantRewards for SURVIVAL_ESCROW bounties", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter", points: 10 }),
          makeUser({ id: VERIFIER_ID, username: "verifier", points: 7 }),
        ],
        localBounties: [
          makeBounty({ id: "bounty-1", mode: "SURVIVAL_ESCROW" }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "VERIFIED",
            isAuthentic: true,
            localBountyId: "bounty-1",
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            verifierId: VERIFIER_ID,
            treeIsAuthentic: true,
          }),
        ],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER_ID,
            treesPlanted: 2,
            isClaimed: false,
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.completeVerification(
      "tree-1",
      steps,
    );

    expect(result).toEqual({ outcome: "matured" });
    const snapshot = harness.stores.snapshot();
    expect(
      snapshot.verifications.find(
        (verification) => verification.id === "verification-1",
      )?.rewardClaimed,
    ).toBe(true);
    expect(snapshot.participantRewards).toHaveLength(1);
    expect(snapshot.participantRewards[0]).toMatchObject({
      id: "reward-planter",
      treesPlanted: 2,
      treesVerified: 0,
    });
  });

  it("returns ignored and emits nothing for a non-VERIFIED tree", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ id: PLANTER_ID, points: 10 })],
        trees: [
          makeTree({
            id: "tree-1",
            status: "VERIFYING",
            isAuthentic: true,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            verifierId: VERIFIER_ID,
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.completeVerification(
      "tree-1",
      steps,
    );

    expect(result).toEqual({ outcome: "ignored" });
    expect(harness.events.sent).toEqual([]);
    expect(harness.stores.trees.get("tree-1")?.status).toBe("VERIFYING");
    expect(harness.stores.users.get(PLANTER_ID)?.points).toBe(10);
  });
});
