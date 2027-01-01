import { cellToBoundary, cellToLatLng, gridDisk, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  getDiscoveryCells,
  getDistanceMeters,
  indexTreeLocation,
} from "@/lib/geo/h3";
import { createPrismaTreeStores } from "@/lib/trees/adapters";
import { createTestTreeHarness } from "@/lib/trees/testing";

import {
  NOW,
  argsAt,
  createPrismaMock,
  makeMilestone,
  makeMilestoneVerification,
  makeTree,
  makeUser,
} from "./fixtures";

const DAY_MS = 24 * 60 * 60 * 1000;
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
  innerPoint: Coordinates;
  outerPoint: Coordinates;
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

    const innerPoint = offsetMeters(midpoint, unitNorth * 10, unitEast * 10);
    const outerPoint = offsetMeters(midpoint, -unitNorth * 5, -unitEast * 5);

    if (latLngToCell(innerPoint[0], innerPoint[1], 7) !== cellA) continue;
    if (latLngToCell(outerPoint[0], outerPoint[1], 7) !== cellB) continue;

    return {
      cellA,
      cellB,
      innerPoint: { latitude: innerPoint[0], longitude: innerPoint[1] },
      outerPoint: { latitude: outerPoint[0], longitude: outerPoint[1] },
    };
  }

  throw new Error("Could not construct an adjacent Res-7 hex edge pair");
}

function setupPrismaCreate(rows: readonly Record<string, unknown>[]) {
  const mock = createPrismaMock();
  mock.on("user.findUnique", () => ({ points: 50, trustTier: "SEEDLING" }));
  mock.on("tree.count", () => 0);
  mock.on("tree.findMany", () => []);
  mock.on("milestoneVerification.findMany", () => rows);
  mock.on("user.updateMany", () => ({ count: 1 }));
  mock.on("tree.create", () => ({ id: "tree-created" }));
  mock.on("treeMilestone.create", () => ({ id: "milestone-created" }));
  return mock;
}

function setupInMemoryCreate(
  verifications: readonly Readonly<{
    verifierH3Res7?: string | null;
    verifierLatitude: number | null;
    verifierLongitude: number | null;
  }>[],
) {
  return createTestTreeHarness({
    now: NOW,
    seed: {
      users: [makeUser({ id: "planter-1", username: "planter", points: 50 })],
      trees: [
        makeTree({
          id: "tree-old",
          planterId: "other-planter",
          latitude: 48,
          longitude: 48,
          status: "ESTABLISHED",
          isAuthentic: true,
        }),
      ],
      milestones: [
        makeMilestone({
          id: "milestone-old",
          treeId: "tree-old",
          stage: "PLANTING",
          status: "OPEN_LOCAL",
        }),
      ],
      milestoneVerifications: verifications.map((verification, index) =>
        makeMilestoneVerification({
          id: `mver-${index + 1}`,
          milestoneId: "milestone-old",
          verifierId: `verifier-${index + 1}`,
          verifierLatitude: verification.verifierLatitude,
          verifierLongitude: verification.verifierLongitude,
          verifierH3Res7: verification.verifierH3Res7 ?? null,
          createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
        }),
      ),
    },
  });
}

