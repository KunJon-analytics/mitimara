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

function wrapLongitudeDelta(delta: number): number {
  return ((((delta + 540) % 360) + 360) % 360) - 180;
}

function unwrapRingLongitudes(
  ring: readonly [number, number][],
): { xs: number[]; ys: number[]; referenceLongitude: number; cumulativeDelta: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const [rawX, y] = ring[i];
    if (i === 0) {
      xs.push(rawX);
    } else {
      const previous = xs[i - 1];
      xs.push(previous + wrapLongitudeDelta(rawX - previous));
    }
    ys.push(y);
  }
  const uniqueCount = Math.max(1, ring.length - 1);
  let sumX = 0;
  for (let i = 0; i < uniqueCount; i += 1) {
    sumX += xs[i];
  }
  const referenceLongitude = sumX / uniqueCount;
  const cumulativeDelta = xs[xs.length - 1] - xs[0];
  return { xs, ys, referenceLongitude, cumulativeDelta };
}

function pointInPolarRing(
  lat: number,
  lng: number,
  xs: readonly number[],
  ys: readonly number[],
  cumulativeDelta: number,
): { inside: boolean; onEdge: boolean } {
  const vertexCount = xs.length - 1;
  if (vertexCount < 3) return { inside: false, onEdge: false };

  const isNorthPole = ys.slice(0, vertexCount).reduce((a, b) => a + b, 0) >= 0;
  const lower = Math.min(xs[0], xs[xs.length - 1]);
  const upper = Math.max(xs[0], xs[xs.length - 1]);
  let queryX = xs[0] + wrapLongitudeDelta(lng - xs[0]);
  while (queryX < lower) queryX += 360;
  while (queryX >= upper && cumulativeDelta !== 0) queryX -= 360;
  if (queryX < lower) queryX = lower;
  if (queryX >= upper) queryX = upper - 1e-9;

  let boundaryLatitude: number | null = null;
  for (let i = 0; i < vertexCount; i += 1) {
    const x1 = xs[i];
    const x2 = xs[i + 1];
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    if (queryX < minX - EDGE_TOLERANCE || queryX > maxX + EDGE_TOLERANCE) {
      continue;
    }
    const dx = x2 - x1;
    if (Math.abs(dx) <= Number.EPSILON) {
      boundaryLatitude = ys[i];
    } else {
      const t = Math.max(0, Math.min(1, (queryX - x1) / dx));
      boundaryLatitude = ys[i] + t * (ys[i + 1] - ys[i]);
    }
    break;
  }
  if (boundaryLatitude === null) {
    return { inside: false, onEdge: false };
  }

  const onEdge = Math.abs(lat - boundaryLatitude) <= EDGE_TOLERANCE;
  const inside = isNorthPole
    ? lat >= boundaryLatitude - EDGE_TOLERANCE
    : lat <= boundaryLatitude + EDGE_TOLERANCE;
  return { inside, onEdge };
}

function pointInRing(
  lat: number,
  lng: number,
  ring: readonly [number, number][],
): { inside: boolean; onEdge: boolean } {
  const vertexCount = ring.length - 1;
  if (vertexCount < 3) return { inside: false, onEdge: false };

  const { xs, ys, referenceLongitude, cumulativeDelta } =
    unwrapRingLongitudes(ring);

  if (Math.abs(cumulativeDelta) >= 180) {
    return pointInPolarRing(lat, lng, xs, ys, cumulativeDelta);
  }

  const queryX = referenceLongitude + wrapLongitudeDelta(lng - referenceLongitude);

  let inside = false;
  for (let i = 0, j = vertexCount - 1; i < vertexCount; j = i++) {
    const xi = xs[i];
    const yi = ys[i];
    const xj = xs[j];
    const yj = ys[j];
    if (pointOnSegment(queryX, lat, xj, yj, xi, yi)) {
      return { inside: true, onEdge: true };
    }
    if (yi > lat !== yj > lat) {
      const xIntersection = ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      if (queryX < xIntersection) {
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

type Vec3 = [number, number, number];

function latLngToUnitVector(lat: number, lng: number): Vec3 {
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const cosLat = Math.cos(latRad);
  return [
    cosLat * Math.cos(lngRad),
    cosLat * Math.sin(lngRad),
    Math.sin(latRad),
  ];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function length3(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function scale3(a: Vec3, factor: number): Vec3 {
  return [a[0] * factor, a[1] * factor, a[2] * factor];
}

function angularDistanceKm(a: Vec3, b: Vec3): number {
  return Math.acos(Math.max(-1, Math.min(1, dot3(a, b)))) * EARTH_RADIUS_KM;
}

function distancePointToArcKm(p: Vec3, a: Vec3, b: Vec3): number {
  const normal = cross3(a, b);
  const normalLength = length3(normal);
  if (normalLength < 1e-15) {
    return Math.min(angularDistanceKm(p, a), angularDistanceKm(p, b));
  }
  const unitNormal = scale3(normal, 1 / normalLength);
  const pDotNormal = dot3(p, unitNormal);
  const projected = scale3(unitNormal, -pDotNormal);
  const projectedPoint: Vec3 = [
    p[0] + projected[0],
    p[1] + projected[1],
    p[2] + projected[2],
  ];
  const projectedLength = length3(projectedPoint);
  if (projectedLength > 1e-12) {
    const q = scale3(projectedPoint, 1 / projectedLength);
    const arcAngle = Math.acos(Math.max(-1, Math.min(1, dot3(a, b))));
    const qaAngle = Math.acos(Math.max(-1, Math.min(1, dot3(a, q))));
    const qbAngle = Math.acos(Math.max(-1, Math.min(1, dot3(b, q))));
    if (qaAngle <= arcAngle + 1e-9 && qbAngle <= arcAngle + 1e-9) {
      return angularDistanceKm(p, q);
    }
  }
  return Math.min(angularDistanceKm(p, a), angularDistanceKm(p, b));
}

function distanceToBoundaryKm(
  lat: number,
  lng: number,
  boundary: BountyBoundaryGeoJson,
): number {
  const point = latLngToUnitVector(lat, lng);
  const polygons =
    boundary.type === "Polygon" ? [boundary.coordinates] : boundary.coordinates;
  let minDistance = Number.POSITIVE_INFINITY;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (let i = 0; i < ring.length - 1; i += 1) {
        const [lngA, latA] = ring[i];
        const [lngB, latB] = ring[i + 1];
        const distance = distancePointToArcKm(
          point,
          latLngToUnitVector(latA, lngA),
          latLngToUnitVector(latB, lngB),
        );
        if (distance < minDistance) {
          minDistance = distance;
        }
      }
    }
  }
  return minDistance;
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
    if (withinBoundary) {
      return {
        withinBoundary,
        distanceFromCenterKm,
        distanceOutsideKm: 0,
      };
    }
    const boundaryDistanceKm = distanceToBoundaryKm(lat, lng, parsed.data);
    return {
      withinBoundary,
      distanceFromCenterKm,
      distanceOutsideKm: Number.isFinite(boundaryDistanceKm)
        ? Math.max(0, boundaryDistanceKm)
        : circleOutsideKm,
    };
  }

  return {
    withinBoundary: distanceFromCenterKm <= radius,
    distanceFromCenterKm,
    distanceOutsideKm: circleOutsideKm,
  };
}
