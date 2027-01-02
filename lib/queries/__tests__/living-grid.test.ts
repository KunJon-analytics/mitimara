import { cellToLatLng } from "h3-js";
import { describe, expect, it, vi } from "vitest";

import { getPublicLocation, indexTreeLocation } from "@/lib/geo/h3";
import type {
  H3CellStatsCounts,
  H3StatsBountyRecord,
  H3StatsTreeRecord,
} from "@/lib/geo/stats";
import {
  LIVING_GRID_DEFAULT_LIMIT,
  LIVING_GRID_DETAIL_DEFAULT_LIMIT,
  LIVING_GRID_DETAIL_MAX_LIMIT,
  LIVING_GRID_MAX_LIMIT,
  clampLivingGridDetailLimit,
  clampLivingGridLimit,
  queryLivingGridCellDetail,
  queryLivingGridCells,
} from "@/lib/queries/geo/living-grid";
import { buildPublicListingOrFilter } from "@/lib/queries/trees/shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date("2027-01-01T12:00:00.000Z");

const BASE = { latitude: 6.5244, longitude: 3.3792 };
const RAW_LAT = 6.524379;
const RAW_LNG = 3.379206;
const LAGOS = indexTreeLocation(RAW_LAT, RAW_LNG);
const NAIROBI = indexTreeLocation(-1.2921, 36.8219);
const OTHER = indexTreeLocation(51.5074, -0.1278);

type FakeMilestone = {
  stage: string;
  status: string;
  verifications?: { verifierId: string }[];
};

type FakeTree = H3StatsTreeRecord & {
  id: string;
  archivedAt?: Date | null;
  createdAt: Date;
  status: string;
  isAuthentic: boolean;
  isPublicExactPin?: boolean | null;
  latitude: number;
  longitude: number;
  h3Res6: string;
  h3Res7: string;
  h3Res8: string;
  h3Res9: string;
  milestones: FakeMilestone[];
  verifications: { verifierId: string }[];
  speciesName?: string | null;
  planter?: { username: string };
  mediaEvidence?: { url: string }[];
  localBounty?: { id: string; title: string } | null;
  _count?: { verifications: number };
};

type FakeBounty = H3StatsBountyRecord & {
  id: string;
  title: string;
  mode: string;
  endDate: Date;
  totalBounty: number;
  paymentId: string | null;
  startDate: Date;
};

type FakeStatsRow = H3CellStatsCounts & {
  h3Index: string;
  resolution: number;
  updatedAt?: Date;
};

