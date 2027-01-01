import { describe, expect, it } from "vitest";

import { createPrismaTreeStores } from "@/lib/trees/adapters";
import {
  detectCollusionRings,
  shouldRouteCollusionFlaggedToJury,
  type VerificationEdge,
} from "@/lib/trees/rules";
import {
  createSimulatedTreeStepPort,
  createTestTreeHarness,
} from "@/lib/trees/testing";

import {
  NOW,
  argsAt,
  createPrismaMock,
  daysFromNow,
  makeMilestone,
  makeMilestoneVerification,
  makeTree,
  makeUser,
} from "./fixtures";

const DAY_MS = 24 * 60 * 60 * 1000;

const RING_USERS = ["ring-a", "ring-b", "ring-c", "ring-d"] as const;

function edge(planterId: string, verifierId: string): VerificationEdge {
  return { planterId, verifierId };
}

function tightRingEdges(): VerificationEdge[] {
  const [a, b, c, d] = RING_USERS;
  return [
    edge(a, b),
    edge(b, c),
    edge(c, d),
    edge(d, a),
    edge(a, c),
    edge(b, d),
    edge(a, b),
    edge(c, d),
  ];
}

describe("detectCollusionRings", () => {
  it("flags a tight 4-user ring (8 internal + 1 external edge) and excludes the outsider with a deterministic clusterKey", () => {
    const edges = [
      ...tightRingEdges(),
      edge("ring-a", "outsider-e"),
      edge("outsider-e", "outsider-e"),
    ];

    const forward = detectCollusionRings(edges);
    expect(forward).toHaveLength(1);
    const [cluster] = forward;
    expect(cluster).toBeDefined();
    expect(cluster?.userIds).toEqual([...RING_USERS]);
    expect(cluster?.userIds).not.toContain("outsider-e");
    expect(cluster?.internalEdges).toBe(8);
    expect(cluster?.totalIncidentEdges).toBe(9);
    expect(cluster?.internalEdgeRatio).toBeCloseTo(8 / 9, 10);
    expect(cluster?.clusterKey).toBeTruthy();

    const reversed = detectCollusionRings([...edges].reverse());
    expect(reversed).toEqual(forward);
    expect(reversed[0]?.clusterKey).toBe(cluster?.clusterKey);
  });

  it("flags only the 4-user ring bridged by one edge to a 15-user honest community", () => {
    const community = Array.from(
      { length: 15 },
      (_, index) => `community-${String(index).padStart(2, "0")}`,
    );
    const communityEdges: VerificationEdge[] = [];
    for (let i = 0; i < community.length; i += 1) {
      for (let j = i + 1; j < community.length; j += 1) {
        communityEdges.push(edge(community[i]!, community[j]!));
      }
    }

    const result = detectCollusionRings([
      ...tightRingEdges(),
      ...communityEdges,
      edge("ring-a", community[0]!),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]?.userIds).toEqual([...RING_USERS]);
    expect(result[0]?.internalEdges).toBe(8);
    expect(result[0]?.totalIncidentEdges).toBe(9);
    expect(result[0]?.internalEdgeRatio).toBeCloseTo(8 / 9, 10);
  });

  it("does not flag a 2-user pair or an 11-user densely connected organic neighborhood", () => {
    expect(
      detectCollusionRings([
        edge("pair-a", "pair-b"),
        edge("pair-b", "pair-a"),
        edge("pair-a", "pair-b"),
      ]),
    ).toEqual([]);

    const organic = Array.from(
      { length: 11 },
      (_, index) => `organic-${index}`,
    );
    const organicEdges: VerificationEdge[] = [];
    for (let i = 0; i < organic.length; i += 1) {
      for (let j = i + 1; j < organic.length; j += 1) {
        organicEdges.push(edge(organic[i]!, organic[j]!));
      }
    }
    expect(detectCollusionRings(organicEdges)).toEqual([]);
  });

  it("does not flag a 4-user community with 50% external verification edges", () => {
    const [a, b, c, d] = RING_USERS;
    const internal: VerificationEdge[] = [
      edge(a, b),
      edge(b, c),
      edge(c, d),
      edge(d, a),
      edge(a, c),
      edge(b, d),
    ];
    const external: VerificationEdge[] = [
      edge(a, "ext-1"),
      edge(b, "ext-2"),
      edge(c, "ext-3"),
      edge(d, "ext-4"),
      edge(a, "ext-5"),
      edge(b, "ext-6"),
    ];
    expect(detectCollusionRings([...internal, ...external])).toEqual([]);
  });

  it("applies the internal ratio strictly greater than the threshold (70% exactly is not flagged)", () => {
    const [a, b, c, d] = RING_USERS;
    const internal: VerificationEdge[] = [
      edge(a, b),
      edge(b, c),
      edge(c, d),
      edge(d, a),
      edge(a, c),
      edge(b, d),
      edge(a, b),
    ];
    const external: VerificationEdge[] = [
      edge(a, "ext-1"),
      edge(c, "ext-2"),
      edge(d, "ext-3"),
    ];
    expect(detectCollusionRings([...internal, ...external])).toEqual([]);
  });

  it("honors minSize/maxSize options", () => {
    const edges = [...tightRingEdges(), edge("ring-a", "outsider-e")];
    expect(detectCollusionRings(edges, { minSize: 5 })).toEqual([]);
    expect(detectCollusionRings(edges, { maxSize: 3 })).toEqual([]);
  });
});

