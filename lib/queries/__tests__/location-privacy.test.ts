import { describe, expect, it } from "vitest";

import {
  getPublicLocation,
  indexTreeLocation,
  tryGetPublicLocation,
} from "@/lib/geo/h3";
import {
  queryNearbyTree,
  queryRecentVerifiedTrees,
  queryTreeById,
  queryTreeExactLocation,
  queryTreeForReport,
  queryTrees,
} from "@/lib/queries/trees";
import { computeGeoBoundingBox } from "@/lib/queries/rules";
import { buildTreeDetailJsonLd } from "@/lib/seo/json-ld";
import { buildPublicTreeMetaSummary } from "@/lib/seo/tree-metadata";
import { treeHexPolygonToGeoJson, treesToGeoJson } from "@/lib/trees/map-utils";
import { calculateDistance } from "@/lib/utils";
import { createFakeDb, lastArgs } from "./fixtures";

const RAW_LAT = 6.524379;
const RAW_LNG = 3.379206;
const CREATED_AT = new Date("2026-12-20T00:00:00.000Z");

const PRIVATE_LOCATION = getPublicLocation({
  latitude: RAW_LAT,
  longitude: RAW_LNG,
  isPublicExactPin: false,
});
const H3_INDEXES = indexTreeLocation(RAW_LAT, RAW_LNG);

const RAW_NUMBER_STRINGS = [
  RAW_LAT.toFixed(6),
  RAW_LNG.toFixed(6),
  RAW_LAT.toFixed(4),
  RAW_LNG.toFixed(4),
];

function expectNoRawPrivateCoordinates(value: unknown) {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  for (const raw of RAW_NUMBER_STRINGS) {
    expect(serialized).not.toContain(raw);
  }
}

function makeTreeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "tree-private-1",
    latitude: RAW_LAT,
    longitude: RAW_LNG,
    h3Res9: H3_INDEXES.h3Res9,
    isPublicExactPin: false,
    countryCode: "NG",
    status: "ESTABLISHED",
    isAuthentic: true,
    createdAt: CREATED_AT,
    speciesName: "Oak",
    planter: { username: "alice" },
    mediaEvidence: [],
    localBounty: null,
    _count: { verifications: 1 },
    milestones: [],
    reports: [],
    verifications: [],
    ...overrides,
  };
}

describe("location privacy fixture precondition", () => {
  it("uses a real coordinate whose 6dp and 4dp values differ from its Res-9 centroid", () => {
    expect(PRIVATE_LOCATION.isPublicExactPin).toBe(false);
    expect(PRIVATE_LOCATION.latitude).not.toBe(RAW_LAT);
    expect(PRIVATE_LOCATION.longitude).not.toBe(RAW_LNG);
    expect(RAW_LAT.toFixed(6)).not.toBe(PRIVATE_LOCATION.latitude.toFixed(6));
    expect(RAW_LNG.toFixed(6)).not.toBe(PRIVATE_LOCATION.longitude.toFixed(6));
    expect(RAW_LAT.toFixed(4)).not.toBe(PRIVATE_LOCATION.latitude.toFixed(4));
    expect(RAW_LNG.toFixed(4)).not.toBe(PRIVATE_LOCATION.longitude.toFixed(4));
    expect(PRIVATE_LOCATION.zoneCode).toMatch(/^H3-/);
  });
});

