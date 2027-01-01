import { cellToLatLng, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  bountyBoundaryGeoJsonSchema,
  haversineDistanceKm,
  isPointInGeoJsonBoundary,
  isPointWithinBountyBoundary,
  type BountyBoundaryGeoJson,
} from "@/lib/geo/boundary";
import {
  cellsToGeoJsonBoundary,
  circleToCoverageCells,
  getZoneGridCells,
  polygonToCoverageCells,
} from "@/lib/geo/h3";

const SQUARE: BountyBoundaryGeoJson = {
  type: "Polygon",
  coordinates: [
    [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
      [0, 0],
    ],
  ],
};

const SQUARE_WITH_HOLE: BountyBoundaryGeoJson = {
  type: "Polygon",
  coordinates: [
    [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
      [0, 0],
    ],
    [
      [1, 1],
      [1, 3],
      [3, 3],
      [3, 1],
      [1, 1],
    ],
  ],
};

const MULTI_POLYGON: BountyBoundaryGeoJson = {
  type: "MultiPolygon",
  coordinates: [
    [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
        [0, 0],
      ],
    ],
    [
      [
        [5, 5],
        [6, 5],
        [6, 6],
        [5, 6],
        [5, 5],
      ],
    ],
  ],
};

describe("bountyBoundaryGeoJsonSchema", () => {
  it("accepts valid Polygon and MultiPolygon boundaries", () => {
    expect(bountyBoundaryGeoJsonSchema.safeParse(SQUARE).success).toBe(true);
    expect(
      bountyBoundaryGeoJsonSchema.safeParse(SQUARE_WITH_HOLE).success,
    ).toBe(true);
    expect(bountyBoundaryGeoJsonSchema.safeParse(MULTI_POLYGON).success).toBe(
      true,
    );
  });

  it("rejects out-of-range, non-finite, and malformed coordinates", () => {
    const badLng = {
      type: "Polygon",
      coordinates: [
        [
          [181, 0],
          [182, 0],
          [182, 1],
          [181, 0],
        ],
      ],
    };
    const badLat = {
      type: "Polygon",
      coordinates: [
        [
          [0, -91],
          [1, -91],
          [1, -90],
          [0, -91],
        ],
      ],
    };
    const nonFinite = {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [Number.NaN, 0],
          [1, 1],
          [0, 0],
        ],
      ],
    };
    const infinity = {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [Number.POSITIVE_INFINITY, 0],
          [1, 1],
          [0, 0],
        ],
      ],
    };

    for (const candidate of [badLng, badLat, nonFinite, infinity]) {
      expect(bountyBoundaryGeoJsonSchema.safeParse(candidate).success).toBe(
        false,
      );
    }
  });

  it("rejects unclosed rings, too-short rings, and degenerate zero-area rings", () => {
    const unclosed = {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      ],
    };
    const tooShort = {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [0, 0],
        ],
      ],
    };
    const collinear = {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [2, 0],
          [0, 0],
        ],
      ],
    };
    const duplicatePoints = {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [0, 0],
          [0, 0],
          [0, 0],
        ],
      ],
    };
    const degenerateHole = {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
          [0, 0],
        ],
        [
          [1, 1],
          [2, 1],
          [3, 1],
          [1, 1],
        ],
      ],
    };

    for (const candidate of [
      unclosed,
      tooShort,
      collinear,
      duplicatePoints,
      degenerateHole,
    ]) {
      expect(bountyBoundaryGeoJsonSchema.safeParse(candidate).success).toBe(
        false,
      );
    }
  });

  it("bounds total vertices to 5000", () => {
    const buildRing = (unique: number) => {
      const ring: [number, number][] = [];
      for (let i = 0; i < unique; i += 1) {
        const angle = (2 * Math.PI * i) / unique;
        ring.push([
          Math.cos(angle) * 10,
          Math.sin(angle) * 10,
        ]);
      }
      ring.push([ring[0][0], ring[0][1]]);
      return ring;
    };

    const atLimit = {
      type: "Polygon" as const,
      coordinates: [buildRing(4999)],
    };
    const overLimit = {
      type: "Polygon" as const,
      coordinates: [buildRing(5000)],
    };

    expect(bountyBoundaryGeoJsonSchema.safeParse(atLimit).success).toBe(true);
    expect(bountyBoundaryGeoJsonSchema.safeParse(overLimit).success).toBe(
      false,
    );
  });
});