describe("shouldRouteCollusionFlaggedToJury", () => {
  it("splits milestone ids deterministically at ~50%", () => {
    const ids = Array.from({ length: 400 }, (_, index) => `milestone-${index}`);
    const decisions = ids.map((id) => shouldRouteCollusionFlaggedToJury(id));
    expect(ids.map((id) => shouldRouteCollusionFlaggedToJury(id))).toEqual(
      decisions,
    );
    const trueCount = decisions.filter(Boolean).length;
    expect(trueCount).toBeGreaterThan(140);
    expect(trueCount).toBeLessThan(260);
  });
});

function collusionCronHarness(edges: readonly VerificationEdge[]) {
  const userIds = [
    ...new Set(
      edges.flatMap((item) => [item.planterId, item.verifierId]),
    ),
  ];
  return createTestTreeHarness({
    now: NOW,
    seed: {
      users: userIds.map((id) =>
        makeUser({
          id,
          username: id,
          points: 30,
          policingPoints: 5,
          trustScore: 60,
          trustTier: "PLANTER",
          stewardSuspendedUntil: null,
        }),
      ),
      trees: edges.map((item, index) =>
        makeTree({
          id: `tree-${index}`,
          planterId: item.planterId,
          code: `code-${index}`,
          status: "LISTED",
        }),
      ),
      milestones: edges.map((_, index) =>
        makeMilestone({
          id: `milestone-${index}`,
          treeId: `tree-${index}`,
          status: "VERIFIED_AUTHENTIC",
          verifiedAt: daysFromNow(-1),
        }),
      ),
      milestoneVerifications: edges.map((item, index) =>
        makeMilestoneVerification({
          id: `mver-${index}`,
          milestoneId: `milestone-${index}`,
          verifierId: item.verifierId,
          createdAt: new Date(
            daysFromNow(-1).getTime() - 60 * 60 * 1000,
          ),
          updatedAt: new Date(
            daysFromNow(-1).getTime() - 60 * 60 * 1000,
          ),
        }),
      ),
    },
  });
}

