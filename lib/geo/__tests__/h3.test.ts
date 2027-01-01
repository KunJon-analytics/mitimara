import {
  cellArea,
  cellToBoundary,
  cellToLatLng,
  cellToParent,
  getPentagons,
  getResolution,
  greatCircleDistance,
  gridDisk,
  isValidCell,
  latLngToCell,
} from "h3-js";
import { describe, expect, it } from "vitest";

import {
  bountyBoundaryGeoJsonSchema,
  isPointInGeoJsonBoundary,
  type BountyBoundaryGeoJson,
} from "@/lib/geo/boundary";
import {
  H3_STATS_RESOLUTIONS,
  H3CoverageLimitError,
  MAX_BOUNTY_H3_CELLS,
  RES_DENSITY,
  RES_DISCOVERY,
  RES_PRIVACY,
  RES_REGION,
  RES_ZONE,
  cellsToGeoJsonBoundary,
  cellsToSelectableFeatureCollection,
  circleToCoverageCells,
  computeGeoJsonBoundsSummary,
  formatH3ZoneCode,
  getCellBoundaryRingGeoJson,
  getCellDensityPerKm2,
  getCellsTotalAreaKm2,
  getDiscoveryCells,
  getDistanceMeters,
  getPublicLocation,
  getZoneGridCells,
  indexTreeLocation,
  polygonToCoverageCells,
} from "@/lib/geo/h3";

const CENTER = { lat: 6.5244, lng: 3.3792 };

function destinationPoint(
  lat: number,
  lng: number,
  distanceKm: number,
  bearingRad: number,
): [number, number] {
  const earthRadiusKm = 6371.007180918475;
  const angular = distanceKm / earthRadiusKm;
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const sinLat2 =
    Math.sin(latRad) * Math.cos(angular) +
    Math.cos(latRad) * Math.sin(angular) * Math.cos(bearingRad);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
  const lng2 =
    lngRad +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angular) * Math.cos(latRad),
      Math.cos(angular) - Math.sin(latRad) * Math.sin(lat2),
    );
  const lngDeg = ((((lng2 * 180) / Math.PI) + 540) % 360) - 180;
  return [(lat2 * 180) / Math.PI, lngDeg];
}

function squareBoundary(
  centerLat: number,
  centerLng: number,
  delta: number,
): { type: "Polygon"; coordinates: [number, number][][] } {
  return {
    type: "Polygon",
    coordinates: [
      [
        [centerLng - delta, centerLat - delta],
        [centerLng + delta, centerLat - delta],
        [centerLng + delta, centerLat + delta],
        [centerLng - delta, centerLat + delta],
        [centerLng - delta, centerLat - delta],
      ],
    ],
  };
}

describe("h3 constants", () => {
  it("exposes the documented resolution constants", () => {
    expect(RES_REGION).toBe(6);
    expect(RES_DISCOVERY).toBe(7);
    expect(RES_ZONE).toBe(8);
    expect(RES_PRIVACY).toBe(9);
    expect(RES_DENSITY).toBe(10);
    expect(H3_STATS_RESOLUTIONS).toEqual([6, 7, 8, 9]);
    expect(MAX_BOUNTY_H3_CELLS).toBe(500);
  });
});

describe("indexTreeLocation", () => {
  it("derives parent cells consistently from the Res-10 child", () => {
    const indexes = indexTreeLocation(CENTER.lat, CENTER.lng);
    const expectedRes10 = latLngToCell(CENTER.lat, CENTER.lng, 10);

    expect(indexes.h3Res10).toBe(expectedRes10);
    expect(indexes.h3Res9).toBe(cellToParent(expectedRes10, 9));
    expect(indexes.h3Res8).toBe(cellToParent(expectedRes10, 8));
    expect(indexes.h3Res7).toBe(cellToParent(expectedRes10, 7));
    expect(indexes.h3Res6).toBe(cellToParent(expectedRes10, 6));

    for (const [resolution, cell] of [
      [6, indexes.h3Res6],
      [7, indexes.h3Res7],
      [8, indexes.h3Res8],
      [9, indexes.h3Res9],
      [10, indexes.h3Res10],
    ] as const) {
      expect(isValidCell(cell)).toBe(true);
      expect(getResolution(cell)).toBe(resolution);
    }
  });

  it("rejects invalid or non-finite coordinates", () => {
    expect(() => indexTreeLocation(91, 0)).toThrow();
    expect(() => indexTreeLocation(-91, 0)).toThrow();
    expect(() => indexTreeLocation(0, 181)).toThrow();
    expect(() => indexTreeLocation(0, -181)).toThrow();
    expect(() => indexTreeLocation(Number.NaN, 0)).toThrow();
    expect(() =>
      indexTreeLocation(0, Number.POSITIVE_INFINITY),
    ).toThrow();
  });
});

