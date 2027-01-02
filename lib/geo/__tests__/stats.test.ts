import {
  cellToLatLng,
  cellToParent,
  getResolution,
  isValidCell,
  latLngToCell,
} from "h3-js";
import { describe, expect, it } from "vitest";

import { haversineDistanceKm } from "@/lib/geo/boundary";
import { getCellBoundaryRingGeoJson, indexTreeLocation } from "@/lib/geo/h3";
import {
  classifyTreeForH3Stats,
  reconcileAllH3CellStats,
  recomputeH3CellStats,
  resolveCellsForBounty,
  resolveCellsForTree,
  doesBountyCoverCell,
  type H3CellStatsCounts,
  type H3CellStatsRow,
  type H3StatsBountyRecord,
  type H3StatsDb,
  type H3StatsTreeRecord,
} from "@/lib/geo/stats";

const NOW = new Date("2027-01-01T12:00:00.000Z");
const BASE = { latitude: 6.5244, longitude: 3.3792 };

type FakeMilestone = {
  stage: string;
  status: string;
  verifications: { verifierId: string }[];
};

type FakeTree = H3StatsTreeRecord & {
  id: string;
  archivedAt: Date | null;
  latitude: number;
  longitude: number;
  milestones: FakeMilestone[];
  verifications: { verifierId: string }[];
};

type FakeBounty = H3StatsBountyRecord & {
  id: string;
  paymentId: string | null;
  startDate: Date;
  endDate: Date;
};

function makeTree(
  overrides: Partial<FakeTree> & { id: string; planterId: string },
): FakeTree {
  const latitude = overrides.latitude ?? BASE.latitude;
  const longitude = overrides.longitude ?? BASE.longitude;
  const h3 = indexTreeLocation(latitude, longitude);
  return {
    id: overrides.id,
    planterId: overrides.planterId,
    status: overrides.status ?? "PLANTED",
    isAuthentic: overrides.isAuthentic ?? false,
    h3Res6: overrides.h3Res6 ?? h3.h3Res6,
    h3Res7: overrides.h3Res7 ?? h3.h3Res7,
    h3Res8: overrides.h3Res8 ?? h3.h3Res8,
    h3Res9: overrides.h3Res9 ?? h3.h3Res9,
    latitude,
    longitude,
    archivedAt: overrides.archivedAt ?? null,
    milestones: overrides.milestones ?? [],
    verifications: overrides.verifications ?? [],
  };
}

function makeBounty(
  overrides: Partial<FakeBounty> & { id: string },
): FakeBounty {
  return {
    id: overrides.id,
    h3Coverage: overrides.h3Coverage ?? [],
    h3Resolution: overrides.h3Resolution ?? null,
    centerLatitude: overrides.centerLatitude ?? BASE.latitude,
    centerLongitude: overrides.centerLongitude ?? BASE.longitude,
    radius: overrides.radius ?? 1,
    boundaryGeoJson: overrides.boundaryGeoJson ?? null,
    paymentId:
      "paymentId" in overrides && overrides.paymentId !== undefined
        ? overrides.paymentId
        : "payment-1",
    startDate: overrides.startDate ?? new Date(NOW.getTime() - 86_400_000),
    endDate: overrides.endDate ?? new Date(NOW.getTime() + 86_400_000),
  };
}

function statKey(resolution: number, h3Index: string): string {
  return `${resolution}:${h3Index}`;
}

function makeStatRow(
  h3Index: string,
  resolution: number,
  counts: Partial<H3CellStatsCounts> = {},
): H3CellStatsRow {
  return {
    h3Index,
    resolution,
    totalTrees: counts.totalTrees ?? 0,
    pendingVerification: counts.pendingVerification ?? 0,
    verifiedPlantings: counts.verifiedPlantings ?? 0,
    survived90Days: counts.survived90Days ?? 0,
    survived365Days: counts.survived365Days ?? 0,
    activeBounties: counts.activeBounties ?? 0,
    activeParticipants: counts.activeParticipants ?? 0,
    hexAdoptions: counts.hexAdoptions ?? 0,
  };
}

type FakeHexAdoption = {
  h3Res8: string;
  status: "PENDING" | "ACTIVE" | "CANCELLED";
  badgeActive: boolean;
};

type FakeH3StatsDb = H3StatsDb & {
  trees: FakeTree[];
  bounties: FakeBounty[];
  rows: Map<string, H3CellStatsRow>;
  calls: { upsert: number; deleteMany: number };
};