describe("isPointInGeoJsonBoundary", () => {
  it("detects points inside, outside, and on the polygon edge", () => {
    expect(isPointInGeoJsonBoundary(1, 1, SQUARE)).toBe(true);
    expect(isPointInGeoJsonBoundary(3, 3, SQUARE)).toBe(false);
    expect(isPointInGeoJsonBoundary(0, 1, SQUARE)).toBe(true);
    expect(isPointInGeoJsonBoundary(2, 1, SQUARE)).toBe(true);
    expect(isPointInGeoJsonBoundary(1, 0, SQUARE)).toBe(true);
    expect(isPointInGeoJsonBoundary(1, 2, SQUARE)).toBe(true);
    // Within the 1e-9 on-edge tolerance.
    expect(isPointInGeoJsonBoundary(0 + 5e-10, 1, SQUARE)).toBe(true);
    expect(isPointInGeoJsonBoundary(0 - 1e-6, 1, SQUARE)).toBe(false);
    // Outside, but on the same horizontal ray as an edge.
    expect(isPointInGeoJsonBoundary(5, 1, SQUARE)).toBe(false);
  });

  it("rejects points inside an interior hole", () => {
    expect(isPointInGeoJsonBoundary(0.5, 0.5, SQUARE_WITH_HOLE)).toBe(true);
    expect(isPointInGeoJsonBoundary(2, 2, SQUARE_WITH_HOLE)).toBe(false);
    expect(isPointInGeoJsonBoundary(1.5, 1.5, SQUARE_WITH_HOLE)).toBe(false);
    expect(isPointInGeoJsonBoundary(0, 2, SQUARE_WITH_HOLE)).toBe(true);
  });

  it("treats MultiPolygon coordinates as the union of all polygons", () => {
    expect(isPointInGeoJsonBoundary(0.5, 0.5, MULTI_POLYGON)).toBe(true);
    expect(isPointInGeoJsonBoundary(5.5, 5.5, MULTI_POLYGON)).toBe(true);
    expect(isPointInGeoJsonBoundary(3, 3, MULTI_POLYGON)).toBe(false);
  });
});

describe("isPointWithinBountyBoundary", () => {
  it("uses exact circle distance when no boundaryGeoJson is supplied", () => {
    const inside = isPointWithinBountyBoundary({
      lat: 0,
      lng: 0.005,
      centerLatitude: 0,
      centerLongitude: 0,
      radius: 1,
    });
    expect(inside.withinBoundary).toBe(true);
    expect(inside.distanceOutsideKm).toBe(0);
    expect(inside.distanceFromCenterKm).toBeGreaterThan(0.5);
    expect(inside.distanceFromCenterKm).toBeLessThan(0.6);

    const outside = isPointWithinBountyBoundary({
      lat: 0,
      lng: 0.02,
      centerLatitude: 0,
      centerLongitude: 0,
      radius: 1,
    });
    expect(outside.withinBoundary).toBe(false);
    expect(outside.distanceOutsideKm).toBeGreaterThan(1);
    expect(outside.distanceOutsideKm).toBeCloseTo(
      outside.distanceFromCenterKm - 1,
      6,
    );
  });

  it("treats a valid polygon boundary as authoritative over the circle", () => {
    const boundary: BountyBoundaryGeoJson = {
      type: "Polygon",
      coordinates: [
        [
          [0.005, 0],
          [0.02, 0],
          [0.02, 0.02],
          [0.005, 0.02],
          [0.005, 0],
        ],
      ],
    };

    // Inside polygon but outside the 0.5 km circle.
    const insidePolygonOutsideCircle = isPointWithinBountyBoundary({
      lat: 0.01,
      lng: 0.015,
      centerLatitude: 0,
      centerLongitude: 0,
      radius: 0.5,
      boundaryGeoJson: boundary,
    });
    expect(insidePolygonOutsideCircle.withinBoundary).toBe(true);
    expect(insidePolygonOutsideCircle.distanceFromCenterKm).toBeGreaterThan(
      0.5,
    );
    expect(insidePolygonOutsideCircle.distanceOutsideKm).toBe(0);

    // Inside circle but outside polygon.
    const insideCircleOutsidePolygon = isPointWithinBountyBoundary({
      lat: 0,
      lng: 0,
      centerLatitude: 0,
      centerLongitude: 0,
      radius: 100,
      boundaryGeoJson: boundary,
    });
    expect(insideCircleOutsidePolygon.withinBoundary).toBe(false);
  });

  it("computes a positive distance to the nearest polygon edge when inside the circle but outside the polygon", () => {
    const boundary: BountyBoundaryGeoJson = {
      type: "Polygon",
      coordinates: [
        [
          [0.005, 0],
          [0.02, 0],
          [0.02, 0.02],
          [0.005, 0.02],
          [0.005, 0],
        ],
      ],
    };
    const result = isPointWithinBountyBoundary({
      lat: 0,
      lng: 0,
      centerLatitude: 0,
      centerLongitude: 0,
      radius: 100,
      boundaryGeoJson: boundary,
    });
    expect(result.withinBoundary).toBe(false);
    expect(result.distanceOutsideKm).toBeGreaterThan(0);
    expect(result.distanceOutsideKm).toBeCloseTo(
      haversineDistanceKm(0, 0, 0, 0.005),
      3,
    );
  });

  it("fails closed when boundaryGeoJson is malformed", () => {
    const malformed = {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
      ],
    };
    const result = isPointWithinBountyBoundary({
      lat: 0.5,
      lng: 0.5,
      centerLatitude: 0.5,
      centerLongitude: 0.5,
      radius: 10,
      boundaryGeoJson: malformed,
    });
    expect(result.withinBoundary).toBe(false);
    expect(Number.isFinite(result.distanceFromCenterKm)).toBe(true);
    expect(Number.isFinite(result.distanceOutsideKm)).toBe(true);
  });

  it("rejects an edge-hex point outside the authoritative circle (Review Focus #4)", () => {
    const centerLat = 6.5244;
    const centerLng = 3.3792;
    const radiusKm = 1;
    const coverage = circleToCoverageCells(centerLat, centerLng, radiusKm);
    expect(coverage.resolution).toBe(8);
    expect(coverage.cells.length).toBeGreaterThan(0);

    // ~1.1 km due north: inside the expanded H3 coverage ring, outside circle.
    const pointLat = centerLat + 1.1 / 111.32;
    const pointLng = centerLng;
    const pointCell = latLngToCell(pointLat, pointLng, 8);
    expect(coverage.cells).toContain(pointCell);

    const result = isPointWithinBountyBoundary({
      lat: pointLat,
      lng: pointLng,
      centerLatitude: centerLat,
      centerLongitude: centerLng,
      radius: radiusKm,
      boundaryGeoJson: null,
    });
    expect(result.withinBoundary).toBe(false);
    expect(result.distanceOutsideKm).toBeGreaterThan(0);
  });

  it("rejects an edge-hex point outside an authoritative polygon but accepts a corner point inside it (Review Focus #4)", () => {
    const centerLat = 6.5244;
    const centerLng = 3.3792;
    const delta = 0.005;
    const boundary: BountyBoundaryGeoJson = {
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
    const coverage = polygonToCoverageCells(boundary);
    expect(coverage.length).toBeGreaterThan(0);
    const coverageSet = new Set(coverage);

    // Point just outside the east edge, inside a covered edge hex, but far
    // inside a generous circle: polygon authority must reject it.
    const outsideLat = centerLat;
    const outsideLng = centerLng + delta + 0.001;
    const outsideCell = latLngToCell(outsideLat, outsideLng, 8);
    expect(coverageSet.has(outsideCell)).toBe(true);

    const rejected = isPointWithinBountyBoundary({
      lat: outsideLat,
      lng: outsideLng,
      centerLatitude: centerLat,
      centerLongitude: centerLng,
      radius: 50,
      boundaryGeoJson: boundary,
    });
    expect(rejected.withinBoundary).toBe(false);

    // Point inside the polygon near a corner: covered by H3 and accepted.
    const cornerLat = centerLat - delta + 1e-4;
    const cornerLng = centerLng - delta + 1e-4;
    const cornerCell = latLngToCell(cornerLat, cornerLng, 8);
    expect(coverageSet.has(cornerCell)).toBe(true);

    const accepted = isPointWithinBountyBoundary({
      lat: cornerLat,
      lng: cornerLng,
      centerLatitude: centerLat,
      centerLongitude: centerLng,
      radius: 0.1,
      boundaryGeoJson: boundary,
    });
    expect(accepted.withinBoundary).toBe(true);
    expect(accepted.distanceOutsideKm).toBe(0);
  });
});