describe("getDiscoveryCells & pentagon safety", () => {
  it("returns center + 6 neighbors on a regular hexagon", () => {
    const cell = latLngToCell(CENTER.lat, CENTER.lng, RES_DISCOVERY);
    const cells = getDiscoveryCells(CENTER.lat, CENTER.lng);
    expect(cells.length).toBe(7);
    expect(cells).toContain(cell);
    expect(new Set(cells).size).toBe(7);
  });

  it("supports k=2 ring-2 discovery cells and validates k as a non-negative integer", () => {
    const cell = latLngToCell(CENTER.lat, CENTER.lng, RES_DISCOVERY);
    const cells = getDiscoveryCells(CENTER.lat, CENTER.lng, 2);
    expect(cells.length).toBe(19);
    expect(new Set(cells).size).toBe(19);
    expect(cells).toContain(cell);
    expect(() => getDiscoveryCells(CENTER.lat, CENTER.lng, -1)).toThrow(
      RangeError,
    );
    expect(() => getDiscoveryCells(CENTER.lat, CENTER.lng, 1.5)).toThrow(
      RangeError,
    );
    expect(() => getDiscoveryCells(CENTER.lat, CENTER.lng, Number.NaN)).toThrow(
      RangeError,
    );
  });

  it("uses gridDisk safely around every Res-7 pentagon without throwing", () => {
    const pentagons = getPentagons(RES_DISCOVERY);
    expect(pentagons.length).toBe(12);

    for (const pentagon of pentagons) {
      const [lat, lng] = cellToLatLng(pentagon);
      expect(() => getDiscoveryCells(lat, lng)).not.toThrow();
      const cells = getDiscoveryCells(lat, lng);
      expect(cells.length).toBe(6);
      expect(cells).toContain(pentagon);

      for (const neighbor of cells) {
        const [neighborLat, neighborLng] = cellToLatLng(neighbor);
        expect(() =>
          getDiscoveryCells(neighborLat, neighborLng),
        ).not.toThrow();
        const neighborCells = getDiscoveryCells(neighborLat, neighborLng);
        expect([6, 7]).toContain(neighborCells.length);
      }
    }
  });
});

describe("distance and formatting helpers", () => {
  it("getDistanceMeters matches H3 greatCircleDistance in meters", () => {
    const a = { lat: CENTER.lat, lng: CENTER.lng };
    const b = { lat: CENTER.lat + 0.001, lng: CENTER.lng };
    const expected = greatCircleDistance(
      [a.lat, a.lng],
      [b.lat, b.lng],
      "m",
    );
    const actual = getDistanceMeters(a, b);
    expect(actual).toBeCloseTo(expected, 6);
    expect(actual).toBeGreaterThan(100);
    expect(actual).toBeLessThan(120);
  });

  it("formatH3ZoneCode produces a deterministic uppercase short code", () => {
    expect(formatH3ZoneCode("892a107283fffff")).toBe("H3-892A10728");
  });
});

describe("getCellBoundaryRingGeoJson", () => {
  it("returns a closed [lng, lat] GeoJSON ring matching h3-js", () => {
    const cell = latLngToCell(CENTER.lat, CENTER.lng, RES_PRIVACY);
    const ring = getCellBoundaryRingGeoJson(cell);
    const raw = cellToBoundary(cell, true);

    expect(ring.length).toBeGreaterThanOrEqual(4);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring[0]).toEqual(raw[0]);
    expect(ring[0][0]).toBeCloseTo(CENTER.lng, 1);
    expect(ring[0][1]).toBeCloseTo(CENTER.lat, 1);

    for (const [lng, lat] of ring) {
      expect(Number.isFinite(lng)).toBe(true);
      expect(Number.isFinite(lat)).toBe(true);
      expect(lng).toBeGreaterThanOrEqual(-180);
      expect(lng).toBeLessThanOrEqual(180);
      expect(lat).toBeGreaterThanOrEqual(-90);
      expect(lat).toBeLessThanOrEqual(90);
    }
  });
});