function makeStatsRow(
  h3Index: string,
  resolution: number,
  overrides: Partial<FakeStatsRow> = {},
): FakeStatsRow {
  return {
    h3Index,
    resolution,
    totalTrees: 0,
    pendingVerification: 0,
    verifiedPlantings: 0,
    survived90Days: 0,
    survived365Days: 0,
    activeBounties: 0,
    activeParticipants: 0,
    hexAdoptions: 0,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeTree(
  id: string,
  index: { h3Res6: string; h3Res7: string; h3Res8: string; h3Res9: string },
  overrides: Partial<FakeTree> = {},
): FakeTree {
  return {
    id,
    planterId: "planter-1",
    archivedAt: null,
    createdAt: new Date(NOW.getTime() - 5 * DAY_MS),
    status: "PLANTED",
    isAuthentic: false,
    h3Res6: index.h3Res6,
    h3Res7: index.h3Res7,
    h3Res8: index.h3Res8,
    h3Res9: index.h3Res9,
    latitude: RAW_LAT,
    longitude: RAW_LNG,
    milestones: [],
    verifications: [],
    speciesName: "Oak",
    planter: { username: "alice" },
    mediaEvidence: [{ url: "https://res.cloudinary.com/demo/oak.jpg" }],
    localBounty: null,
    _count: { verifications: 0 },
    ...overrides,
  };
}

function makeBounty(
  id: string,
  overrides: Partial<FakeBounty> = {},
): FakeBounty {
  return {
    id,
    title: "Lagos Grove",
    mode: "SURVIVAL_ESCROW",
    endDate: new Date(NOW.getTime() + 10 * DAY_MS),
    totalBounty: 25,
    paymentId: `pay-${id}`,
    startDate: new Date(NOW.getTime() - 2 * DAY_MS),
    h3Coverage: [LAGOS.h3Res8],
    h3Resolution: 8,
    centerLatitude: BASE.latitude,
    centerLongitude: BASE.longitude,
    radius: 5,
    boundaryGeoJson: null,
    ...overrides,
  };
}

function matchesGtCondition(
  value: unknown,
  condition: unknown,
): boolean {
  if (
    condition &&
    typeof condition === "object" &&
    "gt" in condition &&
    typeof (condition as { gt?: unknown }).gt === "number"
  ) {
    return (
      typeof value === "number" && value > (condition as { gt: number }).gt
    );
  }
  return true;
}

function matchesClause(
  row: Record<string, unknown>,
  clause: Record<string, unknown>,
): boolean {
  for (const [key, expected] of Object.entries(clause)) {
    if (
      expected &&
      typeof expected === "object" &&
      "in" in expected &&
      Array.isArray((expected as { in?: unknown[] }).in)
    ) {
      if (
        !(expected as { in: unknown[] }).in.includes(row[key])
      ) {
        return false;
      }
      continue;
    }
    if (expected === null) {
      if (row[key] !== null && row[key] !== undefined) return false;
      continue;
    }
    if (key === "createdAt" || key === "startDate" || key === "endDate") {
      const rowDate = new Date(String(row[key]));
      const expectedObject = expected as { gte?: Date; lte?: Date };
      if (expectedObject.gte && rowDate.getTime() < expectedObject.gte.getTime()) {
        return false;
      }
      if (expectedObject.lte && rowDate.getTime() > expectedObject.lte.getTime()) {
        return false;
      }
      continue;
    }
    if (key === "paymentId") {
      if (
        expected &&
        typeof expected === "object" &&
        "not" in expected &&
        (expected as { not?: unknown }).not === null &&
        row.paymentId === null
      ) {
        return false;
      }
      continue;
    }
    if (expected && typeof expected === "object") {
      if (!matchesGtCondition(row[key], expected)) return false;
      continue;
    }
    if (row[key] !== expected) return false;
  }
  return true;
}

function createLivingGridDb(seed: {
  trees?: FakeTree[];
  bounties?: FakeBounty[];
  stats?: FakeStatsRow[];
}) {
  const trees = seed.trees ?? [];
  const bounties = seed.bounties ?? [];
  const stats = seed.stats ?? [];

  const treeFindMany = vi.fn(
    async (args: { where?: Record<string, unknown> } = {}) => {
      const where = args.where ?? {};
      return trees
        .filter((tree) => {
          if (!matchesClause(tree as unknown as Record<string, unknown>, where)) {
            return false;
          }
          const or = where.OR as Record<string, unknown>[] | undefined;
          if (Array.isArray(or)) {
            const matched = or.some((clause) => {
              const clauseCopy = { ...clause };
              const h3Key = Object.keys(clauseCopy).find((key) =>
                key.startsWith("h3Res"),
              );
              if (h3Key) {
                const value = clauseCopy[h3Key];
                delete clauseCopy[h3Key];
                if (tree[h3Key as keyof FakeTree] !== value) return false;
              }
              return matchesClause(
                tree as unknown as Record<string, unknown>,
                clauseCopy,
              );
            });
            if (!matched) return false;
          }
          return true;
        })
        .map((tree) => ({ ...tree }));
    },
  );

  const bountyFindMany = vi.fn(
    async (args: { where?: Record<string, unknown> } = {}) => {
      const where = args.where ?? {};
      return bounties
        .filter((bounty) =>
          matchesClause(bounty as unknown as Record<string, unknown>, where),
        )
        .map((bounty) => ({ ...bounty }));
    },
  );

  const statsFindMany = vi.fn(
    async (args: { where?: Record<string, unknown> } = {}) => {
      const where = args.where ?? {};
      return stats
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
          for (const field of [
            "activeBounties",
            "pendingVerification",
            "verifiedPlantings",
            "survived90Days",
            "survived365Days",
            "totalTrees",
          ] as const) {
            if (
              where[field] !== undefined &&
              !matchesGtCondition(row[field], where[field])
            ) {
              return false;
            }
          }
          const or = where.OR as Record<string, unknown>[] | undefined;
          if (
            Array.isArray(or) &&
            !or.some((clause) => matchesClause(row as unknown as Record<string, unknown>, clause))
          ) {
            return false;
          }
          return true;
        })
        .map((row) => ({ ...row }));
    },
  );

  return {
    tree: { findMany: treeFindMany },
    localBounty: { findMany: bountyFindMany },
    h3CellStats: { findMany: statsFindMany },
  };
}

function lastArgs(mock: ReturnType<typeof vi.fn>) {
  return mock.mock.calls[mock.mock.calls.length - 1]?.[0] as Record<
    string,
    unknown
  >;
}