describe("detectCollusionRings cron persistence (in-memory store)", () => {
  it("flags ring users, never bans, refreshes on subsequent nights, and clears expired flags", async () => {
    const harness = collusionCronHarness([
      ...tightRingEdges(),
      edge("ring-a", "outsider-e"),
    ]);
    const expiresAt = new Date(NOW.getTime() + 30 * DAY_MS);

    const first = await harness.workers.detectCollusionRings(
      createSimulatedTreeStepPort(),
    );
    expect(first).toEqual({
      clustersDetected: 1,
      usersFlagged: 4,
      flagsCleared: 0,
      usersCleared: 0,
    });

    const flags = [...harness.stores.collusionClusterFlags.values()];
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({
      userIds: [...RING_USERS],
      windowDays: 30,
      detectedAt: NOW,
      expiresAt,
      clearedAt: null,
    });
    expect(flags[0]?.internalEdgeRatio).toBeCloseTo(8 / 9, 10);
    const clusterKey = flags[0]?.clusterKey;
    expect(clusterKey).toBeTruthy();

    for (const userId of RING_USERS) {
      const user = harness.stores.users.get(userId);
      expect(user).toMatchObject({
        collusionFlaggedUntil: expiresAt,
        collusionClusterKey: clusterKey,
        trustTier: "PLANTER",
        trustScore: 60,
        points: 30,
        stewardSuspendedUntil: null,
      });
    }
    const outsider = harness.stores.users.get("outsider-e");
    expect(outsider?.collusionFlaggedUntil ?? null).toBeNull();
    expect(outsider?.collusionClusterKey ?? null).toBeNull();

    // Idempotent re-run on the same night does not duplicate flags.
    const replay = await harness.workers.detectCollusionRings(
      createSimulatedTreeStepPort(),
    );
    expect(replay).toEqual({
      clustersDetected: 1,
      usersFlagged: 4,
      flagsCleared: 0,
      usersCleared: 0,
    });
    expect(harness.stores.collusionClusterFlags.size).toBe(1);

    // Next night refreshes the same active flag row instead of inserting a duplicate.
    const nextNight = new Date(NOW.getTime() + DAY_MS);
    harness.setNow(nextNight);
    const refreshed = await harness.workers.detectCollusionRings(
      createSimulatedTreeStepPort(),
    );
    expect(refreshed).toEqual({
      clustersDetected: 1,
      usersFlagged: 4,
      flagsCleared: 0,
      usersCleared: 0,
    });
    const refreshedFlags = [...harness.stores.collusionClusterFlags.values()];
    expect(refreshedFlags).toHaveLength(1);
    expect(refreshedFlags[0]).toMatchObject({
      id: flags[0]?.id,
      detectedAt: nextNight,
      expiresAt: new Date(nextNight.getTime() + 30 * DAY_MS),
      clearedAt: null,
    });

    // After expiry (and edges aged out of the 30d window), flags clear cleanly.
    const clearedAt = new Date(NOW.getTime() + 33 * DAY_MS);
    harness.setNow(clearedAt);
    const cleared = await harness.workers.detectCollusionRings(
      createSimulatedTreeStepPort(),
    );
    expect(cleared).toEqual({
      clustersDetected: 0,
      usersFlagged: 0,
      flagsCleared: 1,
      usersCleared: 4,
    });
    for (const userId of RING_USERS) {
      const user = harness.stores.users.get(userId);
      expect(user).toMatchObject({
        collusionFlaggedUntil: null,
        collusionClusterKey: null,
        trustTier: "PLANTER",
        trustScore: 60,
        points: 30,
        stewardSuspendedUntil: null,
      });
    }
    const clearedFlags = [...harness.stores.collusionClusterFlags.values()];
    expect(clearedFlags).toHaveLength(1);
    expect(clearedFlags[0]).toMatchObject({
      id: flags[0]?.id,
      clearedAt,
    });
    expect(clearedFlags[0]?.clearedBy).toBeTruthy();
  });
});

function setupCollusionAdapterMock(options: { existingFlag?: boolean } = {}) {
  const mock = createPrismaMock();
  const rows = [...tightRingEdges(), edge("ring-a", "outsider-e")].map(
    (item) => ({
      verifierId: item.verifierId,
      milestone: { tree: { planterId: item.planterId } },
    }),
  );
  mock.on("milestoneVerification.findMany", () => rows);
  mock.on("collusionClusterFlag.findFirst", () =>
    options.existingFlag ? { id: "existing-flag" } : null,
  );
  mock.on("collusionClusterFlag.create", () => ({ id: "flag-1" }));
  mock.on("collusionClusterFlag.update", () => ({ id: "existing-flag" }));
  mock.on("collusionClusterFlag.updateMany", () => ({ count: 0 }));
  mock.on("user.updateMany", (args) => {
    const data = (args as { data?: { collusionFlaggedUntil?: unknown } }).data;
    if (data?.collusionFlaggedUntil === null) {
      return { count: 0 };
    }
    return { count: 4 };
  });
  return mock;
}