describe("getPublicLocation", () => {
  it("defaults to the Res-9 centroid when isPublicExactPin is false or missing", () => {
    for (const isPublicExactPin of [false, undefined, null]) {
      const location = getPublicLocation({
        latitude: CENTER.lat,
        longitude: CENTER.lng,
        isPublicExactPin,
      });
      const expectedRes9 = latLngToCell(CENTER.lat, CENTER.lng, RES_PRIVACY);
      const [centerLat, centerLng] = cellToLatLng(expectedRes9);

      expect(location.isPublicExactPin).toBe(false);
      expect(location.h3Res9).toBe(expectedRes9);
      expect(location.latitude).toBeCloseTo(centerLat, 10);
      expect(location.longitude).toBeCloseTo(centerLng, 10);
      expect(
        location.latitude === CENTER.lat &&
          location.longitude === CENTER.lng,
      ).toBe(false);
      expect(location.zoneCode).toBe(formatH3ZoneCode(expectedRes9));
      expect(location.hexBoundary).toEqual(
        getCellBoundaryRingGeoJson(expectedRes9),
      );
    }
  });

  it("reuses a valid matching Res-9 cell and ignores invalid ones", () => {
    const existing = latLngToCell(CENTER.lat, CENTER.lng, RES_PRIVACY);
    const withExisting = getPublicLocation({
      latitude: CENTER.lat,
      longitude: CENTER.lng,
      h3Res9: existing,
      isPublicExactPin: false,
    });
    expect(withExisting.h3Res9).toBe(existing);
    const [existingLat, existingLng] = cellToLatLng(existing);
    expect(withExisting.latitude).toBeCloseTo(existingLat, 10);
    expect(withExisting.longitude).toBeCloseTo(existingLng, 10);

    const withWrongResolution = getPublicLocation({
      latitude: CENTER.lat,
      longitude: CENTER.lng,
      h3Res9: latLngToCell(CENTER.lat, CENTER.lng, RES_DISCOVERY),
      isPublicExactPin: false,
    });
    expect(withWrongResolution.h3Res9).toBe(
      latLngToCell(CENTER.lat, CENTER.lng, RES_PRIVACY),
    );

    const withGarbage = getPublicLocation({
      latitude: CENTER.lat,
      longitude: CENTER.lng,
      h3Res9: "not-a-cell",
      isPublicExactPin: false,
    });
    expect(withGarbage.h3Res9).toBe(
      latLngToCell(CENTER.lat, CENTER.lng, RES_PRIVACY),
    );
  });

  it("corrects a stale Res-9 cell that does not match the tree coordinates", () => {
    const expectedRes9 = latLngToCell(CENTER.lat, CENTER.lng, RES_PRIVACY);
    const staleRes9 = latLngToCell(6.6, 3.4, RES_PRIVACY);
    expect(staleRes9).not.toBe(expectedRes9);

    for (const isPublicExactPin of [false, true]) {
      const location = getPublicLocation({
        latitude: CENTER.lat,
        longitude: CENTER.lng,
        h3Res9: staleRes9,
        isPublicExactPin,
      });
      expect(location.h3Res9).toBe(expectedRes9);
      expect(location.zoneCode).toBe(formatH3ZoneCode(expectedRes9));
      expect(location.hexBoundary).toEqual(
        getCellBoundaryRingGeoJson(expectedRes9),
      );
    }
  });

  it("returns exact coordinates when isPublicExactPin is true", () => {
    const location = getPublicLocation({
      latitude: CENTER.lat,
      longitude: CENTER.lng,
      isPublicExactPin: true,
    });
    expect(location.isPublicExactPin).toBe(true);
    expect(location.latitude).toBe(CENTER.lat);
    expect(location.longitude).toBe(CENTER.lng);
    expect(location.h3Res9).toBe(
      latLngToCell(CENTER.lat, CENTER.lng, RES_PRIVACY),
    );
    expect(location.zoneCode).toBe(formatH3ZoneCode(location.h3Res9));
    expect(location.hexBoundary).toEqual(
      getCellBoundaryRingGeoJson(location.h3Res9),
    );
  });
});

