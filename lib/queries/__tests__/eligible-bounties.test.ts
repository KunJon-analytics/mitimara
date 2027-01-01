import { cellToLatLng } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  isPointInGeoJsonBoundary,
  isPointWithinBountyBoundary,
  type BountyBoundaryGeoJson,
} from "@/lib/geo/boundary";
import {
  RES_ZONE,
  cellsToGeoJsonBoundary,
  circleToCoverageCells,
  computeGeoJsonBoundsSummary,
  getZoneGridCells,
  indexTreeLocation,
  polygonToCoverageCells,
} from "@/lib/geo/h3";
import { queryEligibleBountiesAtLocation } from "@/lib/queries/bounties";

import { createFakeDb, lastArgs } from "./fixtures";

const CENTER = { latitude: 6.5244, longitude: 3.3792 };
const NOW = new Date("2027-01-01T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

type CandidateBounty = {
  id: string;
  title: string;
  mode: "QUICK_PLANTING" | "SURVIVAL_ESCROW";
  totalBounty: number;
  bountyClaimed: number;
  endDate: Date;
  startDate: Date;
  paymentId: string | null;
  creatorId: string;
  location: string | null;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  h3Coverage: string[];
  h3Resolution: number | null;
};

function makeCandidate(
  overrides: Partial<CandidateBounty> = {},
): CandidateBounty {
  return {
    id: "bounty-1",
    title: "Nairobi Green Belt",
    mode: "SURVIVAL_ESCROW",
    totalBounty: 100,
    bountyClaimed: 20,
    endDate: new Date(NOW.getTime() + 10 * DAY_MS),
    startDate: new Date(NOW.getTime() - DAY_MS),
    paymentId: "pay-1",
    creatorId: "creator-1",
    location: "Nairobi",
    centerLatitude: CENTER.latitude,
    centerLongitude: CENTER.longitude,
    radius: 1,
    boundaryGeoJson: null,
    h3Coverage: [],
    h3Resolution: null,
    ...overrides,
  };
}

function findOutsidePolygonPoint(boundary: BountyBoundaryGeoJson): {
  latitude: number;
  longitude: number;
  cell: string;
  coverage: string[];
} {
  const coverage = polygonToCoverageCells(boundary, RES_ZONE);
  for (const cell of coverage) {
    const [lat, lng] = cellToLatLng(cell);
    if (!isPointInGeoJsonBoundary(lat, lng, boundary)) {
      return { latitude: lat, longitude: lng, cell, coverage };
    }
  }
  throw new Error("Could not find a coverage edge cell point outside polygon");
}

function findOutsideCirclePoint(radius: number): {
  latitude: number;
  longitude: number;
  cell: string;
  coverage: string[];
} {
  const { cells } = circleToCoverageCells(
    CENTER.latitude,
    CENTER.longitude,
    radius,
  );
  for (const cell of cells) {
    const [lat, lng] = cellToLatLng(cell);
    const check = isPointWithinBountyBoundary({
      lat,
      lng,
      centerLatitude: CENTER.latitude,
      centerLongitude: CENTER.longitude,
      radius,
      boundaryGeoJson: null,
    });
    if (!check.withinBoundary && check.distanceOutsideKm > 0.01) {
      return { latitude: lat, longitude: lng, cell, coverage: cells };
    }
  }
  throw new Error("Could not find a coverage edge cell point outside circle");
}

describe("queryEligibleBountiesAtLocation", () => {
  it("returns [] without querying for invalid coordinates", async () => {
    const db = createFakeDb();

    await expect(
      queryEligibleBountiesAtLocation(db, "user-1", Number.NaN, 3, NOW),
    ).resolves.toEqual([]);
    await expect(
      queryEligibleBountiesAtLocation(db, "user-1", 95, 3, NOW),
    ).resolves.toEqual([]);
    expect(db.localBounty.findMany).not.toHaveBeenCalled();
  });

  it("queries active funded non-creator bounties with H3 coverage OR null-resolution fallback", async () => {
    const db = createFakeDb();
    db.localBounty.findMany.mockResolvedValue([]);
    const index = indexTreeLocation(CENTER.latitude, CENTER.longitude);

    await queryEligibleBountiesAtLocation(
      db,
      "user-1",
      CENTER.latitude,
      CENTER.longitude,
      NOW,
    );

    const args = lastArgs(db.localBounty.findMany);
    expect(args.where).toEqual({
      paymentId: { not: null },
      startDate: { lte: NOW },
      endDate: { gte: NOW },
      creatorId: { not: "user-1" },
      OR: [
        { h3Resolution: 8, h3Coverage: { has: index.h3Res8 } },
        { h3Resolution: 7, h3Coverage: { has: index.h3Res7 } },
        { h3Resolution: 6, h3Coverage: { has: index.h3Res6 } },
        { h3Resolution: null },
      ],
    });
    expect(args.select).toMatchObject({
      id: true,
      title: true,
      mode: true,
      totalBounty: true,
      bountyClaimed: true,
      endDate: true,
      location: true,
      centerLatitude: true,
      centerLongitude: true,
      radius: true,
      boundaryGeoJson: true,
    });
  });

  it("excludes a candidate whose h3Coverage has the cell but the point is outside the authoritative polygon", async () => {
    const [cell] = getZoneGridCells(CENTER.latitude, CENTER.longitude, 0);
    const boundaryGeoJson = cellsToGeoJsonBoundary([cell]);
    const bounds = computeGeoJsonBoundsSummary(boundaryGeoJson);
    const outside = findOutsidePolygonPoint(boundaryGeoJson);
    expect(
      indexTreeLocation(outside.latitude, outside.longitude).h3Res8,
    ).toBe(outside.cell);

    const db = createFakeDb();
    db.localBounty.findMany.mockResolvedValue([
      makeCandidate({
        boundaryGeoJson,
        h3Coverage: outside.coverage,
        h3Resolution: RES_ZONE,
        centerLatitude: bounds.centerLatitude,
        centerLongitude: bounds.centerLongitude,
        radius: bounds.radiusKm,
      }),
    ]);

    await expect(
      queryEligibleBountiesAtLocation(
        db,
        "user-1",
        outside.latitude,
        outside.longitude,
        NOW,
      ),
    ).resolves.toEqual([]);
  });

  it("excludes a candidate whose h3Coverage has the cell but the point is outside the authoritative circle", async () => {
    const radius = 0.5;
    const outside = findOutsideCirclePoint(radius);
    const db = createFakeDb();
    db.localBounty.findMany.mockResolvedValue([
      makeCandidate({
        boundaryGeoJson: null,
        h3Coverage: outside.coverage,
        h3Resolution: RES_ZONE,
        radius,
      }),
    ]);

    await expect(
      queryEligibleBountiesAtLocation(
        db,
        "user-1",
        outside.latitude,
        outside.longitude,
        NOW,
      ),
    ).resolves.toEqual([]);
  });

  it("returns overlapping eligible bounties sorted by remaining pool desc then endDate asc, excluding creator/unfunded/expired rows and including null-resolution fallback", async () => {
    const [cell] = getZoneGridCells(CENTER.latitude, CENTER.longitude, 0);
    const boundaryGeoJson = cellsToGeoJsonBoundary([cell]);
    const bounds = computeGeoJsonBoundsSummary(boundaryGeoJson);
    const circleCoverage = circleToCoverageCells(
      CENTER.latitude,
      CENTER.longitude,
      1,
    ).cells;

    const db = createFakeDb();
    db.localBounty.findMany.mockResolvedValue([
      makeCandidate({
        id: "high-later",
        totalBounty: 100,
        bountyClaimed: 50,
        endDate: new Date(NOW.getTime() + 20 * DAY_MS),
        h3Coverage: circleCoverage,
        h3Resolution: RES_ZONE,
        radius: 1,
      }),
      makeCandidate({
        id: "high-earlier-polygon",
        totalBounty: 80,
        bountyClaimed: 30,
        endDate: new Date(NOW.getTime() + 5 * DAY_MS),
        boundaryGeoJson,
        h3Coverage: polygonToCoverageCells(boundaryGeoJson, RES_ZONE),
        h3Resolution: RES_ZONE,
        centerLatitude: bounds.centerLatitude,
        centerLongitude: bounds.centerLongitude,
        radius: bounds.radiusKm,
      }),
      makeCandidate({
        id: "low-fallback",
        totalBounty: 20,
        bountyClaimed: 10,
        endDate: new Date(NOW.getTime() + 10 * DAY_MS),
        h3Coverage: [],
        h3Resolution: null,
        radius: 100,
      }),
      makeCandidate({
        id: "fully-claimed",
        totalBounty: 40,
        bountyClaimed: 40,
      }),
      makeCandidate({
        id: "over-claimed",
        totalBounty: 30,
        bountyClaimed: 35,
      }),
      makeCandidate({
        id: "own-bounty",
        creatorId: "user-1",
        totalBounty: 1000,
        bountyClaimed: 0,
      }),
      makeCandidate({
        id: "unfunded",
        paymentId: null,
        totalBounty: 1000,
        bountyClaimed: 0,
      }),
      makeCandidate({
        id: "expired",
        endDate: new Date(NOW.getTime() - DAY_MS),
        totalBounty: 1000,
        bountyClaimed: 0,
      }),
      makeCandidate({
        id: "future",
        startDate: new Date(NOW.getTime() + DAY_MS),
        totalBounty: 1000,
        bountyClaimed: 0,
      }),
    ]);

    const result = await queryEligibleBountiesAtLocation(
      db,
      "user-1",
      CENTER.latitude,
      CENTER.longitude,
      NOW,
    );

    expect(result.map((bounty) => bounty.id)).toEqual([
      "high-earlier-polygon",
      "high-later",
      "low-fallback",
    ]);
    expect(result[0]).toMatchObject({
      id: "high-earlier-polygon",
      title: "Nairobi Green Belt",
      mode: "SURVIVAL_ESCROW",
      totalBounty: 80,
      bountyClaimed: 30,
      remainingPoolPi: 50,
      location: "Nairobi",
      hasPolygonBoundary: true,
    });
    expect(result[1]).toMatchObject({
      id: "high-later",
      remainingPoolPi: 50,
      hasPolygonBoundary: false,
    });
    expect(result[2]).toMatchObject({
      id: "low-fallback",
      remainingPoolPi: 10,
      hasPolygonBoundary: false,
    });
  });
});
