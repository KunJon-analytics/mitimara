import { cellToLatLng, latLngToCell } from "h3-js";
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
import { createPrismaTreeStores } from "@/lib/trees/adapters";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  NOW,
  PLANTER,
  createPrismaMock,
  daysFromNow,
  makeBounty,
  makeUser,
} from "./fixtures";

const CENTER = { latitude: 6.5244, longitude: 3.3792 };

function findOutsidePolygonPoint(boundary: BountyBoundaryGeoJson): {
  latitude: number;
  longitude: number;
  cell: string;
} {
  const coverage = polygonToCoverageCells(boundary, RES_ZONE);
  for (const cell of coverage) {
    const [lat, lng] = cellToLatLng(cell);
    if (!isPointInGeoJsonBoundary(lat, lng, boundary)) {
      return { latitude: lat, longitude: lng, cell };
    }
  }
  throw new Error("Could not find a point inside a coverage edge hex outside the polygon");
}

function findOutsideCirclePoint(params: {
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
}): { latitude: number; longitude: number; cell: string; h3Coverage: string[] } {
  const { resolution, cells } = circleToCoverageCells(
    params.centerLatitude,
    params.centerLongitude,
    params.radius,
  );
  expect(resolution).toBe(RES_ZONE);
  for (const cell of cells) {
    const [lat, lng] = cellToLatLng(cell);
    const check = isPointWithinBountyBoundary({
      lat,
      lng,
      centerLatitude: params.centerLatitude,
      centerLongitude: params.centerLongitude,
      radius: params.radius,
      boundaryGeoJson: null,
    });
    if (!check.withinBoundary && check.distanceOutsideKm > 0.01) {
      expect(latLngToCell(lat, lng, RES_ZONE)).toBe(cell);
      return { latitude: lat, longitude: lng, cell, h3Coverage: cells };
    }
  }
  throw new Error("Could not find a point inside a coverage edge hex outside the circle");
}

describe("local bounty authoritative boundary planting eligibility (Review Focus #4)", () => {
  it("rejects a Tree in a polygon bounty's h3Coverage edge hex outside the authoritative polygon and accepts one inside", async () => {
    const [cell] = getZoneGridCells(
      CENTER.latitude,
      CENTER.longitude,
      0,
    );
    const boundaryGeoJson = cellsToGeoJsonBoundary([cell]);
    const h3Coverage = polygonToCoverageCells(boundaryGeoJson, RES_ZONE);
    const bounds = computeGeoJsonBoundsSummary(boundaryGeoJson);
    const outside = findOutsidePolygonPoint(boundaryGeoJson);
    expect(h3Coverage).toContain(outside.cell);
    expect(indexTreeLocation(outside.latitude, outside.longitude).h3Res8).toBe(
      outside.cell,
    );

    const bounty = makeBounty({
      id: "polygon-bounty",
      boundaryGeoJson,
      h3Coverage,
      h3Resolution: RES_ZONE,
      centerLatitude: bounds.centerLatitude,
      centerLongitude: bounds.centerLongitude,
      radius: bounds.radiusKm,
    });

    const rejectedHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 20 })],
        localBounties: [bounty],
      },
    });
    const rejected = await rejectedHarness.lifecycle.createTree(PLANTER, {
      latitude: outside.latitude,
      longitude: outside.longitude,
      localBountyId: "polygon-bounty",
    });
    expect(rejected).toMatchObject({
      ok: false,
      failure: "bounty_not_eligible",
      status: 400,
    });
    expect(rejectedHarness.stores.trees.size).toBe(0);

    const acceptedHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 20 })],
        localBounties: [bounty],
      },
    });
    const [insideLat, insideLng] = cellToLatLng(cell);
    const accepted = await acceptedHarness.lifecycle.createTree(PLANTER, {
      latitude: insideLat,
      longitude: insideLng,
      localBountyId: "polygon-bounty",
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    const created = acceptedHarness.stores.trees.get(accepted.treeId);
    expect(created?.localBountyId).toBe("polygon-bounty");
  });

  it("rejects a Tree in a circle bounty's h3Coverage edge hex outside the authoritative circle and accepts one inside", async () => {
    const radius = 0.5;
    const outside = findOutsideCirclePoint({
      centerLatitude: CENTER.latitude,
      centerLongitude: CENTER.longitude,
      radius,
    });
    const bounty = makeBounty({
      id: "circle-bounty",
      boundaryGeoJson: null,
      h3Coverage: outside.h3Coverage,
      h3Resolution: RES_ZONE,
      centerLatitude: CENTER.latitude,
      centerLongitude: CENTER.longitude,
      radius,
    });

    const rejectedHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 20 })],
        localBounties: [bounty],
      },
    });
    const rejected = await rejectedHarness.lifecycle.createTree(PLANTER, {
      latitude: outside.latitude,
      longitude: outside.longitude,
      localBountyId: "circle-bounty",
    });
    expect(rejected).toMatchObject({
      ok: false,
      failure: "bounty_not_eligible",
      status: 400,
    });
    expect(rejectedHarness.stores.trees.size).toBe(0);

    const acceptedHarness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [makeUser({ points: 20 })],
        localBounties: [bounty],
      },
    });
    const accepted = await acceptedHarness.lifecycle.createTree(PLANTER, {
      latitude: CENTER.latitude,
      longitude: CENTER.longitude,
      localBountyId: "circle-bounty",
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(
      acceptedHarness.stores.trees.get(accepted.treeId)?.localBountyId,
    ).toBe("circle-bounty");
  });

  it("rejects an edge-hex point outside a polygon boundary in the Prisma lifecycle adapter", async () => {
    const [cell] = getZoneGridCells(
      CENTER.latitude,
      CENTER.longitude,
      0,
    );
    const boundaryGeoJson = cellsToGeoJsonBoundary([cell]);
    const h3Coverage = polygonToCoverageCells(boundaryGeoJson, RES_ZONE);
    const bounds = computeGeoJsonBoundsSummary(boundaryGeoJson);
    const outside = findOutsidePolygonPoint(boundaryGeoJson);

    const mock = createPrismaMock();
    mock.on("user.findUnique", () => ({
      points: 20,
      trustTier: "SEEDLING",
    }));
    mock.on("localBounty.findUnique", () => ({
      paymentId: "payment-1",
      creatorId: "creator-1",
      startDate: daysFromNow(-1),
      endDate: daysFromNow(1),
      centerLatitude: bounds.centerLatitude,
      centerLongitude: bounds.centerLongitude,
      radius: bounds.radiusKm,
      boundaryGeoJson,
      h3Coverage,
      h3Resolution: RES_ZONE,
    }));
    mock.on("tree.count", () => 0);
    mock.on("tree.findMany", () => []);
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("tree.create", () => ({ id: "tree-created" }));
    mock.on("treeMilestone.create", () => ({ id: "milestone-created" }));

    const stores = createPrismaTreeStores(mock.prisma);
    const result = await stores.lifecycle.createTree(
      {
        callerId: "planter-1",
        latitude: outside.latitude,
        longitude: outside.longitude,
        localBountyId: "bounty-1",
      },
      NOW,
    );

    expect(result).toMatchObject({
      ok: false,
      failure: "bounty_not_eligible",
      status: 400,
    });
    expect(mock.callsFor("tree.create")).toHaveLength(0);
    const bountySelect = mock.callsFor("localBounty.findUnique")[0]?.args as {
      select?: Record<string, boolean>;
    };
    expect(bountySelect.select).toMatchObject({
      boundaryGeoJson: true,
      h3Coverage: true,
      h3Resolution: true,
    });
  });
});