describe("polygonToCoverageCells", () => {
  it("covers interior, edge, and corner points and returns only Res-8 cells", () => {
    const boundary = squareBoundary(CENTER.lat, CENTER.lng, 0.005);
    const cells = polygonToCoverageCells(boundary);

    expect(cells.length).toBeGreaterThan(0);
    expect(cells.length).toBeLessThanOrEqual(MAX_BOUNTY_H3_CELLS);
    expect(new Set(cells).size).toBe(cells.length);
    for (const cell of cells) {
      expect(isValidCell(cell)).toBe(true);
      expect(getResolution(cell)).toBe(RES_ZONE);
    }

    const covered = new Set(cells);
    const points: [number, number][] = [
      [CENTER.lat, CENTER.lng],
      [CENTER.lat - 0.005 + 1e-4, CENTER.lng - 0.005 + 1e-4],
      [CENTER.lat - 0.005 + 1e-4, CENTER.lng + 0.005 - 1e-4],
      [CENTER.lat + 0.005 - 1e-4, CENTER.lng - 0.005 + 1e-4],
      [CENTER.lat + 0.005 - 1e-4, CENTER.lng + 0.005 - 1e-4],
      [CENTER.lat - 0.005 + 1e-5, CENTER.lng],
      [CENTER.lat, CENTER.lng + 0.005 - 1e-5],
      [CENTER.lat + 0.005 - 1e-5, CENTER.lng],
      [CENTER.lat, CENTER.lng - 0.005 + 1e-5],
    ];
    for (const [lat, lng] of points) {
      expect(covered.has(latLngToCell(lat, lng, RES_ZONE))).toBe(true);
    }
  });

  it("supports MultiPolygon unions at the requested resolution", () => {
    const boundary: BountyBoundaryGeoJson = {
      type: "MultiPolygon",
      coordinates: [
        squareBoundary(CENTER.lat, CENTER.lng, 0.001).coordinates,
        squareBoundary(CENTER.lat + 0.01, CENTER.lng, 0.001).coordinates,
      ],
    };
    const cells = polygonToCoverageCells(boundary, RES_DISCOVERY);
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.length).toBeLessThanOrEqual(MAX_BOUNTY_H3_CELLS);
    const covered = new Set(cells);
    expect(
      covered.has(latLngToCell(CENTER.lat, CENTER.lng, RES_DISCOVERY)),
    ).toBe(true);
    expect(
      covered.has(
        latLngToCell(CENTER.lat + 0.01, CENTER.lng, RES_DISCOVERY),
      ),
    ).toBe(true);
  });

  it("covers the interior midpoint of a 10 km x ~11 m thin polygon", () => {
    const boundary: BountyBoundaryGeoJson = {
      type: "Polygon",
      coordinates: [
        [
          [0, -0.00005],
          [0.09, -0.00005],
          [0.09, 0.00005],
          [0, 0.00005],
          [0, -0.00005],
        ],
      ],
    };
    const cells = polygonToCoverageCells(boundary, RES_ZONE);
    expect(cells.length).toBeLessThanOrEqual(MAX_BOUNTY_H3_CELLS);

    const covered = new Set(cells);
    expect(covered.has(latLngToCell(0, 0.045, RES_ZONE))).toBe(true);
  });

  it("covers a dense interior grid of a polar sliver with zero misses", () => {
    const boundary: BountyBoundaryGeoJson = {
      type: "Polygon",
      coordinates: [
        [
          [0, 89],
          [0.1, 89],
          [0.1, 89.1],
          [0, 89.1],
          [0, 89],
        ],
      ],
    };
    const cells = polygonToCoverageCells(boundary, RES_ZONE);
    expect(cells.length).toBeLessThanOrEqual(MAX_BOUNTY_H3_CELLS);

    const covered = new Set(cells);
    const misses: [number, number][] = [];
    for (let i = 0; i < 11; i += 1) {
      const lat = 89 + (0.1 * (i + 0.5)) / 11;
      for (let j = 0; j < 11; j += 1) {
        const lng = (0.1 * (j + 0.5)) / 11;
        if (!covered.has(latLngToCell(lat, lng, RES_ZONE))) {
          misses.push([lat, lng]);
        }
      }
    }
    expect(misses).toEqual([]);
  });

  it("throws H3CoverageLimitError when coverage exceeds 500 cells", () => {
    const huge = squareBoundary(0, 0, 0.2);
    expect(() => polygonToCoverageCells(huge)).toThrow(H3CoverageLimitError);
  });

  it("throws on invalid boundary GeoJSON", () => {
    expect(() =>
      polygonToCoverageCells({
        type: "Polygon",
        coordinates: [],
      } as unknown as BountyBoundaryGeoJson),
    ).toThrow();
  });
});