describe("public location privacy shield (Review Focus #3)", () => {
  it("never leaks raw private coordinates across public queries, GeoJSON, JSON-LD, or metadata/OG", async () => {
    const db = createFakeDb();

    db.tree.findMany.mockResolvedValue([makeTreeRow()]);
    const trees = await queryTrees(db);
    expect(trees).toHaveLength(1);
    expect(trees[0]).toMatchObject({
      id: "tree-private-1",
      latitude: PRIVATE_LOCATION.latitude,
      longitude: PRIVATE_LOCATION.longitude,
      h3Res9: H3_INDEXES.h3Res9,
      zoneCode: PRIVATE_LOCATION.zoneCode,
      isPublicExactPin: false,
    });
    expectNoRawPrivateCoordinates(trees);
    expect(lastArgs(db.tree.findMany).select).toMatchObject({
      h3Res9: true,
      isPublicExactPin: true,
    });

    db.tree.findUnique.mockResolvedValue(makeTreeRow());
    const detail = await queryTreeById(db, "tree-private-1");
    expect(detail).toMatchObject({
      id: "tree-private-1",
      latitude: PRIVATE_LOCATION.latitude,
      longitude: PRIVATE_LOCATION.longitude,
      h3Res9: H3_INDEXES.h3Res9,
      zoneCode: PRIVATE_LOCATION.zoneCode,
      isPublicExactPin: false,
      publicHexBoundary: PRIVATE_LOCATION.hexBoundary,
      countryCode: "NG",
    });
    expectNoRawPrivateCoordinates(detail);
    expect(lastArgs(db.tree.findUnique).select).toMatchObject({
      h3Res9: true,
      isPublicExactPin: true,
    });

    db.tree.findMany.mockResolvedValue([makeTreeRow()]);
    const recent = await queryRecentVerifiedTrees(db, 4);
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({
      id: "tree-private-1",
      latitude: PRIVATE_LOCATION.latitude,
      longitude: PRIVATE_LOCATION.longitude,
      h3Res9: H3_INDEXES.h3Res9,
      zoneCode: PRIVATE_LOCATION.zoneCode,
      isPublicExactPin: false,
    });
    expectNoRawPrivateCoordinates(recent);
    expect(lastArgs(db.tree.findMany).select).toMatchObject({
      h3Res9: true,
      isPublicExactPin: true,
    });

    db.tree.findUnique.mockResolvedValue(makeTreeRow());
    const reportTree = await queryTreeForReport(db, "tree-private-1");
    expect(reportTree).toMatchObject({
      id: "tree-private-1",
      latitude: PRIVATE_LOCATION.latitude,
      longitude: PRIVATE_LOCATION.longitude,
      h3Res9: H3_INDEXES.h3Res9,
      zoneCode: PRIVATE_LOCATION.zoneCode,
      isPublicExactPin: false,
      publicHexBoundary: PRIVATE_LOCATION.hexBoundary,
    });
    expectNoRawPrivateCoordinates(reportTree);
    expect(lastArgs(db.tree.findUnique).select).toMatchObject({
      h3Res9: true,
      isPublicExactPin: true,
    });

    const geoJson = treesToGeoJson(trees);
    expect(geoJson.features).toHaveLength(1);
    expect(geoJson.features[0]).toMatchObject({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [PRIVATE_LOCATION.longitude, PRIVATE_LOCATION.latitude],
      },
      properties: {
        id: "tree-private-1",
        h3Res9: H3_INDEXES.h3Res9,
        zoneCode: PRIVATE_LOCATION.zoneCode,
        isPublicExactPin: false,
      },
    });
    expectNoRawPrivateCoordinates(geoJson);

    const hexGeoJson = treeHexPolygonToGeoJson(PRIVATE_LOCATION.hexBoundary);
    expect(hexGeoJson.type).toBe("FeatureCollection");
    expect(hexGeoJson.features).toHaveLength(1);
    expect(hexGeoJson.features[0].geometry.type).toBe("Polygon");
    expect(hexGeoJson.features[0].geometry.coordinates[0][0]).toEqual(
      hexGeoJson.features[0].geometry.coordinates[0][
        hexGeoJson.features[0].geometry.coordinates[0].length - 1
      ],
    );

    const jsonLd = buildTreeDetailJsonLd("https://mitimara.com", {
      id: "tree-private-1",
      latitude: detail?.latitude ?? PRIVATE_LOCATION.latitude,
      longitude: detail?.longitude ?? PRIVATE_LOCATION.longitude,
      createdAt: CREATED_AT,
      planterUsername: "alice",
      statusLabel: "Confirmed Real",
      verificationCount: 1,
      imageUrl: "https://res.cloudinary.com/demo/image/upload/tree.jpg",
      isPublicExactPin: false,
      zoneCode: PRIVATE_LOCATION.zoneCode,
    });
    expectNoRawPrivateCoordinates(jsonLd);
    expect(JSON.stringify(jsonLd)).toContain(PRIVATE_LOCATION.zoneCode);

    const meta = buildPublicTreeMetaSummary({
      title: "Tree #private — Confirmed Real",
      planterUsername: "alice",
      verificationCount: 1,
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      isPublicExactPin: false,
      zoneCode: PRIVATE_LOCATION.zoneCode,
      countryCode: "NG",
      imageUrl: "https://res.cloudinary.com/demo/image/upload/tree.jpg",
    });
    expect(meta.description).toContain("NG");
    expect(meta.description).toContain("Approximate zone");
    expect(meta.description).toContain(PRIVATE_LOCATION.zoneCode);
    expect(meta.ogImage).toContain("/api/og?");
    expectNoRawPrivateCoordinates(meta.description);
    expectNoRawPrivateCoordinates(meta.ogImage);
    expectNoRawPrivateCoordinates(decodeURIComponent(meta.ogImage));
  });

  it("keeps queryNearbyTree exact for the authenticated verifier path", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([makeTreeRow()]);

    const result = await queryNearbyTree(
      db,
      "verifier-1",
      RAW_LAT,
      RAW_LNG,
    );

    expect(result).toMatchObject({
      id: "tree-private-1",
      latitude: RAW_LAT,
      longitude: RAW_LNG,
    });
  });

  it("returns exact coordinates publicly when the planter opts in to a public exact pin", async () => {
    const exactRow = makeTreeRow({ isPublicExactPin: true });
    const db = createFakeDb();

    db.tree.findMany.mockResolvedValue([exactRow]);
    const trees = await queryTrees(db, {
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      radius: 0.05,
      sortBy: "distance",
    });
    expect(trees).toHaveLength(1);
    expect(trees[0]).toMatchObject({
      id: "tree-private-1",
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      h3Res9: H3_INDEXES.h3Res9,
      zoneCode: PRIVATE_LOCATION.zoneCode,
      isPublicExactPin: true,
    });
    expect(trees[0].distance).toBeCloseTo(0, 6);

    db.tree.findUnique.mockResolvedValue(exactRow);
    const detail = await queryTreeById(db, "tree-private-1");
    expect(detail).toMatchObject({
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      isPublicExactPin: true,
      zoneCode: PRIVATE_LOCATION.zoneCode,
    });

    db.tree.findMany.mockResolvedValue([exactRow]);
    const recent = await queryRecentVerifiedTrees(db, 4);
    expect(recent[0]).toMatchObject({
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      isPublicExactPin: true,
      zoneCode: PRIVATE_LOCATION.zoneCode,
    });

    db.tree.findUnique.mockResolvedValue(exactRow);
    const reportTree = await queryTreeForReport(db, "tree-private-1");
    expect(reportTree).toMatchObject({
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      isPublicExactPin: true,
      zoneCode: PRIVATE_LOCATION.zoneCode,
    });

    const geoJson = treesToGeoJson(trees);
    expect(geoJson.features[0].geometry.coordinates).toEqual([
      RAW_LNG,
      RAW_LAT,
    ]);
    expect(geoJson.features[0].properties.isPublicExactPin).toBe(true);

    const meta = buildPublicTreeMetaSummary({
      title: "Tree #private — Confirmed Real",
      planterUsername: "alice",
      verificationCount: 1,
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      isPublicExactPin: true,
      zoneCode: PRIVATE_LOCATION.zoneCode,
      countryCode: "NG",
    });
    const exactLabel = `${RAW_LAT.toFixed(4)}, ${RAW_LNG.toFixed(4)}`;
    expect(meta.description).toContain(exactLabel);
    expect(meta.ogImage).toContain(encodeURIComponent(exactLabel));
  });
});