describe("queryLivingGridCells (pre-aggregated H3CellStats)", () => {
  it("reads H3CellStats for resolution, orders by totalTrees desc, and maps cell state", async () => {
    const db = createLivingGridDb({
      stats: [
        makeStatsRow(LAGOS.h3Res8, 8, {
          totalTrees: 5,
          pendingVerification: 0,
          verifiedPlantings: 2,
          survived90Days: 1,
          survived365Days: 0,
          activeBounties: 1,
          activeParticipants: 4,
          updatedAt: new Date("2027-01-01T10:00:00.000Z"),
        }),
        makeStatsRow(NAIROBI.h3Res8, 8, {
          totalTrees: 2,
          pendingVerification: 1,
          activeParticipants: 2,
        }),
        makeStatsRow(LAGOS.h3Res7, 7, { totalTrees: 99 }),
      ],
    });

    const result = await queryLivingGridCells(db, {
      resolution: 8,
      now: NOW,
    });

    expect(result.resolution).toBe(8);
    expect(result.totalMatching).toBe(2);
    expect(result.truncated).toBe(false);
    expect(result.cells.map((cell) => cell.h3Index)).toEqual([
      LAGOS.h3Res8,
      NAIROBI.h3Res8,
    ]);
    expect(result.cells[0]).toMatchObject({
      h3Index: LAGOS.h3Res8,
      resolution: 8,
      state: "growing",
      hasActiveBounty: true,
      totalTrees: 5,
      pendingVerification: 0,
      verifiedPlantings: 2,
      survived90Days: 1,
      survived365Days: 0,
      activeBounties: 1,
      activeParticipants: 4,
      updatedAt: "2027-01-01T10:00:00.000Z",
    });
    expect(result.cells[0].zoneCode).toMatch(/^H3-/);
    expect(result.cells[1]).toMatchObject({
      state: "needs_check",
      hasActiveBounty: false,
    });

    const args = lastArgs(db.h3CellStats.findMany);
    expect(args.where).toMatchObject({
      resolution: 8,
      OR: [{ totalTrees: { gt: 0 } }, { activeBounties: { gt: 0 } }],
    });
    expect(args.orderBy).toEqual({ totalTrees: "desc" });
    expect(args.take).toBe(LIVING_GRID_DEFAULT_LIMIT + 1);
    expect(db.tree.findMany).not.toHaveBeenCalled();
  });

  it("bounds H3CellStats reads with limit + 1 without bbox and min(2000, limit * 8) with bbox", async () => {
    const db = createLivingGridDb({ stats: [] });

    await queryLivingGridCells(db, { resolution: 8, limit: 10, now: NOW });
    expect(lastArgs(db.h3CellStats.findMany).take).toBe(11);

    await queryLivingGridCells(db, {
      resolution: 8,
      limit: 10,
      bbox: [2.5, 5.5, 5.5, 7.5],
      now: NOW,
    });
    expect(lastArgs(db.h3CellStats.findMany).take).toBe(80);

    await queryLivingGridCells(db, {
      resolution: 8,
      limit: 500,
      bbox: [2.5, 5.5, 5.5, 7.5],
      now: NOW,
    });
    expect(lastArgs(db.h3CellStats.findMany).take).toBe(2000);
  });

  it("applies activeBountiesOnly, stage, and limit clamping with truncation", async () => {
    const db = createLivingGridDb({
      stats: [
        makeStatsRow(LAGOS.h3Res8, 8, {
          totalTrees: 5,
          pendingVerification: 1,
          verifiedPlantings: 2,
          activeBounties: 1,
        }),
        makeStatsRow(NAIROBI.h3Res8, 8, {
          totalTrees: 3,
          pendingVerification: 1,
          verifiedPlantings: 1,
        }),
        makeStatsRow(OTHER.h3Res8, 8, { totalTrees: 1 }),
      ],
    });

    const limited = await queryLivingGridCells(db, {
      resolution: 8,
      activeBountiesOnly: true,
      stage: "needs_check",
      limit: 1,
      now: NOW,
    });
    expect(limited.totalMatching).toBe(1);
    expect(limited.truncated).toBe(false);
    expect(limited.cells.map((cell) => cell.h3Index)).toEqual([LAGOS.h3Res8]);
    const where = lastArgs(db.h3CellStats.findMany).where as Record<
      string,
      unknown
    >;
    expect(where.activeBounties).toEqual({ gt: 0 });
    expect(where.pendingVerification).toEqual({ gt: 0 });

    const truncated = await queryLivingGridCells(db, {
      resolution: 8,
      limit: 1,
      now: NOW,
    });
    expect(truncated.cells).toHaveLength(1);
    expect(truncated.totalMatching).toBe(3);
    expect(truncated.truncated).toBe(true);
  });

  it("filters by viewport bbox cell center including antimeridian wrapping", async () => {
    const east = indexTreeLocation(0, 179.9);
    const west = indexTreeLocation(0, -179.9);
    const eastLng = cellToLatLng(east.h3Res6)[1];
    const westLng = cellToLatLng(west.h3Res6)[1];

    const db = createLivingGridDb({
      stats: [
        makeStatsRow(LAGOS.h3Res8, 8, { totalTrees: 3 }),
        makeStatsRow(NAIROBI.h3Res8, 8, { totalTrees: 2 }),
        makeStatsRow(east.h3Res6, 6, { totalTrees: 2 }),
        makeStatsRow(west.h3Res6, 6, { totalTrees: 1 }),
      ],
    });

    const lagosBox = await queryLivingGridCells(db, {
      resolution: 8,
      bbox: [2.5, 5.5, 5.5, 7.5],
      now: NOW,
    });
    expect(lagosBox.cells.map((cell) => cell.h3Index)).toEqual([LAGOS.h3Res8]);

    const wrapped = await queryLivingGridCells(db, {
      resolution: 6,
      bbox: [170, -20, -170, 20],
      now: NOW,
    });
    expect(wrapped.cells.map((cell) => cell.h3Index).sort()).toEqual(
      [east.h3Res6, west.h3Res6].sort(),
    );
    expect(eastLng).toBeGreaterThan(170);
    expect(westLng).toBeLessThan(-170);

    const notWrapped = await queryLivingGridCells(db, {
      resolution: 6,
      bbox: [0, -20, 10, 20],
      now: NOW,
    });
    expect(notWrapped.cells).toEqual([]);
  });

  it("clamps limits to the documented default and bounds", () => {
    expect(LIVING_GRID_DEFAULT_LIMIT).toBe(200);
    expect(LIVING_GRID_MAX_LIMIT).toBe(500);
    expect(LIVING_GRID_DETAIL_DEFAULT_LIMIT).toBe(12);
    expect(LIVING_GRID_DETAIL_MAX_LIMIT).toBe(30);
    expect(clampLivingGridLimit(undefined)).toBe(200);
    expect(clampLivingGridLimit(0)).toBe(1);
    expect(clampLivingGridLimit(999)).toBe(500);
    expect(clampLivingGridDetailLimit(undefined)).toBe(12);
    expect(clampLivingGridDetailLimit(0)).toBe(1);
    expect(clampLivingGridDetailLimit(99)).toBe(30);
  });
});