describe("circleToCoverageCells", () => {
  it("selects adaptive resolutions by radius", () => {
    const small = circleToCoverageCells(CENTER.lat, CENTER.lng, 1);
    expect(small.resolution).toBe(RES_ZONE);
    expect(small.cells.length).toBeGreaterThan(0);
    expect(small.cells).toContain(
      latLngToCell(CENTER.lat, CENTER.lng, RES_ZONE),
    );

    const eight = circleToCoverageCells(CENTER.lat, CENTER.lng, 8);
    expect(eight.resolution).toBe(RES_ZONE);
    expect(eight.cells.length).toBeLessThanOrEqual(MAX_BOUNTY_H3_CELLS);

    const medium = circleToCoverageCells(CENTER.lat, CENTER.lng, 10);
    expect(medium.resolution).toBe(RES_DISCOVERY);
    expect(medium.cells.length).toBeLessThanOrEqual(MAX_BOUNTY_H3_CELLS);
    for (const cell of medium.cells) {
      expect(getResolution(cell)).toBe(RES_DISCOVERY);
    }

    const large = circleToCoverageCells(CENTER.lat, CENTER.lng, 40);
    expect(large.resolution).toBe(RES_REGION);
    expect(large.cells.length).toBeLessThanOrEqual(MAX_BOUNTY_H3_CELLS);
    for (const cell of large.cells) {
      expect(getResolution(cell)).toBe(RES_REGION);
    }

    const tooLarge = circleToCoverageCells(CENTER.lat, CENTER.lng, 75.01);
    expect(tooLarge).toEqual({ resolution: null, cells: [] });
  });

  it("steps down resolution when coverage would exceed the cell cap", () => {
    // 25 km initially maps to Res-7, whose expanded coverage exceeds 500.
    const result = circleToCoverageCells(CENTER.lat, CENTER.lng, 25);
    expect(result.resolution).toBe(RES_REGION);
    expect(result.cells.length).toBeGreaterThan(0);
    expect(result.cells.length).toBeLessThanOrEqual(MAX_BOUNTY_H3_CELLS);

    // 75 km at Res-6 still exceeds 500, so it falls back to exact circle.
    expect(circleToCoverageCells(CENTER.lat, CENTER.lng, 75)).toEqual({
      resolution: null,
      cells: [],
    });
  });

  it("covers interior points up to the circle edge in every direction", () => {
    const radiusKm = 5;
    const coverage = circleToCoverageCells(CENTER.lat, CENTER.lng, radiusKm);
    expect(coverage.resolution).toBe(RES_ZONE);
    const covered = new Set(coverage.cells);

    for (let i = 0; i < 16; i += 1) {
      const bearing = (2 * Math.PI * i) / 16;
      for (const distance of [0, radiusKm * 0.5, radiusKm * 0.9, radiusKm * 0.98]) {
        const [lat, lng] = destinationPoint(
          CENTER.lat,
          CENTER.lng,
          distance,
          bearing,
        );
        expect(covered.has(latLngToCell(lat, lng, RES_ZONE))).toBe(true);
      }
    }
  });

  it("rejects invalid radius and coordinates", () => {
    expect(() => circleToCoverageCells(CENTER.lat, CENTER.lng, 0)).toThrow();
    expect(() => circleToCoverageCells(CENTER.lat, CENTER.lng, -1)).toThrow();
    expect(() =>
      circleToCoverageCells(CENTER.lat, CENTER.lng, Number.NaN),
    ).toThrow();
    expect(() => circleToCoverageCells(91, 0, 1)).toThrow();
  });
});

describe("cellsToGeoJsonBoundary & computeGeoJsonBoundsSummary", () => {
  it("round-trips coverage cells into a valid MultiPolygon boundary and bounds", () => {
    const circle = circleToCoverageCells(CENTER.lat, CENTER.lng, 2);
    expect(circle.resolution).toBe(RES_ZONE);
    const boundary = cellsToGeoJsonBoundary(circle.cells);

    expect(boundary.type).toBe("MultiPolygon");
    expect(bountyBoundaryGeoJsonSchema.safeParse(boundary).success).toBe(true);
    expect(
      isPointInGeoJsonBoundary(CENTER.lat, CENTER.lng, boundary),
    ).toBe(true);

    const bounds = computeGeoJsonBoundsSummary(boundary);
    expect(Math.abs(bounds.centerLatitude - CENTER.lat)).toBeLessThan(0.05);
    expect(Math.abs(bounds.centerLongitude - CENTER.lng)).toBeLessThan(0.05);
    expect(bounds.radiusKm).toBeGreaterThan(1);
    expect(bounds.radiusKm).toBeLessThan(5);
  });

  it("clamps radiusKm to at least 0.1", () => {
    const tiny = cellsToGeoJsonBoundary([
      latLngToCell(CENTER.lat, CENTER.lng, RES_ZONE),
    ]);
    const bounds = computeGeoJsonBoundsSummary(tiny);
    expect(bounds.radiusKm).toBeGreaterThanOrEqual(0.1);
  });

  it("validates cells, deduplicates them, and enforces the cell cap", () => {
    const cell = latLngToCell(CENTER.lat, CENTER.lng, RES_ZONE);
    const single = cellsToGeoJsonBoundary([cell]);
    const duplicated = cellsToGeoJsonBoundary([cell, cell]);
    expect(duplicated).toEqual(single);

    expect(() => cellsToGeoJsonBoundary([])).toThrow();
    expect(() => cellsToGeoJsonBoundary(["not-a-cell"])).toThrow();
    expect(() =>
      cellsToGeoJsonBoundary([
        latLngToCell(CENTER.lat, CENTER.lng, RES_DISCOVERY),
      ]),
    ).toThrow();

    const tooMany = gridDisk(cell, 13).slice(0, MAX_BOUNTY_H3_CELLS + 1);
    expect(tooMany.length).toBe(MAX_BOUNTY_H3_CELLS + 1);
    expect(() => cellsToGeoJsonBoundary(tooMany)).toThrow(
      H3CoverageLimitError,
    );
  });
});