describe("anti-trilateration public distance search", () => {
  it("filters and computes distance against the Res-9 centroid, not raw private coordinates", async () => {
    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([makeTreeRow()]);

    const excluded = await queryTrees(db, {
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      radius: 0.05,
      sortBy: "distance",
    });
    expect(excluded).toEqual([]);

    db.tree.findMany.mockResolvedValue([makeTreeRow()]);
    const included = await queryTrees(db, {
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      radius: 0.2,
      sortBy: "distance",
    });
    expect(included).toHaveLength(1);
    const expectedKm = calculateDistance(
      RAW_LAT,
      RAW_LNG,
      PRIVATE_LOCATION.latitude,
      PRIVATE_LOCATION.longitude,
    );
    expect(included[0].latitude).toBe(PRIVATE_LOCATION.latitude);
    expect(included[0].longitude).toBe(PRIVATE_LOCATION.longitude);
    expect(included[0].distance).toBeCloseTo(expectedKm, 6);
    expect(included[0].distance).toBeGreaterThan(0.05);

    db.tree.findMany.mockResolvedValue([
      makeTreeRow({ isPublicExactPin: true }),
    ]);
    const exact = await queryTrees(db, {
      latitude: RAW_LAT,
      longitude: RAW_LNG,
      radius: 0.05,
      sortBy: "distance",
    });
    expect(exact).toHaveLength(1);
    expect(exact[0].distance).toBeCloseTo(0, 6);
  });

  it("pads the SQL bounding box by 0.5 km so centroid-in-range trees at the radius edge are not dropped", async () => {
    const queryLatitude = 6.52524471943741;
    const queryLongitude = 3.380281365903028;
    const radius = 0.1;

    const centroidDistance = calculateDistance(
      queryLatitude,
      queryLongitude,
      PRIVATE_LOCATION.latitude,
      PRIVATE_LOCATION.longitude,
    );
    const rawDistance = calculateDistance(
      queryLatitude,
      queryLongitude,
      RAW_LAT,
      RAW_LNG,
    );
    expect(centroidDistance).toBeLessThanOrEqual(radius);
    expect(rawDistance).toBeGreaterThan(radius);

    const unpaddedBox = computeGeoBoundingBox(
      queryLatitude,
      queryLongitude,
      radius,
    );
    expect(unpaddedBox).not.toBeNull();
    expect(RAW_LNG).toBeLessThan(unpaddedBox?.minLng ?? 0);

    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([makeTreeRow()]);

    const result = await queryTrees(db, {
      latitude: queryLatitude,
      longitude: queryLongitude,
      radius,
      sortBy: "distance",
    });
    expect(result).toHaveLength(1);
    expect(result[0].distance).toBeCloseTo(centroidDistance, 6);

    const where = lastArgs(db.tree.findMany).where as {
      latitude: { gte: number; lte: number };
      longitude: { gte: number; lte: number };
    };
    expect(where.longitude.gte).toBeLessThanOrEqual(RAW_LNG);
    expect(where.latitude.gte).toBeLessThanOrEqual(RAW_LAT);
    expect(where.longitude.gte).toBeLessThan(unpaddedBox?.minLng ?? 0);
  });
});