describe("queryLivingGridCells (time-range recomputation)", () => {
  function seedTimeRangeDb() {
    const pendingTree = makeTree("pending", LAGOS, {
      status: "VERIFYING",
      planterId: "planter-1",
    });
    const verifiedTree = makeTree("verified", LAGOS, {
      status: "ESTABLISHED",
      isAuthentic: true,
      planterId: "planter-2",
      milestones: [
        {
          stage: "PLANTING",
          status: "VERIFIED_AUTHENTIC",
          verifications: [{ verifierId: "verifier-1" }],
        },
      ],
    });
    const survivorTree = makeTree("survivor", LAGOS, {
      status: "ESTABLISHED",
      isAuthentic: true,
      planterId: "planter-1",
      milestones: [
        { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
        { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
      ],
    });
    const matureTree = makeTree("mature", LAGOS, {
      status: "ESTABLISHED",
      isAuthentic: true,
      planterId: "planter-3",
      milestones: [
        { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
        { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
        { stage: "SURVIVAL_365D", status: "VERIFIED_AUTHENTIC" },
      ],
    });
    const oldTree = makeTree("old", NAIROBI, {
      status: "ESTABLISHED",
      isAuthentic: true,
      latitude: -1.2921,
      longitude: 36.8219,
      createdAt: new Date(NOW.getTime() - 45 * DAY_MS),
      milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
    });
    const archivedTree = makeTree("archived", NAIROBI, {
      archivedAt: new Date(NOW.getTime() - DAY_MS),
      status: "ESTABLISHED",
      isAuthentic: true,
      latitude: -1.2921,
      longitude: 36.8219,
      milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
    });
    const nairobiRecent = makeTree("nairobi", NAIROBI, {
      status: "LISTED",
      planterId: "planter-4",
      latitude: -1.2921,
      longitude: 36.8219,
    });
    const bounty = makeBounty("b1", {
      h3Coverage: [LAGOS.h3Res8, OTHER.h3Res8],
    });
    const expiredBounty = makeBounty("b-old", {
      endDate: new Date(NOW.getTime() - DAY_MS),
    });
    const unpaidBounty = makeBounty("b-unpaid", { paymentId: null });

    return createLivingGridDb({
      trees: [
        pendingTree,
        verifiedTree,
        survivorTree,
        matureTree,
        oldTree,
        archivedTree,
        nairobiRecent,
      ],
      bounties: [bounty, expiredBounty, unpaidBounty],
    });
  }

  it("aggregates recent unarchived trees and active funded bounties via lib/geo/stats helpers", async () => {
    const db = seedTimeRangeDb();

    const result = await queryLivingGridCells(db, {
      resolution: 8,
      timeRange: "30d",
      now: NOW,
    });

    const args = lastArgs(db.tree.findMany);
    expect(args.where).toMatchObject({
      archivedAt: null,
      OR: buildPublicListingOrFilter(),
    });
    expect(
      (args.where as { createdAt: { gte: Date } }).createdAt.gte.toISOString(),
    ).toBe(new Date(NOW.getTime() - 30 * DAY_MS).toISOString());
    expect(args.take).toBe(2500);
    expect(lastArgs(db.localBounty.findMany).where).toMatchObject({
      paymentId: { not: null },
      startDate: { lte: NOW },
      endDate: { gte: NOW },
    });

    const lagos = result.cells.find((cell) => cell.h3Index === LAGOS.h3Res8);
    expect(lagos).toMatchObject({
      totalTrees: 4,
      pendingVerification: 1,
      verifiedPlantings: 3,
      survived90Days: 2,
      survived365Days: 1,
      activeBounties: 1,
      activeParticipants: 4,
      hasActiveBounty: true,
      state: "needs_check",
      updatedAt: NOW.toISOString(),
    });

    const sponsored = result.cells.find(
      (cell) => cell.h3Index === OTHER.h3Res8,
    );
    expect(sponsored).toMatchObject({
      totalTrees: 0,
      activeBounties: 1,
      activeParticipants: 0,
      hasActiveBounty: true,
      state: "sponsored",
    });

    const nairobi = result.cells.find(
      (cell) => cell.h3Index === NAIROBI.h3Res8,
    );
    expect(nairobi).toMatchObject({
      totalTrees: 1,
      pendingVerification: 1,
      activeBounties: 0,
      state: "needs_check",
    });

    const confirmedOnly = await queryLivingGridCells(db, {
      resolution: 8,
      timeRange: "30d",
      stage: "confirmed_planting",
      now: NOW,
    });
    expect(confirmedOnly.cells.map((cell) => cell.h3Index)).toEqual([
      LAGOS.h3Res8,
    ]);

    const bountyOnly = await queryLivingGridCells(db, {
      resolution: 8,
      timeRange: "30d",
      activeBountiesOnly: true,
      now: NOW,
    });
    expect(bountyOnly.cells.map((cell) => cell.h3Index).sort()).toEqual(
      [LAGOS.h3Res8, OTHER.h3Res8].sort(),
    );

    const limited = await queryLivingGridCells(db, {
      resolution: 8,
      timeRange: "30d",
      limit: 1,
      now: NOW,
    });
    expect(limited.cells).toHaveLength(1);
    expect(limited.totalMatching).toBe(3);
    expect(limited.truncated).toBe(true);
  });

  it("uses 90d and 1y cutoffs for older time ranges", async () => {
    const db = seedTimeRangeDb();

    for (const [timeRange, days] of [
      ["30d", 30],
      ["90d", 90],
      ["1y", 365],
    ] as const) {
      await queryLivingGridCells(db, {
        resolution: 8,
        timeRange,
        now: NOW,
      });
      const where = lastArgs(db.tree.findMany).where as {
        createdAt: { gte: Date };
        OR: unknown;
      };
      expect(where.createdAt.gte.toISOString()).toBe(
        new Date(NOW.getTime() - days * DAY_MS).toISOString(),
      );
      expect(where.OR).toEqual(buildPublicListingOrFilter());
    }
  });

  it("bounds bbox tree scans with latitude/longitude filters and listing visibility", async () => {
    const db = seedTimeRangeDb();

    await queryLivingGridCells(db, {
      resolution: 8,
      timeRange: "30d",
      bbox: [2.5, 5.5, 5.5, 7.5],
      now: NOW,
    });

    const args = lastArgs(db.tree.findMany);
    const where = args.where as {
      OR: unknown;
      AND: Array<Record<string, unknown>>;
    };
    expect(args.take).toBe(2500);
    expect(where.OR).toEqual(buildPublicListingOrFilter());
    expect(JSON.stringify(where.AND)).toContain("latitude");
    expect(JSON.stringify(where.AND)).toContain("longitude");
  });
});

describe("queryLivingGridCellDetail", () => {
  const PRIVATE_LOCATION = getPublicLocation({
    latitude: RAW_LAT,
    longitude: RAW_LNG,
    isPublicExactPin: false,
  });
  const RAW_NUMBER_STRINGS = [
    RAW_LAT.toFixed(6),
    RAW_LNG.toFixed(6),
    RAW_LAT.toFixed(4),
    RAW_LNG.toFixed(4),
  ];

  function expectNoRawPrivateCoordinates(value: unknown) {
    const serialized = JSON.stringify(value);
    for (const raw of RAW_NUMBER_STRINGS) {
      expect(serialized).not.toContain(raw);
    }
  }

  it("returns auditable counts, active bounties, and privacy-safe public trees", async () => {
    const privateTree = makeTree("private-tree", LAGOS, {
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      isPublicExactPin: false,
      status: "ESTABLISHED",
      isAuthentic: true,
      createdAt: new Date("2026-12-20T00:00:00.000Z"),
      milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
    });
    const exactTree = makeTree("exact-tree", LAGOS, {
      latitude: 6.53,
      longitude: 3.38,
      isPublicExactPin: true,
      status: "VERIFYING",
      isAuthentic: false,
      createdAt: new Date("2026-12-21T00:00:00.000Z"),
    });
    const draftTree = makeTree("draft-tree", LAGOS, {
      status: "PLANTED",
      isAuthentic: false,
    });
    const archivedTree = makeTree("archived-tree", LAGOS, {
      archivedAt: new Date("2026-12-22T00:00:00.000Z"),
      status: "VERIFYING",
    });
    const otherCellTree = makeTree("other-cell", NAIROBI, {
      status: "VERIFYING",
    });

    const db = createLivingGridDb({
      stats: [
        makeStatsRow(LAGOS.h3Res8, 8, {
          totalTrees: 2,
          pendingVerification: 1,
          verifiedPlantings: 1,
          survived90Days: 0,
          survived365Days: 0,
          activeBounties: 1,
          activeParticipants: 2,
          updatedAt: new Date("2027-01-01T11:00:00.000Z"),
        }),
      ],
      bounties: [
        makeBounty("b1", { h3Coverage: [LAGOS.h3Res8] }),
        makeBounty("b2-elsewhere", { h3Coverage: [OTHER.h3Res8] }),
        makeBounty("b3-expired", {
          h3Coverage: [LAGOS.h3Res8],
          endDate: new Date(NOW.getTime() - DAY_MS),
        }),
      ],
      trees: [
        privateTree,
        exactTree,
        draftTree,
        archivedTree,
        otherCellTree,
      ],
    });

    const detail = await queryLivingGridCellDetail(db, {
      h3Index: LAGOS.h3Res8,
      resolution: 8,
      now: NOW,
    });

    expect(detail).not.toBeNull();
    if (!detail) throw new Error("expected detail");
    expect(detail).toMatchObject({
      h3Index: LAGOS.h3Res8,
      resolution: 8,
      zoneCode: expect.stringMatching(/^H3-/),
      state: "needs_check",
      hasActiveBounty: true,
      updatedAt: "2027-01-01T11:00:00.000Z",
      counts: {
        totalTrees: 2,
        pendingVerification: 1,
        verifiedPlantings: 1,
        survived90Days: 0,
        survived365Days: 0,
        activeBounties: 1,
        activeParticipants: 2,
      },
      activeBounties: [
        {
          id: "b1",
          title: "Lagos Grove",
          mode: "SURVIVAL_ESCROW",
          endDate: new Date(NOW.getTime() + 10 * DAY_MS).toISOString(),
          totalBounty: 25,
        },
      ],
    });

    expect(detail.trees).toHaveLength(2);
    const exactPublicTree = detail.trees.find(
      (tree) => tree.id === "exact-tree",
    );
    const privatePublicTree = detail.trees.find(
      (tree) => tree.id === "private-tree",
    );
    expect(exactPublicTree).toMatchObject({
      id: "exact-tree",
      latitude: 6.53,
      longitude: 3.38,
      h3Res9: expect.stringMatching(/^8/),
      isPublicExactPin: true,
      status: "VERIFYING",
      planter: { username: "alice" },
      speciesName: "Oak",
    });
    expect(privatePublicTree).toMatchObject({
      id: "private-tree",
      latitude: PRIVATE_LOCATION.latitude,
      longitude: PRIVATE_LOCATION.longitude,
      h3Res9: PRIVATE_LOCATION.h3Res9,
      zoneCode: PRIVATE_LOCATION.zoneCode,
      isPublicExactPin: false,
    });
    expect(privatePublicTree?.latitude).not.toBe(RAW_LAT);
    expect(privatePublicTree?.longitude).not.toBe(RAW_LNG);
    expect(privatePublicTree?.createdAt).toBe("2026-12-20T00:00:00.000Z");
    expectNoRawPrivateCoordinates(detail);

    const treeArgs = lastArgs(db.tree.findMany);
    expect(treeArgs.where).toEqual({
      archivedAt: null,
      h3Res8: LAGOS.h3Res8,
      OR: buildPublicListingOrFilter(),
    });
    expect(treeArgs.orderBy).toEqual({ createdAt: "desc" });
    expect(treeArgs.take).toBe(12);
    expect(treeArgs.select).toMatchObject({
      latitude: true,
      longitude: true,
      h3Res9: true,
      isPublicExactPin: true,
      status: true,
      isAuthentic: true,
      createdAt: true,
      speciesName: true,
    });
    expect(lastArgs(db.h3CellStats.findMany).where).toEqual({
      h3Index: LAGOS.h3Res8,
      resolution: 8,
    });
  });

  it("returns a clean uncovered zeroed breakdown when a cell has no trees or bounties", async () => {
    const db = createLivingGridDb({});

    const detail = await queryLivingGridCellDetail(db, {
      h3Index: LAGOS.h3Res9,
      resolution: 9,
      now: NOW,
    });

    expect(detail).toEqual({
      h3Index: LAGOS.h3Res9,
      resolution: 9,
      zoneCode: expect.stringMatching(/^H3-/),
      state: "uncovered",
      hasActiveBounty: false,
      updatedAt: NOW.toISOString(),
      counts: {
        totalTrees: 0,
        pendingVerification: 0,
        verifiedPlantings: 0,
        survived90Days: 0,
        survived365Days: 0,
        activeBounties: 0,
        activeParticipants: 0,
        hexAdoptions: 0,
      },
      activeBounties: [],
      trees: [],
    });
  });

  it("clamps detail limit to max 30 and returns null for invalid cells or resolution mismatches", async () => {
    const db = createLivingGridDb({});

    await queryLivingGridCellDetail(db, {
      h3Index: LAGOS.h3Res8,
      resolution: 8,
      limit: 99,
      now: NOW,
    });
    expect(lastArgs(db.tree.findMany).take).toBe(30);

    await queryLivingGridCellDetail(db, {
      h3Index: LAGOS.h3Res8,
      resolution: 8,
      limit: 4,
      now: NOW,
    });
    expect(lastArgs(db.tree.findMany).take).toBe(4);

    const callsBefore = db.tree.findMany.mock.calls.length;
    await expect(
      queryLivingGridCellDetail(db, {
        h3Index: "not-a-cell",
        resolution: 8,
        now: NOW,
      }),
    ).resolves.toBeNull();
    await expect(
      queryLivingGridCellDetail(db, {
        h3Index: LAGOS.h3Res8,
        resolution: 7,
        now: NOW,
      }),
    ).resolves.toBeNull();
    expect(db.tree.findMany.mock.calls.length).toBe(callsBefore);
  });

  it("recomputes cell counts for time ranges and keeps active bounties covering the cell", async () => {
    const recentTree = makeTree("recent", LAGOS, {
      status: "ESTABLISHED",
      isAuthentic: true,
      planterId: "planter-1",
      createdAt: new Date(NOW.getTime() - 10 * DAY_MS),
      milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
    });
    const oldTree = makeTree("old", LAGOS, {
      status: "ESTABLISHED",
      isAuthentic: true,
      planterId: "planter-2",
      createdAt: new Date(NOW.getTime() - 40 * DAY_MS),
      milestones: [
        { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
        { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
      ],
    });
    const db = createLivingGridDb({
      trees: [recentTree, oldTree],
      bounties: [
        makeBounty("b1", {
          h3Coverage: [LAGOS.h3Res8],
          totalBounty: 40,
        }),
      ],
    });

    const detail = await queryLivingGridCellDetail(db, {
      h3Index: LAGOS.h3Res8,
      resolution: 8,
      timeRange: "30d",
      now: NOW,
    });

    expect(detail).not.toBeNull();
    if (!detail) throw new Error("expected detail");
    expect(detail.counts).toMatchObject({
      totalTrees: 1,
      pendingVerification: 0,
      verifiedPlantings: 1,
      survived90Days: 0,
      survived365Days: 0,
      activeBounties: 1,
      activeParticipants: 1,
    });
    expect(detail.state).toBe("growing");
    expect(detail.activeBounties).toHaveLength(1);
    expect(detail.activeBounties[0]).toMatchObject({
      id: "b1",
      totalBounty: 40,
    });
    expect(detail.updatedAt).toBe(NOW.toISOString());
    expect(detail.trees.map((tree) => tree.id)).toEqual(["recent"]);
    const treeArgs = lastArgs(db.tree.findMany);
    expect(treeArgs.where).toMatchObject({
      archivedAt: null,
      h3Res8: LAGOS.h3Res8,
      createdAt: { gte: new Date(NOW.getTime() - 30 * DAY_MS) },
      OR: buildPublicListingOrFilter(),
    });
    expect(db.tree.findMany).toHaveBeenCalledTimes(1);
    expect(db.h3CellStats.findMany).not.toHaveBeenCalled();
  });

  it("queries only the target cell for time-range detail with the same cutoff for counts and trees", async () => {
    const recentPublic = makeTree("recent-public", LAGOS, {
      status: "VERIFYING",
      isAuthentic: false,
      planterId: "planter-1",
      createdAt: new Date(NOW.getTime() - 5 * DAY_MS),
    });
    const oldPublic = makeTree("old-public", LAGOS, {
      status: "ESTABLISHED",
      isAuthentic: true,
      planterId: "planter-2",
      createdAt: new Date(NOW.getTime() - 45 * DAY_MS),
      milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
    });
    const recentDraft = makeTree("recent-draft", LAGOS, {
      status: "PLANTED",
      isAuthentic: false,
      planterId: "planter-3",
      createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
    });
    const otherCell = makeTree("other-cell", NAIROBI, {
      status: "VERIFYING",
      isAuthentic: false,
      planterId: "planter-4",
      createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
    });
    const db = createLivingGridDb({
      trees: [recentPublic, oldPublic, recentDraft, otherCell],
    });

    const detail = await queryLivingGridCellDetail(db, {
      h3Index: LAGOS.h3Res8,
      resolution: 8,
      timeRange: "30d",
      now: NOW,
    });

    expect(detail).not.toBeNull();
    if (!detail) throw new Error("expected detail");
    expect(detail.counts).toMatchObject({
      totalTrees: 1,
      pendingVerification: 1,
      verifiedPlantings: 0,
      activeParticipants: 1,
    });
    expect(detail.trees.map((tree) => tree.id)).toEqual(["recent-public"]);

    expect(db.tree.findMany).toHaveBeenCalledTimes(1);
    const treeWhere = lastArgs(db.tree.findMany).where as {
      archivedAt: null;
      h3Res8: string;
      createdAt: { gte: Date };
      OR: unknown;
    };
    expect(treeWhere).toMatchObject({
      archivedAt: null,
      h3Res8: LAGOS.h3Res8,
      createdAt: { gte: new Date(NOW.getTime() - 30 * DAY_MS) },
      OR: buildPublicListingOrFilter(),
    });
    expect(db.h3CellStats.findMany).not.toHaveBeenCalled();
  });

  it("skips rows with nullish coordinates instead of coercing them to (0, 0)", async () => {
    const malformed = makeTree("malformed", LAGOS, {
      status: "VERIFYING",
      latitude: null as unknown as number,
      longitude: undefined as unknown as number,
    });
    const db = createLivingGridDb({ trees: [malformed] });

    const detail = await queryLivingGridCellDetail(db, {
      h3Index: LAGOS.h3Res8,
      resolution: 8,
      now: NOW,
    });

    expect(detail).not.toBeNull();
    if (!detail) throw new Error("expected detail");
    expect(detail.trees).toEqual([]);
  });

  it("keeps updatedAt and state sponsored when only a bounty covers a stats-less cell", async () => {
    const db = createLivingGridDb({
      bounties: [makeBounty("b1", { h3Coverage: [LAGOS.h3Res8] })],
    });

    const detail = await queryLivingGridCellDetail(db, {
      h3Index: LAGOS.h3Res8,
      resolution: 8,
      now: NOW,
    });

    expect(detail).toMatchObject({
      state: "sponsored",
      hasActiveBounty: true,
      counts: { totalTrees: 0, activeBounties: 1 },
    });
  });
});