describe("getCellDensityPerKm2", () => {
  it("uses per-cell area so equator and high-latitude densities differ", () => {
    const equatorCell = latLngToCell(0, 0, RES_DENSITY);
    const highLatCell = latLngToCell(85, 0, RES_DENSITY);

    const equatorDensity = getCellDensityPerKm2(10, equatorCell);
    const highLatDensity = getCellDensityPerKm2(10, highLatCell);

    expect(equatorDensity).toBeCloseTo(10 / cellArea(equatorCell, "km2"), 10);
    expect(highLatDensity).toBeCloseTo(10 / cellArea(highLatCell, "km2"), 10);
    expect(
      Math.abs(highLatDensity - equatorDensity) / equatorDensity,
    ).toBeGreaterThan(0.1);
    expect(highLatDensity).not.toBe(equatorDensity);
  });

  it("rejects invalid cells", () => {
    expect(() => getCellDensityPerKm2(5, "not-a-cell")).toThrow();
  });
});

describe("bounty territory UI helpers", () => {
  it("sums exact per-cell area for deduplicated valid cells only", () => {
    const cellA = latLngToCell(CENTER.lat, CENTER.lng, RES_ZONE);
    const cellB = gridDisk(cellA, 1).find((cell) => cell !== cellA);
    expect(cellB).toBeDefined();
    if (!cellB) return;

    const expected = cellArea(cellA, "km2") + cellArea(cellB, "km2");
    expect(
      getCellsTotalAreaKm2([cellA, cellB, cellA, "not-a-cell"]),
    ).toBeCloseTo(expected, 10);
    expect(getCellsTotalAreaKm2([])).toBe(0);
  });

  it("returns a Res-8 gridDisk neighborhood around a coordinate", () => {
    const cells = getZoneGridCells(CENTER.lat, CENTER.lng, 2);
    const expected = gridDisk(
      latLngToCell(CENTER.lat, CENTER.lng, RES_ZONE),
      2,
    );
    expect(cells).toEqual(expected);
    expect(cells.every((cell) => getResolution(cell) === RES_ZONE)).toBe(true);

    const centerOnly = getZoneGridCells(CENTER.lat, CENTER.lng);
    expect(centerOnly).toHaveLength(37);
  });

  it("builds selectable Res-8 hex features with [lng, lat] rings and selected flags", () => {
    const cells = getZoneGridCells(CENTER.lat, CENTER.lng, 1);
    const selected = new Set([cells[0]]);
    const collection = cellsToSelectableFeatureCollection(cells, selected);

    expect(collection.type).toBe("FeatureCollection");
    expect(collection.features).toHaveLength(cells.length);
    const first = collection.features.find(
      (feature) => feature.properties.h3Index === cells[0],
    );
    expect(first?.properties.selected).toBe(true);
    expect(first?.geometry.type).toBe("Polygon");
    const ring = first?.geometry.coordinates[0];
    expect(ring?.[0]).toEqual(getCellBoundaryRingGeoJson(cells[0])[0]);
    expect(ring?.[ring.length - 1]).toEqual(ring?.[0]);
    const unselected = collection.features.find(
      (feature) => feature.properties.h3Index === cells[1],
    );
    expect(unselected?.properties.selected).toBe(false);
  });
});