function createFakeDb(seed: {
  trees?: FakeTree[];
  bounties?: FakeBounty[];
  stats?: H3CellStatsRow[];
  hexAdoptions?: FakeHexAdoption[];
} = {}): FakeH3StatsDb {
  const trees = seed.trees ?? [];
  const bounties = seed.bounties ?? [];
  const hexAdoptions = seed.hexAdoptions ?? [];
  const rows = new Map<string, H3CellStatsRow>();
  for (const row of seed.stats ?? []) {
    rows.set(statKey(row.resolution, row.h3Index), { ...row });
  }
  const calls = { upsert: 0, deleteMany: 0 };

  return {
    trees,
    bounties,
    rows,
    calls,
    tree: {
      async findMany(args: { where?: Record<string, unknown> } = {}) {
        const where = args.where ?? {};
        return trees
          .filter((tree) => {
            if (
              "archivedAt" in where &&
              where.archivedAt === null &&
              tree.archivedAt !== null
            ) {
              return false;
            }
            for (const resolution of [6, 7, 8, 9] as const) {
              const field = `h3Res${resolution}` as const;
              const expected = where[field];
              if (typeof expected === "string" && tree[field] !== expected) {
                return false;
              }
            }
            return true;
          })
          .map((tree) => ({
            ...tree,
            milestones: tree.milestones.map((milestone) => ({
              ...milestone,
              verifications: (milestone.verifications ?? []).map((v) => ({
                verifierId: v.verifierId,
              })),
            })),
            verifications: tree.verifications.map((v) => ({
              verifierId: v.verifierId,
            })),
          }));
      },
    },
    localBounty: {
      async findMany(args: { where?: Record<string, unknown> } = {}) {
        const where = args.where ?? {};
        const paymentFilter = where.paymentId as { not?: unknown } | undefined;
        const startFilter = where.startDate as { lte?: Date } | undefined;
        const endFilter = where.endDate as { gte?: Date } | undefined;
        return bounties.filter((bounty) => {
          if (paymentFilter?.not === null && bounty.paymentId === null) {
            return false;
          }
          if (
            startFilter?.lte &&
            bounty.startDate.getTime() > startFilter.lte.getTime()
          ) {
            return false;
          }
          if (
            endFilter?.gte &&
            bounty.endDate.getTime() < endFilter.gte.getTime()
          ) {
            return false;
          }
          return true;
        });
      },
    },
    h3CellStats: {
      async findMany(args: { where?: Record<string, unknown> } = {}) {
        const where = args.where ?? {};
        return Array.from(rows.values())
          .filter((row) => {
            if (
              typeof where.resolution === "number" &&
              row.resolution !== where.resolution
            ) {
              return false;
            }
            if (
              typeof where.h3Index === "string" &&
              row.h3Index !== where.h3Index
            ) {
              return false;
            }
            return true;
          })
          .map((row) => ({ ...row }));
      },
      async upsert(args: {
        where: {
          h3Index?: string;
          resolution?: number;
          h3Index_resolution?: { h3Index: string; resolution: number };
        };
        create?: Partial<H3CellStatsRow>;
        update?: Partial<H3CellStatsRow>;
      }) {
        calls.upsert += 1;
        const where = args.where;
        const h3Index =
          where.h3Index_resolution?.h3Index ?? where.h3Index ?? "";
        const resolution = Number(
          where.h3Index_resolution?.resolution ?? where.resolution,
        );
        const key = statKey(resolution, h3Index);
        const existing = rows.get(key);
        const next = existing
          ? { ...existing, ...(args.update ?? {}) }
          : { ...(args.create ?? {}) };
        const row: H3CellStatsRow = {
          ...makeStatRow(h3Index, resolution),
          ...next,
          h3Index,
          resolution,
        };
        rows.set(key, row);
        return { ...row };
      },
      async deleteMany(args: {
        where: { h3Index?: string; resolution?: number };
      }) {
        calls.deleteMany += 1;
        let count = 0;
        for (const [key, row] of rows) {
          if (
            row.h3Index === args.where.h3Index &&
            row.resolution === args.where.resolution
          ) {
            rows.delete(key);
            count += 1;
          }
        }
        return { count };
      },
    },
    hexAdoption: {
      async findMany(args: { where?: Record<string, unknown> } = {}) {
        const where = args.where ?? {};
        return hexAdoptions
          .filter((adoption) => {
            if (
              typeof where.status === "string" &&
              adoption.status !== where.status
            ) {
              return false;
            }
            if (
              typeof where.badgeActive === "boolean" &&
              adoption.badgeActive !== where.badgeActive
            ) {
              return false;
            }
            return true;
          })
          .map((adoption) => ({ h3Res8: adoption.h3Res8 }));
      },
    },
  };
}