describe("createCollusionStore — Prisma adapter", () => {
  it("loads 30d edges, creates a flag, flags users, and clears expired rows", async () => {
    const mock = setupCollusionAdapterMock();
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.workers.detectCollusionRings(NOW);
    expect(result).toEqual({
      clustersDetected: 1,
      usersFlagged: 4,
      flagsCleared: 0,
      usersCleared: 0,
    });

    expect(argsAt(mock, "milestoneVerification.findMany")).toEqual({
      where: {
        createdAt: {
          gte: new Date(NOW.getTime() - 30 * DAY_MS),
          lte: NOW,
        },
      },
      select: {
        verifierId: true,
        milestone: { select: { tree: { select: { planterId: true } } } },
      },
    });

    const findFirst = argsAt(mock, "collusionClusterFlag.findFirst");
    expect(findFirst.where).toEqual({
      clusterKey: expect.any(String),
      clearedAt: null,
      expiresAt: { gt: NOW },
    });
    const created = argsAt(mock, "collusionClusterFlag.create").data as Record<
      string,
      unknown
    >;
    expect(created).toMatchObject({
      userIds: [...RING_USERS],
      windowDays: 30,
      detectedAt: NOW,
      expiresAt: new Date(NOW.getTime() + 30 * DAY_MS),
      clearedAt: null,
      clearedBy: null,
    });
    expect(created.internalEdgeRatio).toBeCloseTo(8 / 9, 10);
    expect(created.clusterKey).toEqual(expect.any(String));

    const userUpdates = mock
      .callsFor("user.updateMany")
      .map((call) => call.args as Record<string, unknown>);
    const flagUpdate = userUpdates.find(
      (args) =>
        (args.data as { collusionFlaggedUntil?: unknown } | undefined)
          ?.collusionFlaggedUntil instanceof Date,
    );
    expect(flagUpdate?.where).toEqual({ id: { in: [...RING_USERS] } });
    expect(flagUpdate?.data).toEqual({
      collusionFlaggedUntil: new Date(NOW.getTime() + 30 * DAY_MS),
      collusionClusterKey: created.clusterKey,
    });
    const clearUsers = userUpdates.find(
      (args) =>
        (args.data as { collusionFlaggedUntil?: unknown } | undefined)
          ?.collusionFlaggedUntil === null,
    );
    expect(clearUsers?.where).toEqual({
      OR: [
        { collusionFlaggedUntil: { lte: NOW } },
        { collusionFlaggedUntil: null, collusionClusterKey: { not: null } },
      ],
    });
    expect(clearUsers?.data).toEqual({
      collusionFlaggedUntil: null,
      collusionClusterKey: null,
    });
    expect(argsAt(mock, "collusionClusterFlag.updateMany")).toEqual({
      where: { expiresAt: { lte: NOW }, clearedAt: null },
      data: {
        clearedAt: NOW,
        clearedBy: expect.any(String),
        updatedAt: NOW,
      },
    });
  });

  it("refreshes an existing active flag row instead of creating a duplicate", async () => {
    const mock = setupCollusionAdapterMock({ existingFlag: true });
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.workers.detectCollusionRings(NOW);
    expect(result.clustersDetected).toBe(1);
    expect(argsAt(mock, "collusionClusterFlag.update").where).toEqual({
      id: "existing-flag",
    });
    expect(mock.callsFor("collusionClusterFlag.create")).toHaveLength(0);
    expect(
      (argsAt(mock, "collusionClusterFlag.update").data as Record<string, unknown>)
        .expiresAt,
    ).toEqual(new Date(NOW.getTime() + 30 * DAY_MS));
  });
});
