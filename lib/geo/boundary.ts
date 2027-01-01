import { z } from "zod";

export type BountyBoundaryGeoJson =
  | { type: "Polygon"; coordinates: [number, number][][] }
  | { type: "MultiPolygon"; coordinates: [number, number][][][] };

const MAX_BOUNDARY_RINGS = 500;
const MAX_BOUNDARY_VERTICES = 5000;
const MIN_RING_AREA = 1e-15;
const EDGE_TOLERANCE = 1e-9;
const EARTH_RADIUS_KM = 6371.007180918475;

const longitudeSchema = z
  .number()
  .refine(Number.isFinite, "Longitude must be finite")
  .min(-180)
  .max(180);
const latitudeSchema = z
  .number()
  .refine(Number.isFinite, "Latitude must be finite")
  .min(-90)
  .max(90);
const positionSchema = z.tuple([longitudeSchema, latitudeSchema]);

function ringSignedArea(ring: readonly [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

const linearRingSchema = z
  .array(positionSchema)
  .min(4)
  .superRefine((ring, ctx) => {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (!first || !last) return;
    if (first[0] !== last[0] || first[1] !== last[1]) {
      ctx.addIssue({
        code: "custom",
        message: "Linear ring must be closed (first position equals last)",
      });
      return;
    }
    if (Math.abs(ringSignedArea(ring)) <= MIN_RING_AREA) {
      ctx.addIssue({
        code: "custom",
        message: "Linear ring must enclose a non-zero area",
      });
    }
  });

const polygonCoordinatesSchema = z
  .array(linearRingSchema)
  .min(1)
  .max(MAX_BOUNDARY_RINGS);

const multiPolygonCoordinatesSchema = z
  .array(polygonCoordinatesSchema)
  .min(1)
  .max(MAX_BOUNDARY_RINGS);

const rawBoundarySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("Polygon"),
    coordinates: polygonCoordinatesSchema,
  }),
  z.object({
    type: z.literal("MultiPolygon"),
    coordinates: multiPolygonCoordinatesSchema,
  }),
]);

export const bountyBoundaryGeoJsonSchema: z.ZodType<BountyBoundaryGeoJson> =
  rawBoundarySchema.superRefine((value, ctx) => {
    const polygons =
      value.type === "Polygon" ? [value.coordinates] : value.coordinates;
    let totalRings = 0;
    let totalVertices = 0;
    for (const polygon of polygons) {
      totalRings += polygon.length;
      for (const ring of polygon) {
        totalVertices += ring.length;
      }
    }
    if (totalRings > MAX_BOUNDARY_RINGS) {
      ctx.addIssue({
        code: "custom",
        message: `Boundary exceeds ${MAX_BOUNDARY_RINGS} rings`,
      });
    }
    if (totalVertices > MAX_BOUNDARY_VERTICES) {
      ctx.addIssue({
        code: "custom",
        message: `Boundary exceeds ${MAX_BOUNDARY_VERTICES} vertices`,
      });
    }
  }) as unknown as z.ZodType<BountyBoundaryGeoJson>;

export function haversineDistanceKm(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function pointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  let t = 0;
  if (lengthSq > 0) {
    t = ((px - ax) * dx + (py - ay) * dy) / lengthSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const closestX = ax + t * dx;
  const closestY = ay + t * dy;
  const distSq = (px - closestX) ** 2 + (py - closestY) ** 2;
  return distSq <= EDGE_TOLERANCE * EDGE_TOLERANCE;
}

function pointInRing(
  lat: number,
  lng: number,
  ring: readonly [number, number][],
): { inside: boolean; onEdge: boolean } {
  const vertexCount = ring.length - 1;
  if (vertexCount < 3) return { inside: false, onEdge: false };

  let inside = false;
  for (let i = 0, j = vertexCount - 1; i < vertexCount; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (pointOnSegment(lng, lat, xj, yj, xi, yi)) {
      return { inside: true, onEdge: true };
    }
    if (yi > lat !== yj > lat) {
      const xIntersection = ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      if (lng < xIntersection) {
        inside = !inside;
      }
    }
  }
  return { inside, onEdge: false };
}

function pointInPolygon(
  lat: number,
  lng: number,
  rings: readonly (readonly [number, number][])[],
): boolean {
  const outer = rings[0];
  if (!outer) return false;
  const outerResult = pointInRing(lat, lng, outer);
  if (!outerResult.inside && !outerResult.onEdge) return false;
  if (outerResult.onEdge) return true;

  for (let i = 1; i < rings.length; i += 1) {
    const holeResult = pointInRing(lat, lng, rings[i]);
    if (holeResult.onEdge) return true;
    if (holeResult.inside) return false;
  }
  return true;
}

export function isPointInGeoJsonBoundary(
  lat: number,
  lng: number,
  boundary: BountyBoundaryGeoJson,
): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (boundary.type === "Polygon") {
    return pointInPolygon(lat, lng, boundary.coordinates);
  }
  if (boundary.type === "MultiPolygon") {
    return boundary.coordinates.some((polygon) =>
      pointInPolygon(lat, lng, polygon),
    );
  }
  return false;
}

export type BountyBoundaryCheckParams = {
  lat: number;
  lng: number;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  boundaryGeoJson?: unknown | null;
};

export type BountyBoundaryCheckResult = {
  withinBoundary: boolean;
  distanceFromCenterKm: number;
  distanceOutsideKm: number;
};

export function isPointWithinBountyBoundary(
  params: BountyBoundaryCheckParams,
): BountyBoundaryCheckResult {
  const {
    lat,
    lng,
    centerLatitude,
    centerLongitude,
    radius,
    boundaryGeoJson,
  } = params;
  const distanceFromCenterKm = haversineDistanceKm(
    centerLatitude,
    centerLongitude,
    lat,
    lng,
  );
  const circleOutsideKm = Math.max(0, distanceFromCenterKm - radius);

  if (boundaryGeoJson !== undefined && boundaryGeoJson !== null) {
    const parsed = bountyBoundaryGeoJsonSchema.safeParse(boundaryGeoJson);
    if (!parsed.success) {
      return {
        withinBoundary: false,
        distanceFromCenterKm,
        distanceOutsideKm: circleOutsideKm,
      };
    }
    const withinBoundary = isPointInGeoJsonBoundary(lat, lng, parsed.data);
    return {
      withinBoundary,
      distanceFromCenterKm,
      distanceOutsideKm: withinBoundary ? 0 : circleOutsideKm,
    };
  }

  return {
    withinBoundary: distanceFromCenterKm <= radius,
    distanceFromCenterKm,
    distanceOutsideKm: circleOutsideKm,
  };
}