describe("antimeridian and polar-safe point-in-polygon", () => {
  it("contains every selected Res-8 cell centroid across the antimeridian but not the prime meridian", () => {
    for (const originLng of [-179.999, 179.999]) {
      const cells = getZoneGridCells(6.5, originLng, 1);
      expect(cells).toHaveLength(7);
      const boundary = cellsToGeoJsonBoundary(cells);
      for (const cell of cells) {
        const [lat, lng] = cellToLatLng(cell);
        expect(
          isPointInGeoJsonBoundary(lat, lng, boundary),
          `${cell} (${lat}, ${lng})`,
        ).toBe(true);
      }
    }

    const cells = getZoneGridCells(6.5, 179.999, 1);
    const boundary = cellsToGeoJsonBoundary(cells);
    expect(isPointInGeoJsonBoundary(6.5, 0, boundary)).toBe(false);
  });

  it("unwraps a polygon ring crossing the antimeridian", () => {
    const antimeridianSquare: BountyBoundaryGeoJson = {
      type: "Polygon",
      coordinates: [
        [
          [179.99, 6.5],
          [-179.99, 6.5],
          [-179.99, 6.52],
          [179.99, 6.52],
          [179.99, 6.5],
        ],
      ],
    };

    expect(isPointInGeoJsonBoundary(6.51, 179.995, antimeridianSquare)).toBe(
      true,
    );
    expect(isPointInGeoJsonBoundary(6.51, -179.995, antimeridianSquare)).toBe(
      true,
    );
    expect(isPointInGeoJsonBoundary(6.51, 0, antimeridianSquare)).toBe(false);
  });

  it("handles a polar-cap ring encircling the north pole", () => {
    const ring: [number, number][] = [];
    for (let lng = 0; lng < 360; lng += 45) {
      ring.push([lng, 89.5]);
    }
    ring.push([0, 89.5]);
    const northPoleCap: BountyBoundaryGeoJson = {
      type: "Polygon",
      coordinates: [ring],
    };

    expect(isPointInGeoJsonBoundary(89.9, 0, northPoleCap)).toBe(true);
    expect(isPointInGeoJsonBoundary(80, 0, northPoleCap)).toBe(false);
  });
});