describe("resilient handling of invalid stored coordinates", () => {
  it("tryGetPublicLocation returns null for non-finite or out-of-range coordinates", () => {
    const invalid = [
      { latitude: Number.NaN, longitude: RAW_LNG },
      { latitude: RAW_LAT, longitude: Number.POSITIVE_INFINITY },
      { latitude: 999, longitude: RAW_LNG },
      { latitude: RAW_LAT, longitude: -181 },
    ];
    for (const coords of invalid) {
      expect(
        tryGetPublicLocation({ ...coords, isPublicExactPin: false }),
      ).toBeNull();
    }
    expect(
      tryGetPublicLocation({
        latitude: RAW_LAT,
        longitude: RAW_LNG,
        isPublicExactPin: false,
      })?.h3Res9,
    ).toBe(H3_INDEXES.h3Res9);
  });

  it("skips malformed rows without throwing across all four public tree queries", async () => {
    const malformedRows = [
      { latitude: Number.NaN, longitude: RAW_LNG },
      { latitude: RAW_LAT, longitude: Number.POSITIVE_INFINITY },
      { latitude: 999, longitude: RAW_LNG },
    ];

    const db = createFakeDb();
    db.tree.findMany.mockResolvedValue([
      makeTreeRow({ id: "valid" }),
      ...malformedRows.map((coords, index) =>
        makeTreeRow({ id: `bad-${index}`, ...coords }),
      ),
    ]);

    const trees = await queryTrees(db);
    expect(trees.map((tree) => tree.id)).toEqual(["valid"]);

    const recent = await queryRecentVerifiedTrees(db, 4);
    expect(recent.map((tree) => tree.id)).toEqual(["valid"]);

    db.tree.findUnique.mockResolvedValue(
      makeTreeRow({ id: "bad-detail", ...malformedRows[0] }),
    );
    await expect(queryTreeById(db, "bad-detail")).resolves.toBeNull();

    db.tree.findUnique.mockResolvedValue(
      makeTreeRow({ id: "bad-report", ...malformedRows[1] }),
    );
    await expect(queryTreeForReport(db, "bad-report")).resolves.toBeNull();

    for (const coords of malformedRows) {
      db.tree.findMany.mockResolvedValue([
        makeTreeRow({ id: "only-bad", ...coords }),
      ]);
      await expect(queryTrees(db)).resolves.toEqual([]);
    }
  });
});

