import { subMonths } from "date-fns";
import { describe, expect, it, vi } from "vitest";

import {
  MONTHS_BEFORE_TREES_ARCHIVE,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  VERIFIER_ECOSYSTEM_REWARD,
} from "@/config/rules";
import {
  buildTreeEventId,
  formatEvidenceAddedNotice,
  formatReportResolvedNotice,
  formatTreeInfoUpdatedNotice,
  formatTreeMaturedNotice,
  formatTreePlantedNotice,
  formatTreeReportedNotice,
  formatVerificationAddedNotice,
} from "@/lib/trees/rules";
import {
  SimulatedTreeStepCrash,
  createSimulatedTreeStepPort,
  createTestTreeHarness,
  type InMemoryLocalBounty,
  type InMemoryMedia,
  type InMemoryParticipantReward,
  type InMemoryTree,
  type InMemoryTreeReport,
  type InMemoryTreeUser,
  type InMemoryTreeVerification,
} from "@/lib/trees/testing";
import { treeStepId } from "@/lib/trees/workers";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const CODE = "123e4567-e89b-12d3-a456-426614174abc";

const PLANTER_ID = "planter-1";
const VERIFIER_ID = "verifier-1";
const VERIFIER_2_ID = "verifier-2";
const OUTSIDER_ID = "outsider-1";

function daysFromNow(days: number): Date {
  return new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);
}

function makeUser(
  overrides: Partial<InMemoryTreeUser> = {},
): InMemoryTreeUser {
  return {
    id: PLANTER_ID,
    username: "planter",
    points: 10,
    policingPoints: 5,
    ...overrides,
  };
}

