import { cellToBoundary, cellToLatLng, gridDisk, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  getDiscoveryCells,
  getDistanceMeters,
  indexTreeLocation,
} from "@/lib/geo/h3";
import { buildGeoWhereFilter, computeGeoBoundingBox } from "@/lib/queries/rules";
import { queryNearbyTree } from "@/lib/queries/trees";
import { checkPhysicalProximity } from "@/lib/trees/rules";
import { createFakeDb, lastArgs } from "./fixtures";

const METERS_PER_DEGREE = 111_320;
const DEGREES_PER_RADIAN = 180 / Math.PI;
const SHARED_VERTEX_EPSILON = 1e-7;

type Coordinates = { latitude: number; longitude: number };

function offsetMeters(
  origin: [number, number],
  northMeters: number,
  eastMeters: number,
): [number, number] {
  const [lat, lng] = origin;
  return [
    lat + northMeters / METERS_PER_DEGREE,
    lng +
      eastMeters /
        (METERS_PER_DEGREE * Math.cos(lat / DEGREES_PER_RADIAN)),
  ];
}

function findAcrossHexEdgePair(baseLat = 6.524379, baseLng = 3.379206): {
  cellA: string;
  cellB: string;
  tree: Coordinates;
  verifier: Coordinates;
} {
  const cellA = latLngToCell(baseLat, baseLng, 7);
  const boundaryA = cellToBoundary(cellA);
  const [aLat, aLng] = cellToLatLng(cellA);
  const neighbors = gridDisk(cellA, 1).filter((cell) => cell !== cellA);

  for (const cellB of neighbors) {
    const boundaryB = cellToBoundary(cellB);
    const shared: [number, number][] = [];
    for (const [latA, lngA] of boundaryA) {
      for (const [latB, lngB] of boundaryB) {
        if (
          Math.abs(latA - latB) < SHARED_VERTEX_EPSILON &&
          Math.abs(lngA - lngB) < SHARED_VERTEX_EPSILON
        ) {
          shared.push([latA, lngA]);
        }
      }
    }
    if (shared.length !== 2) continue;

    const [first, second] = shared;
    const midpoint: [number, number] = [
      (first[0] + second[0]) / 2,
      (first[1] + second[1]) / 2,
    ];
    const cosine = Math.cos(midpoint[0] / DEGREES_PER_RADIAN);
    const eastMeters = (aLng - midpoint[1]) * METERS_PER_DEGREE * cosine;
    const northMeters = (aLat - midpoint[0]) * METERS_PER_DEGREE;
    const norm = Math.hypot(eastMeters, northMeters);
    const unitEast = eastMeters / norm;
    const unitNorth = northMeters / norm;

    // Tree ~10 m inside hex A from the shared edge.
    const treePoint = offsetMeters(
      midpoint,
      unitNorth * 10,
      unitEast * 10,
    );
    // Verifier ~15 m away from the tree across the shared edge (inside hex B).
    const verifierPoint = offsetMeters(
      midpoint,
      -unitNorth * 5,
      -unitEast * 5,
    );

    if (latLngToCell(treePoint[0], treePoint[1], 7) !== cellA) continue;
    if (latLngToCell(verifierPoint[0], verifierPoint[1], 7) !== cellB) {
      continue;
    }

    return {
      cellA,
      cellB,
      tree: { latitude: treePoint[0], longitude: treePoint[1] },
      verifier: {
        latitude: verifierPoint[0],
        longitude: verifierPoint[1],
      },
    };
  }

  throw new Error("Could not construct an adjacent Res-7 hex edge pair");
}