function statCounts(row: H3CellStatsRow): H3CellStatsCounts {
  return {
    totalTrees: row.totalTrees,
    pendingVerification: row.pendingVerification,
    verifiedPlantings: row.verifiedPlantings,
    survived90Days: row.survived90Days,
    survived365Days: row.survived365Days,
    activeBounties: row.activeBounties,
    activeParticipants: row.activeParticipants,
    hexAdoptions: row.hexAdoptions ?? 0,
  };
}

function snapshotRows(db: FakeH3StatsDb) {
  return Array.from(db.rows.entries())
    .map(([key, row]) => [key, statCounts(row)] as const)
    .sort(([a], [b]) => a.localeCompare(b));
}

describe("classifyTreeForH3Stats", () => {
  it("treats editable or open-milestone trees as pending verification", () => {
    for (const status of ["PLANTED", "LISTED", "VERIFYING"]) {
      expect(
        classifyTreeForH3Stats({
          status,
          isAuthentic: false,
          milestones: [],
        }).isPendingVerification,
      ).toBe(true);
    }
    for (const milestoneStatus of [
      "OPEN_LOCAL",
      "OPEN_JURY",
      "AI_SCREENING",
      "AI_PENDING_RETRY",
    ]) {
      const result = classifyTreeForH3Stats({
        status: "ESTABLISHED",
        isAuthentic: true,
        milestones: [
          { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
          { stage: "SURVIVAL_90D", status: milestoneStatus },
        ],
      });
      expect(result.isPendingVerification, milestoneStatus).toBe(true);
      expect(result.isVerifiedPlanting, milestoneStatus).toBe(true);
      expect(result.isSurvived90Days, milestoneStatus).toBe(false);
    }
  });

  it("counts legacy v1 authentic trees without milestones as verified plantings only", () => {
    const result = classifyTreeForH3Stats({
      status: "PLANTED",
      isAuthentic: true,
      milestones: [],
    });
    expect(result.isVerifiedPlanting).toBe(false);

    for (const status of [
      "VERIFIED",
      "PLANTERS_PAID",
      "VERIFIERS_PAID",
      "ESTABLISHED",
      "MATURED",
    ]) {
      expect(
        classifyTreeForH3Stats({
          status,
          isAuthentic: true,
          milestones: [],
        }),
        status,
      ).toEqual({
        isPendingVerification: false,
        isVerifiedPlanting: true,
        isSurvived90Days: false,
        isSurvived365Days: false,
      });
    }
  });
});

describe("resolveCellsForTree", () => {
  it("returns all four resolutions from stored H3 fields", () => {
    const h3 = indexTreeLocation(BASE.latitude, BASE.longitude);
    const targets = resolveCellsForTree({
      h3Res6: h3.h3Res6,
      h3Res7: h3.h3Res7,
      h3Res8: h3.h3Res8,
      h3Res9: h3.h3Res9,
    });
    expect(targets).toEqual([
      { h3Index: h3.h3Res6, resolution: 6 },
      { h3Index: h3.h3Res7, resolution: 7 },
      { h3Index: h3.h3Res8, resolution: 8 },
      { h3Index: h3.h3Res9, resolution: 9 },
    ]);
  });

  it("computes missing cells from coordinates when any resolution is missing", () => {
    const h3 = indexTreeLocation(BASE.latitude, BASE.longitude);
    const targets = resolveCellsForTree({
      h3Res6: null,
      h3Res7: h3.h3Res7,
      h3Res8: undefined,
      h3Res9: null,
      latitude: BASE.latitude,
      longitude: BASE.longitude,
    });
    expect(targets).toEqual([
      { h3Index: h3.h3Res6, resolution: 6 },
      { h3Index: h3.h3Res7, resolution: 7 },
      { h3Index: h3.h3Res8, resolution: 8 },
      { h3Index: h3.h3Res9, resolution: 9 },
    ]);
  });

  it("prefers coordinate-derived cells over stale stored H3 fields", () => {
    const expected = indexTreeLocation(BASE.latitude, BASE.longitude);
    const stale = indexTreeLocation(0, 0);
    const targets = resolveCellsForTree({
      h3Res6: stale.h3Res6,
      h3Res7: stale.h3Res7,
      h3Res8: stale.h3Res8,
      h3Res9: stale.h3Res9,
      latitude: BASE.latitude,
      longitude: BASE.longitude,
    });
    expect(targets).toEqual([
      { h3Index: expected.h3Res6, resolution: 6 },
      { h3Index: expected.h3Res7, resolution: 7 },
      { h3Index: expected.h3Res8, resolution: 8 },
      { h3Index: expected.h3Res9, resolution: 9 },
    ]);
  });
});

describe("resolveCellsForBounty & doesBountyCoverCell", () => {
  const res8 = latLngToCell(BASE.latitude, BASE.longitude, 8);
  const res7 = cellToParent(res8, 7);
  const res6 = cellToParent(res8, 6);
  const res9 = latLngToCell(BASE.latitude, BASE.longitude, 9);
  const farRes9 = latLngToCell(0, 0, 9);

  it("emits covered cell, parents, and matching existing res-9 cells", () => {
    const bounty = makeBounty({
      id: "bounty-1",
      h3Resolution: 8,
      h3Coverage: [res8],
    });
    const targets = resolveCellsForBounty(bounty, [res9, farRes9]);
    expect(targets).toEqual(
      expect.arrayContaining([
        { h3Index: res8, resolution: 8 },
        { h3Index: res7, resolution: 7 },
        { h3Index: res6, resolution: 6 },
        { h3Index: res9, resolution: 9 },
      ]),
    );
    expect(targets).toHaveLength(4);
    expect(targets.some((target) => target.h3Index === farRes9)).toBe(false);

    expect(doesBountyCoverCell(bounty, { h3Index: res8, resolution: 8 })).toBe(
      true,
    );
    expect(doesBountyCoverCell(bounty, { h3Index: res7, resolution: 7 })).toBe(
      true,
    );
    expect(doesBountyCoverCell(bounty, { h3Index: res6, resolution: 6 })).toBe(
      true,
    );
    expect(doesBountyCoverCell(bounty, { h3Index: res9, resolution: 9 })).toBe(
      true,
    );
    expect(
      doesBountyCoverCell(bounty, { h3Index: farRes9, resolution: 9 }),
    ).toBe(false);
  });

  it("uses exact boundary fallback for large-radius bounties", () => {
    const bounty = makeBounty({
      id: "bounty-large",
      h3Resolution: null,
      h3Coverage: [],
      centerLatitude: BASE.latitude,
      centerLongitude: BASE.longitude,
      radius: 500,
    });
    expect(doesBountyCoverCell(bounty, { h3Index: res9, resolution: 9 })).toBe(
      true,
    );
    expect(
      doesBountyCoverCell(bounty, { h3Index: farRes9, resolution: 9 }),
    ).toBe(false);
  });

  it("covers a coarse Res-6 cell that straddles a large-radius bounty boundary", () => {
    const cell = latLngToCell(BASE.latitude, BASE.longitude, 6);
    const [cellLat, cellLng] = cellToLatLng(cell);
    const ring = getCellBoundaryRingGeoJson(cell);
    const [vertexLng, vertexLat] = ring[0]!;
    const cosLat = Math.cos((vertexLat * Math.PI) / 180);
    const northKm = (vertexLat - cellLat) * 111.32;
    const eastKm = (vertexLng - cellLng) * 111.32 * cosLat;
    const norm = Math.hypot(northKm, eastKm);
    expect(norm).toBeGreaterThan(0);

    const distanceKm = 80;
    const centerLatitude = vertexLat + (northKm / norm) * distanceKm / 111.32;
    const centerLongitude =
      vertexLng +
      (eastKm / norm) * distanceKm / (111.32 * Math.cos((vertexLat * Math.PI) / 180));
    const vertexDistanceKm = haversineDistanceKm(
      centerLatitude,
      centerLongitude,
      vertexLat,
      vertexLng,
    );
    const cellCenterDistanceKm = haversineDistanceKm(
      centerLatitude,
      centerLongitude,
      cellLat,
      cellLng,
    );
    const radius = vertexDistanceKm + 0.1;

    // Cell center is outside the circle, but a boundary vertex is inside.
    expect(cellCenterDistanceKm).toBeGreaterThan(radius);
    expect(vertexDistanceKm).toBeLessThan(radius);

    const bounty = makeBounty({
      id: "bounty-straddle",
      h3Resolution: null,
      h3Coverage: [],
      centerLatitude,
      centerLongitude,
      radius,
    });
    expect(doesBountyCoverCell(bounty, { h3Index: cell, resolution: 6 })).toBe(
      true,
    );
    expect(
      doesBountyCoverCell(bounty, {
        h3Index: latLngToCell(0, 0, 6),
        resolution: 6,
      }),
    ).toBe(false);
  });
});

describe("recomputeH3CellStats", () => {
  it("is idempotent and deduplicates active participants across plantings and verifications", async () => {
    const trees: FakeTree[] = [
      makeTree({ id: "tree-1", planterId: "user-a" }),
      makeTree({ id: "tree-2", planterId: "user-a" }),
      makeTree({ id: "tree-3", planterId: "user-a" }),
      makeTree({
        id: "tree-4",
        planterId: "user-b",
        verifications: [{ verifierId: "user-a" }],
      }),
      makeTree({
        id: "tree-5",
        planterId: "user-b",
        verifications: [{ verifierId: "user-a" }],
      }),
    ];
    const db = createFakeDb({ trees });
    const targets = resolveCellsForTree(trees[0]);

    const first = await recomputeH3CellStats(db, targets, NOW);
    expect(first).toEqual({ upserted: 4, deleted: 0 });
    const firstSnapshot = snapshotRows(db);
    expect(firstSnapshot).toHaveLength(4);
    for (const [, counts] of firstSnapshot) {
      expect(counts).toEqual({
        totalTrees: 5,
        pendingVerification: 5,
        verifiedPlantings: 0,
        survived90Days: 0,
        survived365Days: 0,
        activeBounties: 0,
        activeParticipants: 2,
        hexAdoptions: 0,
      });
    }

    const second = await recomputeH3CellStats(db, targets, NOW);
    expect(second).toEqual({ upserted: 4, deleted: 0 });
    expect(snapshotRows(db)).toEqual(firstSnapshot);
  });

  it("tracks lifecycle transitions across resolutions 6, 7, 8, 9 and deletes stale rows on archive", async () => {
    const tree = makeTree({
      id: "tree-lifecycle",
      planterId: "planter-1",
      status: "PLANTED",
    });
    const db = createFakeDb({ trees: [tree] });
    const targets = resolveCellsForTree(tree);
    expect(targets.map((target) => target.resolution)).toEqual([6, 7, 8, 9]);

    const assertAllResolutions = async (
      expected: Partial<H3CellStatsCounts>,
    ) => {
      await recomputeH3CellStats(db, targets, NOW);
      for (const target of targets) {
        const row = db.rows.get(statKey(target.resolution, target.h3Index));
        expect(row, `res ${target.resolution}`).toBeDefined();
        expect(statCounts(row!)).toEqual({
          totalTrees: expected.totalTrees ?? 0,
          pendingVerification: expected.pendingVerification ?? 0,
          verifiedPlantings: expected.verifiedPlantings ?? 0,
          survived90Days: expected.survived90Days ?? 0,
          survived365Days: expected.survived365Days ?? 0,
          activeBounties: 0,
          activeParticipants: 1,
          hexAdoptions: 0,
        });
      }
    };

    await assertAllResolutions({
      totalTrees: 1,
      pendingVerification: 1,
    });

    tree.status = "ESTABLISHED";
    tree.isAuthentic = true;
    tree.milestones = [
      {
        stage: "PLANTING",
        status: "VERIFIED_AUTHENTIC",
        verifications: [],
      },
    ];
    await assertAllResolutions({
      totalTrees: 1,
      verifiedPlantings: 1,
    });

    tree.milestones = [
      ...tree.milestones,
      {
        stage: "SURVIVAL_90D",
        status: "VERIFIED_AUTHENTIC",
        verifications: [],
      },
    ];
    await assertAllResolutions({
      totalTrees: 1,
      verifiedPlantings: 1,
      survived90Days: 1,
    });

    tree.milestones = [
      ...tree.milestones,
      {
        stage: "SURVIVAL_365D",
        status: "VERIFIED_AUTHENTIC",
        verifications: [],
      },
    ];
    await assertAllResolutions({
      totalTrees: 1,
      verifiedPlantings: 1,
      survived90Days: 1,
      survived365Days: 1,
    });

    tree.archivedAt = NOW;
    const archived = await recomputeH3CellStats(db, targets, NOW);
    expect(archived.deleted).toBe(4);
    expect(db.rows.size).toBe(0);

    // Re-running after deletion is safe and stays empty.
    const repeat = await recomputeH3CellStats(db, targets, NOW);
    expect(repeat).toEqual({ upserted: 0, deleted: 0 });
    expect(db.rows.size).toBe(0);
  });

  it("counts active participants from milestone and legacy verifiers", async () => {
    const tree = makeTree({
      id: "tree-legacy",
      planterId: "planter-1",
      status: "VERIFIED",
      isAuthentic: true,
      verifications: [{ verifierId: "legacy-verifier" }],
      milestones: [],
    });
    const db = createFakeDb({ trees: [tree] });
    const targets = resolveCellsForTree(tree);

    await recomputeH3CellStats(db, targets, NOW);
    for (const target of targets) {
      const row = db.rows.get(statKey(target.resolution, target.h3Index));
      expect(statCounts(row!)).toEqual({
        totalTrees: 1,
        pendingVerification: 0,
        verifiedPlantings: 1,
        survived90Days: 0,
        survived365Days: 0,
        activeBounties: 0,
        activeParticipants: 2,
        hexAdoptions: 0,
      });
    }

    const milestoneTree = makeTree({
      id: "tree-milestone",
      planterId: "planter-2",
      status: "ESTABLISHED",
      isAuthentic: true,
      milestones: [
        {
          stage: "PLANTING",
          status: "VERIFIED_AUTHENTIC",
          verifications: [
            { verifierId: "verifier-1" },
            { verifierId: "verifier-2" },
          ],
        },
      ],
      verifications: [{ verifierId: "legacy-verifier" }],
    });
    const milestoneDb = createFakeDb({ trees: [milestoneTree] });
    const milestoneTargets = resolveCellsForTree(milestoneTree);
    await recomputeH3CellStats(milestoneDb, milestoneTargets, NOW);
    for (const target of milestoneTargets) {
      const row = milestoneDb.rows.get(
        statKey(target.resolution, target.h3Index),
      );
      expect(row?.activeParticipants).toBe(4);
      expect(row?.verifiedPlantings).toBe(1);
    }
  });

  it("increments activeBounties at covered res-8, parent res-7, parent res-6, and res-9 cells while excluding expired and unfunded bounties", async () => {
    const tree = makeTree({
      id: "tree-bounty",
      planterId: "planter-1",
      status: "ESTABLISHED",
      isAuthentic: true,
      milestones: [
        {
          stage: "PLANTING",
          status: "VERIFIED_AUTHENTIC",
          verifications: [],
        },
      ],
    });
    const res8 = latLngToCell(BASE.latitude, BASE.longitude, 8);
    const activeBounty = makeBounty({
      id: "bounty-active",
      h3Resolution: 8,
      h3Coverage: [res8],
    });
    const expiredBounty = makeBounty({
      id: "bounty-expired",
      h3Resolution: 8,
      h3Coverage: [res8],
      endDate: new Date(NOW.getTime() - 1000),
    });
    const unfundedBounty = makeBounty({
      id: "bounty-unfunded",
      h3Resolution: 8,
      h3Coverage: [res8],
      paymentId: null,
    });
    const futureBounty = makeBounty({
      id: "bounty-future",
      h3Resolution: 8,
      h3Coverage: [res8],
      startDate: new Date(NOW.getTime() + 86_400_000),
    });
    const db = createFakeDb({
      trees: [tree],
      bounties: [activeBounty, expiredBounty, unfundedBounty, futureBounty],
    });
    const targets = resolveCellsForTree(tree);

    await recomputeH3CellStats(db, targets, NOW);
    for (const target of targets) {
      const row = db.rows.get(statKey(target.resolution, target.h3Index));
      expect(row?.activeBounties, `res ${target.resolution}`).toBe(1);
    }

    // Only inactive bounties -> activeBounties returns to 0.
    const inactiveDb = createFakeDb({
      trees: [tree],
      bounties: [expiredBounty, unfundedBounty, futureBounty],
    });
    await recomputeH3CellStats(inactiveDb, targets, NOW);
    for (const target of targets) {
      const row = inactiveDb.rows.get(
        statKey(target.resolution, target.h3Index),
      );
      expect(row?.activeBounties, `res ${target.resolution}`).toBe(0);
    }
  });

  it("counts large-radius bounties through the exact boundary check", async () => {
    const tree = makeTree({
      id: "tree-large",
      planterId: "planter-1",
      status: "ESTABLISHED",
      isAuthentic: true,
      milestones: [
        {
          stage: "PLANTING",
          status: "VERIFIED_AUTHENTIC",
          verifications: [],
        },
      ],
    });
    const largeBounty = makeBounty({
      id: "bounty-large",
      h3Resolution: null,
      h3Coverage: [],
      centerLatitude: BASE.latitude,
      centerLongitude: BASE.longitude,
      radius: 500,
    });
    const db = createFakeDb({ trees: [tree], bounties: [largeBounty] });
    const targets = resolveCellsForTree(tree);

    await recomputeH3CellStats(db, targets, NOW);
    for (const target of targets) {
      const row = db.rows.get(statKey(target.resolution, target.h3Index));
      expect(row?.activeBounties, `res ${target.resolution}`).toBe(1);
    }
  });
});

describe("reconcileAllH3CellStats", () => {
  it("produces identical counts to recomputeH3CellStats for unbackfilled null-H3 trees", async () => {
    const base = makeTree({
      id: "tree-null-h3",
      planterId: "planter-1",
      status: "ESTABLISHED",
      isAuthentic: true,
      milestones: [
        {
          stage: "PLANTING",
          status: "VERIFIED_AUTHENTIC",
          verifications: [{ verifierId: "verifier-1" }],
        },
      ],
    });
    const tree: FakeTree = {
      ...base,
      latitude: BASE.latitude,
      longitude: BASE.longitude,
      h3Res6: null,
      h3Res7: null,
      h3Res8: null,
      h3Res9: null,
    };
    const targets = resolveCellsForTree(tree);
    expect(targets).toHaveLength(4);

    const recomputeDb = createFakeDb({ trees: [tree] });
    await recomputeH3CellStats(recomputeDb, targets, NOW);

    const reconcileDb = createFakeDb({ trees: [tree] });
    const result = await reconcileAllH3CellStats(reconcileDb, {
      apply: true,
      now: NOW,
    });

    expect(result.created).toBe(4);
    expect(snapshotRows(reconcileDb)).toEqual(snapshotRows(recomputeDb));
    expect(snapshotRows(recomputeDb)).toHaveLength(4);
    for (const [, counts] of snapshotRows(recomputeDb)) {
      expect(counts).toEqual({
        totalTrees: 1,
        pendingVerification: 0,
        verifiedPlantings: 1,
        survived90Days: 0,
        survived365Days: 0,
        activeBounties: 0,
        activeParticipants: 2,
        hexAdoptions: 0,
      });
    }
  });

  it("counts ACTIVE badgeActive HexAdoption rows at Res-8 and rolls up to Res-7/6 parents", async () => {
    const res8 = latLngToCell(BASE.latitude, BASE.longitude, 8);
    const res7 = cellToParent(res8, 7);
    const res6 = cellToParent(res8, 6);
    const farRes8 = latLngToCell(0, 0, 8);
    const adoption = { status: "ACTIVE" as const, badgeActive: true };
    const db = createFakeDb({
      trees: [],
      hexAdoptions: [
        { ...adoption, h3Res8: res8 },
        { ...adoption, h3Res8: res8 },
        { ...adoption, h3Res8: farRes8 },
        { ...adoption, h3Res8: farRes8, badgeActive: false },
        {
          ...adoption,
          h3Res8: farRes8,
          status: "PENDING",
        },
      ],
    });
    const targets = [
      { h3Index: res8, resolution: 8 as const },
      { h3Index: res7, resolution: 7 as const },
      { h3Index: res6, resolution: 6 as const },
    ];

    await recomputeH3CellStats(db, targets, NOW);
    expect(db.rows.get(statKey(8, res8))?.hexAdoptions).toBe(2);
    expect(db.rows.get(statKey(7, res7))?.hexAdoptions).toBe(2);
    expect(db.rows.get(statKey(6, res6))?.hexAdoptions).toBe(2);

    const reconcileDb = createFakeDb({
      trees: [],
      hexAdoptions: [{ ...adoption, h3Res8: res8 }],
    });
    const result = await reconcileAllH3CellStats(reconcileDb, {
      apply: true,
      now: NOW,
    });
    expect(result.created).toBe(3);
    expect(reconcileDb.rows.get(statKey(8, res8))?.hexAdoptions).toBe(1);
    expect(reconcileDb.rows.get(statKey(7, res7))?.hexAdoptions).toBe(1);
    expect(reconcileDb.rows.get(statKey(6, res6))?.hexAdoptions).toBe(1);
  });

  it("detects missing, mismatched, and stale rows in dry-run without writes, repairs on apply, and converges to zero diffs", async () => {
    const tree = makeTree({
      id: "tree-reconcile",
      planterId: "planter-1",
      status: "ESTABLISHED",
      isAuthentic: true,
      milestones: [
        {
          stage: "PLANTING",
          status: "VERIFIED_AUTHENTIC",
          verifications: [{ verifierId: "verifier-1" }],
        },
      ],
    });
    const [target6, target7, target8, target9] = resolveCellsForTree(tree);

    const staleCell = latLngToCell(0, 0, 7);
    expect(isValidCell(staleCell) && getResolution(staleCell) === 7).toBe(true);

    const existing = [
      makeStatRow(target9.h3Index, target9.resolution, {
        totalTrees: 1,
        verifiedPlantings: 1,
        activeParticipants: 2,
      }),
      makeStatRow(target8.h3Index, target8.resolution, {
        totalTrees: 99,
        verifiedPlantings: 1,
      }),
      makeStatRow(staleCell, 7, {
        totalTrees: 3,
        pendingVerification: 3,
        activeParticipants: 3,
      }),
    ];
    const db = createFakeDb({ trees: [tree], stats: existing });
    const before = snapshotRows(db);

    const dryRun = await reconcileAllH3CellStats(db, {
      apply: false,
      now: NOW,
    });
    expect(dryRun.mode).toBe("dry-run");
    expect(dryRun.expectedCells).toBe(4);
    expect(dryRun.existingCells).toBe(3);
    expect(dryRun.matched).toBe(1);
    expect(dryRun.mismatched).toBe(1);
    expect(dryRun.missing).toBe(2);
    expect(dryRun.stale).toBe(1);
    expect(dryRun.created).toBe(0);
    expect(dryRun.updated).toBe(0);
    expect(dryRun.deleted).toBe(0);
    expect(dryRun.diffs).toHaveLength(4);
    expect(db.calls.upsert).toBe(0);
    expect(db.calls.deleteMany).toBe(0);
    expect(snapshotRows(db)).toEqual(before);

    const apply = await reconcileAllH3CellStats(db, {
      apply: true,
      now: NOW,
    });
    expect(apply.mode).toBe("apply");
    expect(apply.matched).toBe(1);
    expect(apply.mismatched).toBe(1);
    expect(apply.missing).toBe(2);
    expect(apply.stale).toBe(1);
    expect(apply.created).toBe(2);
    expect(apply.updated).toBe(1);
    expect(apply.deleted).toBe(1);
    expect(db.calls.upsert).toBe(3);
    expect(db.calls.deleteMany).toBe(1);
    expect(db.rows.has(statKey(7, staleCell))).toBe(false);
    expect(db.rows.size).toBe(4);
    for (const target of [target6, target7, target8, target9]) {
      const row = db.rows.get(statKey(target.resolution, target.h3Index));
      expect(statCounts(row!)).toEqual({
        totalTrees: 1,
        pendingVerification: 0,
        verifiedPlantings: 1,
        survived90Days: 0,
        survived365Days: 0,
        activeBounties: 0,
        activeParticipants: 2,
        hexAdoptions: 0,
      });
    }

    const repeat = await reconcileAllH3CellStats(db, {
      apply: false,
      now: NOW,
    });
    expect(repeat.mode).toBe("dry-run");
    expect(repeat.expectedCells).toBe(4);
    expect(repeat.existingCells).toBe(4);
    expect(repeat.matched).toBe(4);
    expect(repeat.mismatched).toBe(0);
    expect(repeat.missing).toBe(0);
    expect(repeat.stale).toBe(0);
    expect(repeat.created).toBe(0);
    expect(repeat.updated).toBe(0);
    expect(repeat.deleted).toBe(0);
    expect(repeat.diffs).toEqual([]);
  });
});