describe("local verification H3 index persistence", () => {
  it("persists verifierH3Res7 derived from verifier coordinates in the Prisma adapter", async () => {
    const mock = createPrismaMock();
    mock.on("treeMilestone.findUnique", () => ({
      id: "milestone-1",
      treeId: "tree-1",
      stage: "PLANTING",
      status: "OPEN_LOCAL",
      stakeDebited: 5,
      tree: {
        id: "tree-1",
        planterId: "planter-1",
        status: "LISTED",
        isAuthentic: false,
        dateVerified: null,
        localBountyId: null,
        localBounty: null,
        archivedAt: null,
        planter: {
          username: "planter-1",
          referrer: null,
          points: 10,
          trustTier: "SEEDLING",
          referralActivatedAt: null,
          referralSurvivalBonusAt: null,
        },
      },
    }));
    mock.on("milestoneVerification.findMany", () => []);
    mock.on("user.findUnique", () => ({
      points: 20,
      trustTier: "SEEDLING",
      username: "verifier-1",
      referrer: null,
    }));
    mock.on("milestoneVerification.count", () => 0);
    mock.on("user.updateMany", () => ({ count: 1 }));
    mock.on("milestoneVerification.create", () => ({ id: "mver-new" }));
    mock.on("treeMilestone.updateMany", () => ({ count: 1 }));
    mock.on("tree.updateMany", () => ({ count: 1 }));

    const latitude = 6.522273472641387;
    const longitude = 3.374057618356867;
    const stores = createPrismaTreeStores(mock.prisma);

    const result = await stores.lifecycle.submitLocalVerification(
      {
        callerId: "verifier-1",
        milestoneId: "milestone-1",
        latitude,
        longitude,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: latitude,
        capturedLng: longitude,
        capturedAt: NOW,
        phash: null,
        exifStatus: "STRIPPED",
        exifTakenAt: null,
        exifLat: null,
        exifLng: null,
        distanceMeters: 10,
        aiContinuityMatched: false,
        aiContinuityCheckedAt: NOW,
      },
      NOW,
    );

    expect(result).toMatchObject({ ok: true });
    expect(argsAt(mock, "milestoneVerification.create").data).toMatchObject({
      verifierH3Res7: indexTreeLocation(latitude, longitude).h3Res7,
    });
  });

  it("persists verifierH3Res7 in the in-memory milestone store", async () => {
    const latitude = 6.522273472641387;
    const longitude = 3.374057618356867;
    const harness = createTestTreeHarness({
      now: NOW,
      seed: {
        users: [
          makeUser({ id: "planter-1", username: "planter", points: 10 }),
          makeUser({ id: "verifier-1", username: "verifier", points: 20 }),
        ],
        trees: [
          makeTree({
            id: "tree-1",
            planterId: "planter-1",
            status: "LISTED",
            latitude: 6.524379,
            longitude: 3.379206,
          }),
        ],
        milestones: [
          makeMilestone({
            id: "milestone-1",
            treeId: "tree-1",
            stage: "PLANTING",
            status: "OPEN_LOCAL",
          }),
        ],
      },
    });

    const result = await harness.stores.ports.lifecycle.submitLocalVerification(
      {
        callerId: "verifier-1",
        milestoneId: "milestone-1",
        latitude,
        longitude,
        isAuthentic: true,
        mediaUrl:
          "https://res.cloudinary.com/demo/image/upload/v1/tree-verifications/fresh.jpg",
        mediaHandle: "handle-1",
        capturedLat: latitude,
        capturedLng: longitude,
        capturedAt: NOW,
        phash: null,
        exifStatus: "STRIPPED",
        exifTakenAt: null,
        exifLat: null,
        exifLng: null,
        distanceMeters: 10,
        aiContinuityMatched: false,
        aiContinuityCheckedAt: NOW,
      },
      NOW,
    );

    expect(result).toMatchObject({ ok: true });
    const verification = [...harness.stores.milestoneVerifications.values()][0];
    expect(verification?.verifierH3Res7).toBe(
      indexTreeLocation(latitude, longitude).h3Res7,
    );
  });
});