describe("H3-accelerated verifier discovery (Review Focus #1)", () => {
  it("discovers a tree across a Res-7 hex edge via gridDisk(res7, 1) and passes exact <= 50 m proximity", async () => {
    const { cellA, cellB, tree, verifier } = findAcrossHexEdgePair();

    const treeIndex = indexTreeLocation(tree.latitude, tree.longitude);
    const verifierIndex = indexTreeLocation(
      verifier.latitude,
      verifier.longitude,
    );
    expect(treeIndex.h3Res7).toBe(cellA);
    expect(verifierIndex.h3Res7).toBe(cellB);
    expect(treeIndex.h3Res7).not.toBe(verifierIndex.h3Res7);

    const discoveryCells = getDiscoveryCells(
      verifier.latitude,
      verifier.longitude,
      2,
    );
    expect(discoveryCells).toContain(treeIndex.h3Res7);

    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([
      {
        id: "edge-tree",
        latitude: tree.latitude,
        longitude: tree.longitude,
        additionalInfo: null,
        localBounty: null,
        mediaEvidence: [],
        milestones: [{ id: "milestone-1", stage: "PLANTING" }],
      },
    ]);

    const result = await queryNearbyTree(
      db,
      "verifier-1",
      verifier.latitude,
      verifier.longitude,
    );

    expect(result).toMatchObject({
      id: "edge-tree",
      latitude: tree.latitude,
      longitude: tree.longitude,
    });

    const args = lastArgs(db.tree.findMany);
    const box = computeGeoBoundingBox(verifier.latitude, verifier.longitude, 2);
    expect(args.where.AND).toEqual([
      buildGeoWhereFilter(box),
      {
        OR: [
          { h3Res7: { in: discoveryCells } },
          { h3Res7: null },
        ],
      },
      { verifierSkips: { none: { verifierId: "verifier-1" } } },
    ]);
    expect(args.orderBy).toEqual({ createdAt: "asc" });

    const proximity = checkPhysicalProximity(tree, verifier);
    expect(proximity.ok).toBe(true);
    if (proximity.ok) {
      expect(proximity.distanceMeters).toBeLessThanOrEqual(50);
      expect(proximity.distanceMeters).toBeGreaterThan(5);
      expect(proximity.distanceMeters).toBeCloseTo(
        getDistanceMeters(
          { lat: tree.latitude, lng: tree.longitude },
          { lat: verifier.latitude, lng: verifier.longitude },
        ),
        3,
      );
    }
  });

  it("keeps creator-ban OR, verifier skip exclusion, and null-h3Res7 bounding-box fallback", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([]);

    const latitude = 6.524379;
    const longitude = 3.379206;
    await queryNearbyTree(db, "u1", latitude, longitude);

    const args = lastArgs(db.tree.findMany);
    const discoveryCells = getDiscoveryCells(latitude, longitude, 2);
    const box = computeGeoBoundingBox(latitude, longitude, 2);

    expect(args.where).toMatchObject({
      archivedAt: null,
      status: { not: "FLAGGED" },
      planterId: { not: "u1" },
      OR: [
        { localBountyId: null },
        { localBounty: { is: { creatorId: { not: "u1" } } } },
      ],
      verifications: { none: { verifierId: "u1" } },
      milestones: {
        some: {
          status: "OPEN_LOCAL",
          verifications: { none: { verifierId: "u1" } },
        },
      },
    });
    expect(args.where.AND).toEqual([
      buildGeoWhereFilter(box),
      {
        OR: [
          { h3Res7: { in: discoveryCells } },
          { h3Res7: null },
        ],
      },
      { verifierSkips: { none: { verifierId: "u1" } } },
    ]);
  });

  it("discovers a tree ~1,898 m away in a ring-2 cell from a Res-7 vertex with the bbox guard", async () => {
    // Verifier sits ~0.5 m from a Res-7 hex vertex.
    const verifier = { latitude: 6.527943, longitude: 3.373432 };
    // Tree 1,898 m due south lands in a ring-2 cell relative to the verifier.
    const tree = { latitude: 6.510873895158689, longitude: 3.37343199999998 };

    expect(
      getDistanceMeters(
        { lat: verifier.latitude, lng: verifier.longitude },
        { lat: tree.latitude, lng: tree.longitude },
      ),
    ).toBeCloseTo(1898, 0);

    const treeIndex = indexTreeLocation(tree.latitude, tree.longitude);
    const ring1 = getDiscoveryCells(verifier.latitude, verifier.longitude, 1);
    const ring2 = getDiscoveryCells(verifier.latitude, verifier.longitude, 2);
    expect(ring1).not.toContain(treeIndex.h3Res7);
    expect(ring2).toContain(treeIndex.h3Res7);
    expect(ring2.length).toBeGreaterThan(ring1.length);

    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([
      {
        id: "ring2-tree",
        latitude: tree.latitude,
        longitude: tree.longitude,
        additionalInfo: null,
        localBounty: null,
        mediaEvidence: [],
        milestones: [{ id: "milestone-ring2", stage: "PLANTING" }],
      },
    ]);

    const result = await queryNearbyTree(
      db,
      "verifier-1",
      verifier.latitude,
      verifier.longitude,
    );

    expect(result).toMatchObject({
      id: "ring2-tree",
      latitude: tree.latitude,
      longitude: tree.longitude,
    });

    const args = lastArgs(db.tree.findMany);
    const box = computeGeoBoundingBox(verifier.latitude, verifier.longitude, 2);
    expect(box).not.toBeNull();
    expect(args.where.AND).toEqual([
      buildGeoWhereFilter(box),
      {
        OR: [
          { h3Res7: { in: ring2 } },
          { h3Res7: null },
        ],
      },
      { verifierSkips: { none: { verifierId: "verifier-1" } } },
    ]);
  });
});