function makeTree(overrides: Partial<InMemoryTree> = {}): InMemoryTree {
  return {
    id: "tree-1",
    planterId: PLANTER_ID,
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
    verifierId: VERIFIER_ID,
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
    reporterId: OUTSIDER_ID,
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
    userId: PLANTER_ID,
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

describe("TreeWorkers.archiveOutdated", () => {
  it("archives stale PLANTED/LISTED trees and stale fake MATURED trees while excluding archived, authentic matured, and PENDING-report fake matured trees", async () => {
    const cutoff = subMonths(NOW, MONTHS_BEFORE_TREES_ARCHIVE);
    const old = new Date(cutoff.getTime() - 24 * 60 * 60 * 1000);
    const fresh = new Date(cutoff.getTime() + 24 * 60 * 60 * 1000);

    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({ id: "planted-old", status: "PLANTED", updatedAt: old }),
          makeTree({ id: "listed-old", status: "LISTED", updatedAt: old }),
          makeTree({ id: "planted-fresh", status: "PLANTED", updatedAt: fresh }),
          makeTree({
            id: "fake-matured-old",
            status: "MATURED",
            isAuthentic: false,
            updatedAt: old,
          }),
          makeTree({
            id: "fake-matured-pending",
            status: "MATURED",
            isAuthentic: false,
            updatedAt: old,
          }),
          makeTree({
            id: "fake-matured-resolved",
            status: "MATURED",
            isAuthentic: false,
            updatedAt: old,
          }),
          makeTree({
            id: "authentic-matured-old",
            status: "MATURED",
            isAuthentic: true,
            updatedAt: old,
          }),
          makeTree({
            id: "already-archived",
            status: "PLANTED",
            updatedAt: old,
            archivedAt: NOW,
          }),
          makeTree({
            id: "verifying-old",
            status: "VERIFYING",
            updatedAt: old,
          }),
        ],
        reports: [
          makeReport({
            id: "report-pending",
            treeId: "fake-matured-pending",
            status: "PENDING",
          }),
          makeReport({
            id: "report-resolved",
            treeId: "fake-matured-resolved",
            status: "AGREED",
            resolver: "admin",
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.archiveOutdated(steps);

    expect(result).toEqual({ archivedCount: 4 });
    expect(steps.runCounts[treeStepId.archiveOutdated]).toBe(1);

    const snapshot = harness.stores.snapshot();
    const archivedIds = snapshot.trees
      .filter((tree) => tree.archivedAt !== null)
      .map((tree) => tree.id)
      .sort();
    expect(archivedIds).toEqual(
      [
        "already-archived",
        "fake-matured-old",
        "fake-matured-resolved",
        "listed-old",
        "planted-old",
      ].sort(),
    );
    expect(
      snapshot.trees.find((tree) => tree.id === "fake-matured-pending")
        ?.archivedAt,
    ).toBeNull();
    expect(
      snapshot.trees.find((tree) => tree.id === "authentic-matured-old")
        ?.archivedAt,
    ).toBeNull();
    expect(
      snapshot.trees.find((tree) => tree.id === "planted-fresh")?.archivedAt,
    ).toBeNull();
    expect(
      snapshot.trees.find((tree) => tree.id === "verifying-old")?.archivedAt,
    ).toBeNull();
  });

  it("does not archive editable trees that have a PENDING report", async () => {
    const cutoff = subMonths(NOW, MONTHS_BEFORE_TREES_ARCHIVE);
    const old = new Date(cutoff.getTime() - 24 * 60 * 60 * 1000);

    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({ id: "planted-pending", status: "PLANTED", updatedAt: old }),
          makeTree({ id: "listed-pending", status: "LISTED", updatedAt: old }),
        ],
        reports: [
          makeReport({
            id: "report-planted-pending",
            treeId: "planted-pending",
            status: "PENDING",
          }),
          makeReport({
            id: "report-listed-pending",
            treeId: "listed-pending",
            status: "PENDING",
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.archiveOutdated(steps);

    expect(result).toEqual({ archivedCount: 0 });
    expect(harness.stores.trees.get("planted-pending")?.archivedAt).toBeNull();
    expect(harness.stores.trees.get("listed-pending")?.archivedAt).toBeNull();
  });
});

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

describe("TreeWorkers.notifyTreeReported", () => {
  it("uses an enriched payload with zero DB reads", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const getReportContext = vi.spyOn(
      harness.stores.ports.workers,
      "getReportContext",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });
    const payload = {
      treeId: "tree-1",
      report: "This tree looks fake",
      reporterId: OUTSIDER_ID,
      reportId: "report-1",
      reporterUsername: "outsider",
      treeIsAuthentic: true,
    };

    const result = await harness.workers.notifyTreeReported(payload, steps);

    expect(result).toEqual({ sent: true });
    expect(getReportContext).not.toHaveBeenCalled();
    expect(steps.runCounts).toEqual({});
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgTreeReported("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatTreeReportedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              report: "This tree looks fake",
              reporterUsername: "outsider",
              treeIsAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);
  });

  it("falls back to a DB read for a legacy in-flight payload missing enrichment fields", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: OUTSIDER_ID, username: "outsider", points: 10 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: true,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER_ID,
            report: "This tree looks fake",
            status: "PENDING",
          }),
        ],
      },
    });
    const getReportContext = vi.spyOn(
      harness.stores.ports.workers,
      "getReportContext",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });
    const payload = {
      treeId: "tree-1",
      report: "This tree looks fake",
      reporterId: OUTSIDER_ID,
    };

    const result = await harness.workers.notifyTreeReported(payload, steps);

    expect(result).toEqual({ sent: true });
    expect(getReportContext).toHaveBeenCalledTimes(1);
    expect(steps.runCounts[treeStepId.treeReported.load("tree-1")]).toBe(1);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgTreeReported("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatTreeReportedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              report: "This tree looks fake",
              reporterUsername: "outsider",
              treeIsAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);
  });

  it("persists a missing report row for a legacy payload, debits a policing point, emits Telegram, and is replay-safe", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter" }),
          makeUser({
            id: OUTSIDER_ID,
            username: "outsider",
            points: 10,
            policingPoints: 2,
          }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: true,
          }),
        ],
      },
    });
    const getReportContext = vi.spyOn(
      harness.stores.ports.workers,
      "getReportContext",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyTreeReported(
      {
        treeId: "tree-1",
        report: "Legacy queued report",
        reporterId: OUTSIDER_ID,
      },
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(getReportContext).toHaveBeenCalledTimes(1);
    expect(
      steps.runCounts[treeStepId.treeReported.load("tree-1")],
    ).toBe(1);
    const reports = harness.stores.snapshot().reports;
    expect(reports).toHaveLength(1);
    const created = reports[0]!;
    expect(created).toMatchObject({
      treeId: "tree-1",
      reporterId: OUTSIDER_ID,
      report: "Legacy queued report",
      status: "PENDING",
      resolver: null,
    });
    expect(harness.stores.users.get(OUTSIDER_ID)?.policingPoints).toBe(1);
    expect(
      steps.emitCounts[treeStepId.treeReported.notice(created.id)],
    ).toBe(1);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgTreeReported(created.id),
        name: "notifications/telegram.post",
        data: {
          message: formatTreeReportedNotice(
            {
              reportId: created.id,
              treeId: "tree-1",
              report: "Legacy queued report",
              reporterUsername: "outsider",
              treeIsAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);

    const replaySteps = createSimulatedTreeStepPort({ events: harness.events });
    const replay = await harness.workers.notifyTreeReported(
      {
        treeId: "tree-1",
        report: "Legacy queued report",
        reporterId: OUTSIDER_ID,
      },
      replaySteps,
    );

    expect(replay).toEqual({ sent: true });
    expect(harness.stores.reports.size).toBe(1);
    expect(harness.stores.users.get(OUTSIDER_ID)?.policingPoints).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("returns sent false when a legacy payload cannot be resolved from the DB", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyTreeReported(
      {
        treeId: "missing-tree",
        report: "Gone",
        reporterId: OUTSIDER_ID,
      },
      steps,
    );

    expect(result).toEqual({ sent: false });
    expect(harness.events.sent).toEqual([]);
  });
});

describe("TreeWorkers.notifyReportResolved", () => {
  it("uses an enriched payload with zero DB reads", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const getReportResolutionContext = vi.spyOn(
      harness.stores.ports.workers,
      "getReportResolutionContext",
    );
    const settleLegacyResolvedReport = vi.spyOn(
      harness.stores.ports.workers,
      "settleLegacyResolvedReport",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });
    const payload = {
      reportId: "report-1",
      notes: "Confirmed by admin",
      treeId: "tree-1",
      resolution: "AGREED" as const,
      resolver: "admin",
      treeWasAuthentic: true,
    };

    const result = await harness.workers.notifyReportResolved(payload, steps);

    expect(result).toEqual({ sent: true });
    expect(getReportResolutionContext).not.toHaveBeenCalled();
    expect(settleLegacyResolvedReport).not.toHaveBeenCalled();
    expect(steps.runCounts).toEqual({});
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(payload, harness.config),
          type: "BUG_REPORT",
        },
      },
    ]);
  });

  it("falls back to the DB read for a legacy payload and computes pre-flip treeWasAuthentic on AGREED", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: false,
            archivedAt: NOW,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            status: "AGREED",
            resolver: "admin",
          }),
        ],
        adminLogs: [
          {
            id: "admin-log-1",
            admin: "admin",
            reason: "DB notes",
            action: "REPORT_RESOLUTION_report-1",
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });
    const settleLegacyResolvedReport = vi.spyOn(
      harness.stores.ports.workers,
      "settleLegacyResolvedReport",
    );
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "report-1", notes: "Legacy notes" },
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(settleLegacyResolvedReport).toHaveBeenCalledTimes(1);
    expect(
      steps.runCounts[treeStepId.reportResolved.load("report-1")],
    ).toBe(1);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              resolution: "AGREED",
              resolver: "admin",
              notes: "Legacy notes",
              treeWasAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);
  });

  it("computes treeWasAuthentic directly for a legacy DECLINED resolution", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        trees: [
          makeTree({
            id: "tree-2",
            status: "MATURED",
            isAuthentic: false,
            archivedAt: NOW,
          }),
        ],
        reports: [
          makeReport({
            id: "report-2",
            treeId: "tree-2",
            status: "DECLINED",
            resolver: "admin",
          }),
        ],
        adminLogs: [
          {
            id: "admin-log-2",
            admin: "admin",
            reason: "Declined notes",
            action: "REPORT_RESOLUTION_report-2",
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "report-2", notes: "Legacy declined notes" },
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-2"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(
            {
              reportId: "report-2",
              treeId: "tree-2",
              resolution: "DECLINED",
              resolver: "admin",
              notes: "Legacy declined notes",
              treeWasAuthentic: false,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);
  });

  it("settles an unprocessed legacy AGREED resolution, emits non-inverted copy, and is idempotent once AdminLogAction exists", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter", points: 10, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER_ID,
            username: "outsider",
            points: 10,
            policingPoints: 1,
          }),
          makeUser({
            id: VERIFIER_ID,
            username: "verifier",
            points: 10,
            policingPoints: 1,
          }),
        ],
        localBounties: [makeBounty()],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: true,
            localBountyId: "bounty-1",
            rewardClaimed: true,
          }),
        ],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER_ID,
            treesPlanted: 2,
            isClaimed: false,
          }),
          makeReward({
            id: "reward-verifier",
            userId: VERIFIER_ID,
            treesVerified: 1,
            isClaimed: false,
          }),
        ],
        verifications: [
          makeVerification({
            id: "verification-1",
            treeId: "tree-1",
            verifierId: VERIFIER_ID,
            treeIsAuthentic: true,
            rewardClaimed: true,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER_ID,
            status: "AGREED",
            resolver: "admin",
          }),
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "report-1", notes: "Legacy resolution" },
      steps,
    );

    expect(result).toEqual({ sent: true });
    expect(
      steps.runCounts[treeStepId.reportResolved.load("report-1")],
    ).toBe(1);
    const snapshot = harness.stores.snapshot();
    expect(snapshot.trees[0]).toMatchObject({
      id: "tree-1",
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });
    const usersById = Object.fromEntries(
      snapshot.users.map((user) => [user.id, user]),
    );
    expect(usersById[PLANTER_ID]?.points).toBe(0);
    expect(usersById[VERIFIER_ID]?.points).toBe(
      10 - VERIFIER_ECOSYSTEM_REWARD,
    );
    expect(usersById[OUTSIDER_ID]?.policingPoints).toBe(1 + POLICING_REWARDS);
    const rewardsById = Object.fromEntries(
      snapshot.participantRewards.map((reward) => [reward.id, reward]),
    );
    expect(rewardsById["reward-planter"]?.treesPlanted).toBe(1);
    expect(rewardsById["reward-verifier"]?.treesVerified).toBe(0);
    expect(snapshot.adminLogs).toEqual([
      expect.objectContaining({
        action: "REPORT_RESOLUTION_report-1",
        reason: "Legacy resolution",
        admin: "admin",
      }),
    ]);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              resolution: "AGREED",
              resolver: "admin",
              notes: "Legacy resolution",
              treeWasAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);

    const replaySteps = createSimulatedTreeStepPort({ events: harness.events });
    const replay = await harness.workers.notifyReportResolved(
      { reportId: "report-1", notes: "Legacy resolution" },
      replaySteps,
    );

    expect(replay).toEqual({ sent: true });
    const afterReplay = harness.stores.snapshot();
    expect(afterReplay.adminLogs).toHaveLength(1);
    expect(afterReplay.trees[0]).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });
    expect(
      afterReplay.users.find((user) => user.id === PLANTER_ID)?.points,
    ).toBe(0);
    expect(
      afterReplay.users.find((user) => user.id === OUTSIDER_ID)
        ?.policingPoints,
    ).toBe(1 + POLICING_REWARDS);
    expect(
      afterReplay.participantRewards.find(
        (reward) => reward.id === "reward-planter",
      )?.treesPlanted,
    ).toBe(1);
    expect(harness.events.sent).toHaveLength(1);
  });

  it("uses an existing AdminLogAction without double settlement and inverts post-flip tree.isAuthentic for AGREED", async () => {
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: PLANTER_ID, username: "planter", points: 0, policingPoints: 1 }),
          makeUser({
            id: OUTSIDER_ID,
            username: "outsider",
            points: 10,
            policingPoints: 3,
          }),
        ],
        localBounties: [makeBounty()],
        trees: [
          makeTree({
            id: "tree-1",
            status: "MATURED",
            isAuthentic: false,
            archivedAt: NOW,
            localBountyId: "bounty-1",
            rewardClaimed: false,
          }),
        ],
        participantRewards: [
          makeReward({
            id: "reward-planter",
            userId: PLANTER_ID,
            treesPlanted: 1,
            isClaimed: false,
          }),
        ],
        reports: [
          makeReport({
            id: "report-1",
            treeId: "tree-1",
            reporterId: OUTSIDER_ID,
            status: "AGREED",
            resolver: "admin",
          }),
        ],
        adminLogs: [
          {
            id: "admin-log-1",
            admin: "admin",
            reason: "Original notes",
            action: "REPORT_RESOLUTION_report-1",
            createdAt: NOW,
            updatedAt: NOW,
          },
        ],
      },
    });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "report-1", notes: "" },
      steps,
    );

    expect(result).toEqual({ sent: true });
    const snapshot = harness.stores.snapshot();
    expect(snapshot.adminLogs).toHaveLength(1);
    expect(snapshot.trees[0]).toMatchObject({
      isAuthentic: false,
      archivedAt: NOW,
      rewardClaimed: false,
    });
    expect(
      snapshot.users.find((user) => user.id === OUTSIDER_ID)?.policingPoints,
    ).toBe(3);
    expect(
      snapshot.users.find((user) => user.id === PLANTER_ID)?.points,
    ).toBe(0);
    expect(snapshot.participantRewards[0]?.treesPlanted).toBe(1);
    expect(harness.events.sent).toEqual([
      {
        id: buildTreeEventId.tgReportResolved("report-1"),
        name: "notifications/telegram.post",
        data: {
          message: formatReportResolvedNotice(
            {
              reportId: "report-1",
              treeId: "tree-1",
              resolution: "AGREED",
              resolver: "admin",
              notes: "Original notes",
              treeWasAuthentic: true,
            },
            harness.config,
          ),
          type: "BUG_REPORT",
        },
      },
    ]);
  });

  it("returns sent false when a legacy payload cannot be resolved from the DB", async () => {
    const harness = createTestTreeHarness({ now: NOW });
    const steps = createSimulatedTreeStepPort({ events: harness.events });

    const result = await harness.workers.notifyReportResolved(
      { reportId: "missing-report", notes: "No report" },
      steps,
    );

    expect(result).toEqual({ sent: false });
    expect(harness.events.sent).toEqual([]);
  });
});