describe("sparse-area createTree H3 discovery signal", () => {
  it("queries gridDisk discovery cells plus null-h3 coordinate fallback in the Prisma adapter", async () => {
    const { cellB, innerPoint, outerPoint } = findAcrossHexEdgePair();
    const discoveryCells = getDiscoveryCells(
      innerPoint.latitude,
      innerPoint.longitude,
      2,
    );
    expect(discoveryCells).toContain(cellB);
    expect(
      getDistanceMeters(
        { lat: innerPoint.latitude, lng: innerPoint.longitude },
        { lat: outerPoint.latitude, lng: outerPoint.longitude },
      ),
    ).toBeLessThanOrEqual(2000);

    const active = setupPrismaCreate([
      {
        verifierH3Res7: cellB,
        verifierLatitude: outerPoint.latitude,
        verifierLongitude: outerPoint.longitude,
      },
    ]);
    await createPrismaTreeStores(active.prisma).lifecycle.createTree(
      {
        callerId: "user-1",
        latitude: innerPoint.latitude,
        longitude: innerPoint.longitude,
      },
      NOW,
    );

    const where = argsAt(active, "milestoneVerification.findMany").where as {
      createdAt: { gte: Date };
      verifierId: { not: string };
      OR: Array<Record<string, unknown>>;
      AND: Array<Record<string, unknown>>;
    };
    const latitudeDelta = 2000 / METERS_PER_DEGREE;
    const longitudeDelta =
      2000 /
      (METERS_PER_DEGREE *
        Math.cos((innerPoint.latitude * Math.PI) / 180));
    expect(where.createdAt).toEqual({
      gte: new Date(NOW.getTime() - 90 * DAY_MS),
    });
    expect(where.verifierId).toEqual({ not: "user-1" });
    expect(where.OR).toEqual([
      { verifierH3Res7: { in: discoveryCells } },
      { verifierH3Res7: null },
    ]);
    expect(where.AND).toEqual([
      {
        verifierLatitude: {
          gte: innerPoint.latitude - latitudeDelta,
          lte: innerPoint.latitude + latitudeDelta,
        },
        verifierLongitude: {
          gte: innerPoint.longitude - longitudeDelta,
          lte: innerPoint.longitude + longitudeDelta,
        },
      },
    ]);
    expect(argsAt(active, "treeMilestone.create").data).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: false,
    });

    const sparse = setupPrismaCreate([]);
    await createPrismaTreeStores(sparse.prisma).lifecycle.createTree(
      {
        callerId: "user-1",
        latitude: innerPoint.latitude,
        longitude: innerPoint.longitude,
      },
      NOW,
    );
    expect(argsAt(sparse, "treeMilestone.create").data).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: true,
    });
  });

  it("clears requiresLandmarkPhoto for a verifier ~1.9 km away in a ring-2 cell", async () => {
    const planting = { latitude: 6.510873895158689, longitude: 3.37343199999998 };
    const verifier = { latitude: 6.527943, longitude: 3.373432 };
    const verifierCell = indexTreeLocation(
      verifier.latitude,
      verifier.longitude,
    ).h3Res7;

    expect(
      getDistanceMeters(
        { lat: planting.latitude, lng: planting.longitude },
        { lat: verifier.latitude, lng: verifier.longitude },
      ),
    ).toBeLessThanOrEqual(2000);
    expect(
      getDiscoveryCells(planting.latitude, planting.longitude, 1),
    ).not.toContain(verifierCell);
    expect(
      getDiscoveryCells(planting.latitude, planting.longitude, 2),
    ).toContain(verifierCell);

    const harness = setupInMemoryCreate([
      {
        verifierH3Res7: verifierCell,
        verifierLatitude: verifier.latitude,
        verifierLongitude: verifier.longitude,
      },
    ]);

    const result = await harness.lifecycle.createTree(
      { id: "planter-1", username: "planter" },
      planting,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const milestone = [...harness.stores.milestones.values()].find(
      (candidate) => candidate.treeId === result.treeId,
    );
    expect(milestone).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: false,
    });
  });

  it("clears requiresLandmarkPhoto for an adjacent Res-7 verifier within 2000 m", async () => {
    const { cellB, innerPoint, outerPoint } = findAcrossHexEdgePair();
    const harness = setupInMemoryCreate([
      {
        verifierH3Res7: cellB,
        verifierLatitude: outerPoint.latitude,
        verifierLongitude: outerPoint.longitude,
      },
    ]);

    const result = await harness.lifecycle.createTree(
      { id: "planter-1", username: "planter" },
      { latitude: innerPoint.latitude, longitude: innerPoint.longitude },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const milestone = [...harness.stores.milestones.values()].find(
      (candidate) => candidate.treeId === result.treeId,
    );
    expect(milestone).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: false,
    });
  });

  it("keeps requiresLandmarkPhoto when the only verifier is in the Res-7 ring beyond 2000 m", async () => {
    const { cellA, cellB } = findAcrossHexEdgePair();
    const center = cellToLatLng(cellA);
    const neighborCenter = cellToLatLng(cellB);
    const planting = { latitude: center[0], longitude: center[1] };
    const verifier = {
      latitude: neighborCenter[0],
      longitude: neighborCenter[1],
    };

    expect(getDiscoveryCells(center[0], center[1])).toContain(cellB);
    expect(
      getDistanceMeters(
        { lat: planting.latitude, lng: planting.longitude },
        { lat: verifier.latitude, lng: verifier.longitude },
      ),
    ).toBeGreaterThan(2000);

    const harness = setupInMemoryCreate([
      {
        verifierH3Res7: cellB,
        verifierLatitude: verifier.latitude,
        verifierLongitude: verifier.longitude,
      },
    ]);

    const result = await harness.lifecycle.createTree(
      { id: "planter-1", username: "planter" },
      planting,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const milestone = [...harness.stores.milestones.values()].find(
      (candidate) => candidate.treeId === result.treeId,
    );
    expect(milestone).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: true,
    });
  });

  it("keeps requiresLandmarkPhoto when no active verifier exists and honors the null-h3 fallback within 2000 m", async () => {
    const { cellA } = findAcrossHexEdgePair();
    const center = cellToLatLng(cellA);
    const planting = { latitude: center[0], longitude: center[1] };

    const none = setupInMemoryCreate([]);
    const noneResult = await none.lifecycle.createTree(
      { id: "planter-1", username: "planter" },
      planting,
    );
    expect(noneResult.ok).toBe(true);
    if (!noneResult.ok) return;
    const noneMilestone = [...none.stores.milestones.values()].find(
      (candidate) => candidate.treeId === noneResult.treeId,
    );
    expect(noneMilestone).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: true,
    });

    const fallbackPoint = offsetMeters(
      [center[0], center[1]],
      500,
      0,
    );
    const fallback = setupInMemoryCreate([
      {
        verifierH3Res7: null,
        verifierLatitude: fallbackPoint[0],
        verifierLongitude: fallbackPoint[1],
      },
    ]);
    const fallbackResult = await fallback.lifecycle.createTree(
      { id: "planter-1", username: "planter" },
      planting,
    );
    expect(fallbackResult.ok).toBe(true);
    if (!fallbackResult.ok) return;
    const fallbackMilestone = [...fallback.stores.milestones.values()].find(
      (candidate) => candidate.treeId === fallbackResult.treeId,
    );
    expect(fallbackMilestone).toMatchObject({
      stage: "PLANTING",
      requiresLandmarkPhoto: false,
    });
  });
});
