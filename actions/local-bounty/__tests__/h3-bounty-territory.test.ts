import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const userFindUnique = vi.fn();
  const localBountyCount = vi.fn();
  const userUpdate = vi.fn();
  const localBountyFindUnique = vi.fn();
  const localBountyUpdateMany = vi.fn();
  const paymentFindFirst = vi.fn();
  const treeCount = vi.fn();
  const transaction = vi.fn();
  const prisma = {
    user: { findUnique: userFindUnique, update: userUpdate },
    localBounty: {
      count: localBountyCount,
      findUnique: localBountyFindUnique,
      updateMany: localBountyUpdateMany,
    },
    payment: { findFirst: paymentFindFirst },
    tree: { count: treeCount },
    $transaction: transaction,
  };
  return {
    requireCaller: vi.fn(),
    revalidatePath: vi.fn(),
    userFindUnique,
    localBountyCount,
    userUpdate,
    localBountyFindUnique,
    localBountyUpdateMany,
    paymentFindFirst,
    treeCount,
    transaction,
    prisma,
  };
});

vi.mock("@/lib/auth", () => ({
  requireCaller: mocks.requireCaller,
}));

vi.mock("@/lib/prisma", () => ({
  default: mocks.prisma,
  prisma: mocks.prisma,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { Prisma } from "@/generated/prisma/client";
import { createBounty } from "@/actions/local-bounty/create-bounty";
import { updateBountyHunt } from "@/actions/local-bounty/update-bounty";
import { localBountyLogicConfig } from "@/config/rules";
import {
  GROVE_HEX_OUTSIDE_ERROR,
  GROVE_LOCATION_OUTSIDE_ERROR,
} from "@/lib/groves/bounty-territory";
import {
  cellsToGeoJsonBoundary,
  circleToCoverageCells,
  computeGeoJsonBoundsSummary,
  getZoneGridCells,
  polygonToCoverageCells,
  RES_ZONE,
} from "@/lib/geo/h3";

const CALLER = {
  id: "user-1",
  uid: "pi-uid-1",
  username: "alice",
  points: 100,
  policingPoints: 0,
  isAdmin: false,
} as const;

const CENTER = { latitude: 6.5244, longitude: 3.3792 };

function baseParams(overrides: Record<string, unknown> = {}) {
  return {
    accessToken: "tok-1",
    title: "Park cleanup",
    description: "Plant trees together",
    totalBounty: 5,
    radius: 1,
    startDate: new Date(Date.now() + 60_000),
    endDate: new Date(Date.now() + 86_400_000),
    centerLatitude: CENTER.latitude,
    centerLongitude: CENTER.longitude,
    ...overrides,
  };
}

function lastCreateData() {
  const calls = mocks.userUpdate.mock.calls;
  const call = calls[calls.length - 1]?.[0] as
    | {
        data?: {
          createdBounties?: {
            create?: Record<string, unknown>;
          };
        };
      }
    | undefined;
  return call?.data?.createdBounties?.create;
}

describe("createBounty H3 territory geometry", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
    mocks.userFindUnique.mockResolvedValue({
      points: CALLER.points,
      trustScore: 40,
      trustTier: "SEEDLING",
    });
    mocks.localBountyCount.mockResolvedValue(0);
    mocks.userUpdate.mockResolvedValue({
      createdBounties: [{ id: "bounty-1" }],
    });
    mocks.transaction.mockImplementation(
      async (
        fn: (tx: {
          user: {
            findUnique: typeof mocks.userFindUnique;
            update: typeof mocks.userUpdate;
          };
          localBounty: { count: typeof mocks.localBountyCount };
        }) => Promise<unknown>,
      ) =>
        fn({
          user: {
            findUnique: mocks.userFindUnique,
            update: mocks.userUpdate,
          },
          localBounty: { count: mocks.localBountyCount },
        }),
    );
  });

  it("persists H3 coverage and resolution for a <= 8 km circle with boundaryGeoJson Prisma.DbNull", async () => {
    const result = await createBounty(baseParams({ radius: 1 }));

    expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
    const created = lastCreateData();
    const expected = circleToCoverageCells(
      CENTER.latitude,
      CENTER.longitude,
      1,
    );
    expect(expected.resolution).toBe(RES_ZONE);
    expect(created).toMatchObject({
      h3Resolution: RES_ZONE,
      h3Coverage: expected.cells,
      centerLatitude: CENTER.latitude,
      centerLongitude: CENTER.longitude,
      radius: 1,
    });
    expect(created?.boundaryGeoJson).toBe(Prisma.DbNull);
  });

  it("persists resolution null and empty coverage for a > 75 km circle", async () => {
    const result = await createBounty(baseParams({ radius: 80 }));

    expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
    const created = lastCreateData();
    expect(created).toMatchObject({
      h3Resolution: null,
      h3Coverage: [],
      radius: 80,
    });
    expect(created?.boundaryGeoJson).toBe(Prisma.DbNull);
  });

  it("creates a hex territory from selectedH3Cells with MultiPolygon boundary, coverage, resolution 8, and derived bounds", async () => {
    const selectedH3Cells = getZoneGridCells(
      CENTER.latitude,
      CENTER.longitude,
      1,
    );
    const expectedBoundary = cellsToGeoJsonBoundary(selectedH3Cells);
    const expectedBounds = computeGeoJsonBoundsSummary(expectedBoundary);

    const result = await createBounty(
      baseParams({
        selectedH3Cells,
        radius: 0.5,
        centerLatitude: 0,
        centerLongitude: 0,
      }),
    );

    expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
    const created = lastCreateData();
    expect(created).toMatchObject({
      boundaryGeoJson: expectedBoundary,
      h3Coverage: [...new Set(selectedH3Cells)].sort(),
      h3Resolution: RES_ZONE,
    });
    expect(created?.centerLatitude).toBeCloseTo(
      expectedBounds.centerLatitude,
      10,
    );
    expect(created?.centerLongitude).toBeCloseTo(
      expectedBounds.centerLongitude,
      10,
    );
    expect(created?.radius).toBeCloseTo(expectedBounds.radiusKm, 10);
  });

  it("creates a polygon territory from boundaryGeoJson and computes coverage and derived bounds", async () => {
    const [cell] = getZoneGridCells(CENTER.latitude, CENTER.longitude, 0);
    const boundaryGeoJson = cellsToGeoJsonBoundary([cell]);
    const expectedCoverage = polygonToCoverageCells(boundaryGeoJson, RES_ZONE);
    const expectedBounds = computeGeoJsonBoundsSummary(boundaryGeoJson);

    const result = await createBounty(
      baseParams({
        boundaryGeoJson,
        selectedH3Cells: undefined,
      }),
    );

    expect(result).toEqual({ success: true, localBountyId: "bounty-1" });
    const created = lastCreateData();
    expect(created).toMatchObject({
      boundaryGeoJson,
      h3Coverage: expectedCoverage,
      h3Resolution: RES_ZONE,
    });
    expect(created?.centerLatitude).toBeCloseTo(
      expectedBounds.centerLatitude,
      10,
    );
    expect(created?.centerLongitude).toBeCloseTo(
      expectedBounds.centerLongitude,
      10,
    );
    expect(created?.radius).toBeCloseTo(expectedBounds.radiusKm, 10);
  });

  it("returns auth errors before geometry validation for unauthenticated callers", async () => {
    mocks.requireCaller.mockResolvedValueOnce({
      ok: false,
      result: { success: false, error: "Unauthenticated" },
    });

    const oversizedBoundary = {
      type: "Polygon" as const,
      coordinates: [
        [
          [-10, -10],
          [10, -10],
          [10, 10],
          [-10, 10],
          [-10, -10],
        ],
      ] as [number, number][][],
    };

    const result = await createBounty(
      baseParams({ boundaryGeoJson: oversizedBoundary }),
    );

    expect(result).toEqual({ success: false, error: "Unauthenticated" });
    expect(mocks.requireCaller).toHaveBeenCalledWith("tok-1");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects invalid selectedH3Cells cleanly before opening a transaction", async () => {
    const result = await createBounty(
      baseParams({ selectedH3Cells: ["not-a-valid-cell"] }),
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatch(/hex|H3|cell/i);
    }
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it("rejects more than 500 selected H3 cells cleanly before opening a transaction", async () => {
    const [cell] = getZoneGridCells(CENTER.latitude, CENTER.longitude, 0);
    const result = await createBounty(
      baseParams({
        selectedH3Cells: Array.from({ length: 501 }, () => cell),
      }),
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatch(/500|at most/i);
    }
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it("preserves the Phase 2 trust gate before creating a hex territory", async () => {
    for (const user of [
      { points: 100, trustScore: 39, trustTier: "SEEDLING" },
      { points: 100, trustScore: 80, trustTier: "RESTRICTED" },
    ]) {
      vi.resetAllMocks();
      mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
      mocks.userFindUnique.mockResolvedValue(user);
      mocks.localBountyCount.mockResolvedValue(0);
      mocks.userUpdate.mockResolvedValue({
        createdBounties: [{ id: "bounty-1" }],
      });
      mocks.transaction.mockImplementation(
        async (
          fn: (tx: {
            user: {
              findUnique: typeof mocks.userFindUnique;
              update: typeof mocks.userUpdate;
            };
            localBounty: { count: typeof mocks.localBountyCount };
          }) => Promise<unknown>,
        ) =>
          fn({
            user: {
              findUnique: mocks.userFindUnique,
              update: mocks.userUpdate,
            },
            localBounty: { count: mocks.localBountyCount },
          }),
      );

      const result = await createBounty(
        baseParams({
          selectedH3Cells: getZoneGridCells(
            CENTER.latitude,
            CENTER.longitude,
            0,
          ),
        }),
      );

      expect(result).toEqual({
        success: false,
        error:
          "A Trust Score of at least 40 is required to create a Local Bounty.",
      });
      expect(mocks.userUpdate).not.toHaveBeenCalled();
    }
  });

  it("preserves the QUICK_PLANTING 30-day cap for hex territory bounties", async () => {
    mocks.localBountyCount.mockResolvedValueOnce(
      localBountyLogicConfig.maxActiveQuickPlantingPer30d,
    );

    const result = await createBounty(
      baseParams({
        totalBounty: 5,
        selectedH3Cells: getZoneGridCells(
          CENTER.latitude,
          CENTER.longitude,
          0,
        ),
      }),
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatch(/Quick Planting/i);
    }
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });
});

describe("updateBountyHunt H3 territory preservation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCaller.mockResolvedValue({ ok: true, caller: CALLER });
    mocks.transaction.mockImplementation(
      async (
        fn: (tx: {
          localBounty: {
            findUnique: typeof mocks.localBountyFindUnique;
            updateMany: typeof mocks.localBountyUpdateMany;
          };
          payment: { findFirst: typeof mocks.paymentFindFirst };
          tree: { count: typeof mocks.treeCount };
        }) => Promise<unknown>,
      ) =>
        fn({
          localBounty: {
            findUnique: mocks.localBountyFindUnique,
            updateMany: mocks.localBountyUpdateMany,
          },
          payment: { findFirst: mocks.paymentFindFirst },
          tree: { count: mocks.treeCount },
        }),
    );
  });

  it("keeps a polygon draft boundary when updated with metadata and circle fields only", async () => {
    const [cell] = getZoneGridCells(CENTER.latitude, CENTER.longitude, 0);
    const boundaryGeoJson = cellsToGeoJsonBoundary([cell]);
    const expectedBounds = computeGeoJsonBoundsSummary(boundaryGeoJson);
    const expectedCoverage = polygonToCoverageCells(boundaryGeoJson, RES_ZONE);

    mocks.localBountyFindUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: null,
      mode: "SURVIVAL_ESCROW",
      centerLatitude: expectedBounds.centerLatitude,
      centerLongitude: expectedBounds.centerLongitude,
      radius: expectedBounds.radiusKm,
      boundaryGeoJson,
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.treeCount.mockResolvedValue(0);
    mocks.localBountyUpdateMany.mockResolvedValue({ count: 1 });

    const result = await updateBountyHunt({
      accessToken: "tok-1",
      id: "bounty-1",
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 10,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
      radius: 5,
      centerLatitude: 0,
      centerLongitude: 0,
    });

    expect(result).toEqual({ success: true });
    const updateCall = mocks.localBountyUpdateMany.mock.calls[0]?.[0] as
      | { data?: Record<string, unknown> }
      | undefined;
    const data = updateCall?.data;
    expect(data?.boundaryGeoJson).toEqual(boundaryGeoJson);
    expect(data?.h3Coverage).toEqual(expectedCoverage);
    expect(data?.h3Resolution).toBe(RES_ZONE);
    expect(data?.centerLatitude).toBeCloseTo(expectedBounds.centerLatitude, 10);
    expect(data?.centerLongitude).toBeCloseTo(
      expectedBounds.centerLongitude,
      10,
    );
    expect(data?.radius).toBeCloseTo(expectedBounds.radiusKm, 10);
  });

  it("converts a polygon draft to circle mode when boundaryGeoJson is explicitly null", async () => {
    const [cell] = getZoneGridCells(CENTER.latitude, CENTER.longitude, 0);
    const boundaryGeoJson = cellsToGeoJsonBoundary([cell]);
    const expectedCircle = circleToCoverageCells(
      CENTER.latitude,
      CENTER.longitude,
      2,
    );

    mocks.localBountyFindUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: null,
      mode: "SURVIVAL_ESCROW",
      centerLatitude: CENTER.latitude,
      centerLongitude: CENTER.longitude,
      radius: 1,
      boundaryGeoJson,
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.treeCount.mockResolvedValue(0);
    mocks.localBountyUpdateMany.mockResolvedValue({ count: 1 });

    const result = await updateBountyHunt({
      accessToken: "tok-1",
      id: "bounty-1",
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 10,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
      radius: 2,
      centerLatitude: CENTER.latitude,
      centerLongitude: CENTER.longitude,
      boundaryGeoJson: null,
    });

    expect(result).toEqual({ success: true });
    const updateCall = mocks.localBountyUpdateMany.mock.calls[0]?.[0] as
      | { data?: Record<string, unknown> }
      | undefined;
    const data = updateCall?.data;
    expect(data?.boundaryGeoJson).toBe(Prisma.DbNull);
    expect(data?.h3Coverage).toEqual(expectedCircle.cells);
    expect(data?.h3Resolution).toBe(RES_ZONE);
  });

  it("rejects geometry edits that leave the linked Grove territory", async () => {
    const groveCells = getZoneGridCells(CENTER.latitude, CENTER.longitude, 1);
    const outsideCell = getZoneGridCells(
      CENTER.latitude + 0.5,
      CENTER.longitude + 0.5,
      0,
    )[0]!;

    mocks.localBountyFindUnique.mockResolvedValue({
      id: "bounty-1",
      creatorId: CALLER.id,
      paymentId: null,
      mode: "QUICK_PLANTING",
      centerLatitude: CENTER.latitude,
      centerLongitude: CENTER.longitude,
      radius: 1,
      boundaryGeoJson: null,
      groveId: "grove-1",
      grove: { h3Coverage: groveCells },
    });
    mocks.paymentFindFirst.mockResolvedValue(null);
    mocks.treeCount.mockResolvedValue(0);
    mocks.localBountyUpdateMany.mockResolvedValue({ count: 1 });

    const movedCircle = await updateBountyHunt({
      accessToken: "tok-1",
      id: "bounty-1",
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 5,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
      radius: 1,
      centerLatitude: CENTER.latitude + 0.5,
      centerLongitude: CENTER.longitude + 0.5,
    });
    expect(movedCircle).toEqual({
      success: false,
      error: GROVE_LOCATION_OUTSIDE_ERROR,
    });

    const outsideHexEdit = await updateBountyHunt({
      accessToken: "tok-1",
      id: "bounty-1",
      title: "Park cleanup",
      description: "Plant trees together",
      totalBounty: 5,
      startDate: new Date(Date.now() + 60_000),
      endDate: new Date(Date.now() + 86_400_000),
      radius: 1,
      centerLatitude: CENTER.latitude,
      centerLongitude: CENTER.longitude,
      selectedH3Cells: [outsideCell],
    });
    expect(outsideHexEdit).toEqual({
      success: false,
      error: GROVE_HEX_OUTSIDE_ERROR,
    });
    expect(mocks.localBountyUpdateMany).not.toHaveBeenCalled();
  });
});