describe("queryTreeExactLocation authorization", () => {
  const baseRow = {
    id: "tree-private-1",
    planterId: "planter-1",
    latitude: RAW_LAT,
    longitude: RAW_LNG,
    h3Res9: H3_INDEXES.h3Res9,
    isPublicExactPin: false,
    archivedAt: null,
  };

  it("selects exact coordinates for the planter, Admin, or anyone when publicly pinned", async () => {
    const db = createFakeDb();
    db.tree.findUnique.mockResolvedValue(baseRow);

    await expect(
      queryTreeExactLocation(db, "tree-private-1", "planter-1", false),
    ).resolves.toEqual({
      status: "ok",
      data: {
        latitude: RAW_LAT,
        longitude: RAW_LNG,
        h3Res9: H3_INDEXES.h3Res9,
        isPublicExactPin: false,
      },
    });
    expect(lastArgs(db.tree.findUnique).select).toEqual({
      id: true,
      planterId: true,
      latitude: true,
      longitude: true,
      h3Res9: true,
      isPublicExactPin: true,
      archivedAt: true,
    });

    await expect(
      queryTreeExactLocation(db, "tree-private-1", "admin-1", true),
    ).resolves.toMatchObject({ status: "ok" });

    db.tree.findUnique.mockResolvedValue({
      ...baseRow,
      isPublicExactPin: true,
    });
    await expect(
      queryTreeExactLocation(db, "tree-private-1", "other-1", false),
    ).resolves.toEqual({
      status: "ok",
      data: {
        latitude: RAW_LAT,
        longitude: RAW_LNG,
        h3Res9: H3_INDEXES.h3Res9,
        isPublicExactPin: true,
      },
    });
  });

  it("returns forbidden for other authenticated users and not_found for archived or missing trees", async () => {
    const db = createFakeDb();
    db.tree.findUnique.mockResolvedValue(baseRow);

    await expect(
      queryTreeExactLocation(db, "tree-private-1", "other-1", false),
    ).resolves.toEqual({ status: "forbidden" });

    db.tree.findUnique.mockResolvedValue({
      ...baseRow,
      archivedAt: new Date("2026-12-21T00:00:00.000Z"),
    });
    await expect(
      queryTreeExactLocation(db, "tree-private-1", "planter-1", false),
    ).resolves.toEqual({ status: "not_found" });

    db.tree.findUnique.mockResolvedValue(null);
    await expect(
      queryTreeExactLocation(db, "missing-tree", "admin-1", true),
    ).resolves.toEqual({ status: "not_found" });
  });
});
