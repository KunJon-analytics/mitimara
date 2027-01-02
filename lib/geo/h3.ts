import {
  cellArea,
  cellToBoundary,
  cellToLatLng,
  cellToParent,
  cellsToMultiPolygon,
  getHexagonAreaAvg,
  getHexagonEdgeLengthAvg,
  getResolution,
  greatCircleDistance,
  gridDisk,
  isValidCell,
  latLngToCell,
  polygonToCells,
} from "h3-js";

import {
  bountyBoundaryGeoJsonSchema,
  type BountyBoundaryGeoJson,
} from "./boundary";

export const RES_REGION = 6;
export const RES_DISCOVERY = 7;
export const RES_ZONE = 8;
export const RES_PRIVACY = 9;
export const RES_DENSITY = 10;
export const H3_STATS_RESOLUTIONS = [6, 7, 8, 9] as const;
export const MAX_BOUNTY_H3_CELLS = 500;
export const DISCOVERY_RADIUS_2KM_RING_K = 2;

const CIRCLE_VERTEX_COUNT = 64;
const CIRCLE_BUFFER_FACTOR = 1.02;
const EARTH_RADIUS_KM = 6371.007180918475;
const MAX_INITIAL_CELL_ESTIMATE = MAX_BOUNTY_H3_CELLS * 50;
const MAX_EDGE_SAMPLE_STEPS = 2000;

export type { BountyBoundaryGeoJson } from "./boundary";

export class H3CoverageLimitError extends Error {
  readonly limit: number;

  constructor(
    message = `H3 coverage exceeds the ${MAX_BOUNTY_H3_CELLS}-cell limit`,
    limit = MAX_BOUNTY_H3_CELLS,
  ) {
    super(message);
    this.name = "H3CoverageLimitError";
    this.limit = limit;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export type TreeH3Indexes = {
  h3Res6: string;
  h3Res7: string;
  h3Res8: string;
  h3Res9: string;
  h3Res10: string;
};

export type PublicTreeLocationInput = {
  latitude: number;
  longitude: number;
  h3Res9?: string | null;
  isPublicExactPin?: boolean | null;
};

export type PublicTreeLocation = {
  latitude: number;
  longitude: number;
  h3Res9: string;
  isPublicExactPin: boolean;
  zoneCode: string;
  hexBoundary: [number, number][];
};

export type GroveCenterPrecision =
  | "exact_public_pin"
  | "h3_res8_approximate";

export type PublicGroveCenter = {
  latitude: number;
  longitude: number;
  precision: GroveCenterPrecision;
  h3Res8: string | null;
};

export type PublicGroveCenterInput = {
  centerLatitude?: number | null;
  centerLongitude?: number | null;
  h3Coverage?: readonly string[] | null;
  isPublicExactPin?: boolean | null;
};

export function resolvePublicGroveCenter(
  input: PublicGroveCenterInput,
): PublicGroveCenter | null {
  if (input.isPublicExactPin === true) {
    const latitude = input.centerLatitude;
    const longitude = input.centerLongitude;
    if (
      typeof latitude === "number" &&
      typeof longitude === "number" &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180
    ) {
      return {
        latitude,
        longitude,
        precision: "exact_public_pin",
        h3Res8: null,
      };
    }
  }

  for (const cell of input.h3Coverage ?? []) {
    if (
      typeof cell === "string" &&
      isValidCell(cell) &&
      getResolution(cell) === RES_ZONE
    ) {
      const [latitude, longitude] = cellToLatLng(cell);
      return {
        latitude,
        longitude,
        precision: "h3_res8_approximate",
        h3Res8: cell,
      };
    }
  }

  return null;
}

export type CircleCoverageResult = {
  resolution: number | null;
  cells: string[];
};

export type GeoJsonBoundsSummary = {
  centerLatitude: number;
  centerLongitude: number;
  radiusKm: number;
};

export type SelectableHexFeature = {
  type: "Feature";
  properties: {
    h3Index: string;
    selected: boolean;
  };
  geometry: {
    type: "Polygon";
    coordinates: [number, number][][];
  };
};

export type SelectableHexFeatureCollection = {
  type: "FeatureCollection";
  features: SelectableHexFeature[];
};

function assertValidCoordinates(lat: number, lng: number): void {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new RangeError(`Invalid latitude: ${lat}`);
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new RangeError(`Invalid longitude: ${lng}`);
  }
}

function assertValidResolution(resolution: number): void {
  if (
    !Number.isInteger(resolution) ||
    resolution < 0 ||
    resolution > 15
  ) {
    throw new RangeError(`Invalid H3 resolution: ${resolution}`);
  }
}

export function indexTreeLocation(lat: number, lng: number): TreeH3Indexes {
  assertValidCoordinates(lat, lng);
  const h3Res10 = latLngToCell(lat, lng, RES_DENSITY);
  return {
    h3Res6: cellToParent(h3Res10, RES_REGION),
    h3Res7: cellToParent(h3Res10, RES_DISCOVERY),
    h3Res8: cellToParent(h3Res10, RES_ZONE),
    h3Res9: cellToParent(h3Res10, RES_PRIVACY),
    h3Res10,
  };
}

export function getDiscoveryCells(
  lat: number,
  lng: number,
  k = 1,
): string[] {
  assertValidCoordinates(lat, lng);
  if (!Number.isInteger(k) || k < 0) {
    throw new RangeError(`Invalid gridDisk ring k: ${k}`);
  }
  const cell = latLngToCell(lat, lng, RES_DISCOVERY);
  return gridDisk(cell, k);
}

export function getZoneGridCells(
  lat: number,
  lng: number,
  k = 3,
): string[] {
  assertValidCoordinates(lat, lng);
  if (!Number.isInteger(k) || k < 0) {
    throw new RangeError(`Invalid gridDisk ring k: ${k}`);
  }
  const cell = latLngToCell(lat, lng, RES_ZONE);
  return gridDisk(cell, k);
}

export function getCellsTotalAreaKm2(cells: readonly string[]): number {
  if (!Array.isArray(cells) || cells.length === 0) {
    return 0;
  }
  const unique = new Set<string>();
  for (const cell of cells) {
    if (typeof cell === "string" && isValidCell(cell)) {
      unique.add(cell);
    }
  }
  let total = 0;
  for (const cell of unique) {
    total += cellArea(cell, "km2");
  }
  return total;
}

export function cellsToSelectableFeatureCollection(
  cells: readonly string[],
  selectedSet: ReadonlySet<string>,
): SelectableHexFeatureCollection {
  const features: SelectableHexFeature[] = [];
  const seen = new Set<string>();
  for (const cell of cells) {
    if (
      typeof cell !== "string" ||
      !isValidCell(cell) ||
      getResolution(cell) !== RES_ZONE
    ) {
      throw new RangeError(`Invalid resolution-${RES_ZONE} H3 cell: ${String(cell)}`);
    }
    if (seen.has(cell)) continue;
    seen.add(cell);
    features.push({
      type: "Feature",
      properties: {
        h3Index: cell,
        selected: selectedSet.has(cell),
      },
      geometry: {
        type: "Polygon",
        coordinates: [getCellBoundaryRingGeoJson(cell)],
      },
    });
  }
  return { type: "FeatureCollection", features };
}

export function getDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  return greatCircleDistance([a.lat, a.lng], [b.lat, b.lng], "m");
}

export function formatH3ZoneCode(h3Res9: string): string {
  return `H3-${h3Res9.slice(0, 9).toUpperCase()}`;
}

export function getCellBoundaryRingGeoJson(
  h3Index: string,
): [number, number][] {
  const ring = cellToBoundary(h3Index, true).map(
    ([lng, lat]) => [lng, lat] as [number, number],
  );
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    ring.push([first[0], first[1]]);
  }
  return ring;
}

function wrapLongitudeDelta(delta: number): number {
  return ((((delta + 540) % 360) + 360) % 360) - 180;
}

export function unwrapRingLongitudes(
  ring: readonly [number, number][],
): [number, number][] {
  if (ring.length === 0) return [];
  const unwrapped: [number, number][] = [
    [ring[0][0], ring[0][1]],
  ];
  for (let index = 1; index < ring.length; index += 1) {
    const [rawLng, lat] = ring[index];
    const previousLng = unwrapped[index - 1][0];
    const rawDelta = rawLng - previousLng;
    unwrapped.push([
      Math.abs(rawDelta) <= 180
        ? rawLng
        : previousLng + wrapLongitudeDelta(rawDelta),
      lat,
    ]);
  }
  const first = unwrapped[0];
  const last = unwrapped[unwrapped.length - 1];
  const rawFirst = ring[0];
  const rawLast = ring[ring.length - 1];
  if (
    ring.length > 1 &&
    rawFirst[0] === rawLast[0] &&
    rawFirst[1] === rawLast[1]
  ) {
    unwrapped[unwrapped.length - 1] = [first[0], first[1]];
  } else if (last[0] !== first[0] || last[1] !== first[1]) {
    unwrapped.push([first[0], first[1]]);
  }
  return unwrapped;
}

export function tryGetPublicLocation(
  tree: PublicTreeLocationInput,
): PublicTreeLocation | null {
  const { latitude, longitude } = tree;
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  try {
    return getPublicLocation(tree);
  } catch {
    return null;
  }
}

export function getPublicLocation(
  tree: PublicTreeLocationInput,
): PublicTreeLocation {
  assertValidCoordinates(tree.latitude, tree.longitude);
  const computedRes9 = latLngToCell(
    tree.latitude,
    tree.longitude,
    RES_PRIVACY,
  );
  const existingRes9 =
    typeof tree.h3Res9 === "string" &&
    isValidCell(tree.h3Res9) &&
    getResolution(tree.h3Res9) === RES_PRIVACY &&
    tree.h3Res9 === computedRes9
      ? tree.h3Res9
      : null;
  const h3Res9 = existingRes9 ?? computedRes9;
  const isPublicExactPin = tree.isPublicExactPin === true;

  let latitude = tree.latitude;
  let longitude = tree.longitude;
  if (!isPublicExactPin) {
    const [centerLat, centerLng] = cellToLatLng(h3Res9);
    latitude = centerLat;
    longitude = centerLng;
  }

  return {
    latitude,
    longitude,
    h3Res9,
    isPublicExactPin,
    zoneCode: formatH3ZoneCode(h3Res9),
    hexBoundary: getCellBoundaryRingGeoJson(h3Res9),
  };
}

function expandCoverageCells(
  interior: ReadonlySet<string>,
  seedCells: Iterable<string>,
): Set<string> {
  const seeds = new Set<string>(seedCells);
  for (const cell of interior) {
    const disk = gridDisk(cell, 1);
    if (disk.some((neighbor) => !interior.has(neighbor))) {
      seeds.add(cell);
    }
  }
  const coverage = new Set<string>(interior);
  for (const seed of seeds) {
    for (const neighbor of gridDisk(seed, 1)) {
      coverage.add(neighbor);
    }
  }
  return coverage;
}

function estimatePolygonBboxAreaKm2(
  rings: readonly (readonly [number, number][])[],
): number {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const ring of rings) {
    for (const [lng, lat] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  }
  if (
    !Number.isFinite(minLat) ||
    !Number.isFinite(maxLat) ||
    !Number.isFinite(minLng) ||
    !Number.isFinite(maxLng)
  ) {
    return 0;
  }
  let lngSpan = maxLng - minLng;
  if (lngSpan > 180) {
    lngSpan = 360 - lngSpan;
  }
  const latSpan = maxLat - minLat;
  const midLat = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const widthKm = lngSpan * 111.32 * Math.max(0, Math.cos(midLat));
  const heightKm = latSpan * 110.57;
  return widthKm * heightKm;
}

function guardPolygonSize(
  rings: readonly (readonly [number, number][])[],
  resolution: number,
): void {
  const avgCellAreaKm2 = getHexagonAreaAvg(resolution, "km2");
  if (!Number.isFinite(avgCellAreaKm2) || avgCellAreaKm2 <= 0) return;
  const bboxAreaKm2 = estimatePolygonBboxAreaKm2(rings);
  const estimatedCells = bboxAreaKm2 / (avgCellAreaKm2 * 0.5);
  if (estimatedCells > MAX_INITIAL_CELL_ESTIMATE) {
    throw new H3CoverageLimitError(
      `Polygon bbox is too large for H3 coverage at resolution ${resolution}`,
    );
  }
}

function interpolateGreatCircle(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  fraction: number,
): [number, number] {
  if (fraction <= 0) return [lat1, lng1];
  if (fraction >= 1) return [lat2, lng2];

  const toRad = (value: number) => (value * Math.PI) / 180;
  const toDeg = (value: number) => (value * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const lam1 = toRad(lng1);
  const phi2 = toRad(lat2);
  const lam2 = toRad(lng2);

  const cosPhi1 = Math.cos(phi1);
  const cosPhi2 = Math.cos(phi2);
  const x1 = cosPhi1 * Math.cos(lam1);
  const y1 = cosPhi1 * Math.sin(lam1);
  const z1 = Math.sin(phi1);
  const x2 = cosPhi2 * Math.cos(lam2);
  const y2 = cosPhi2 * Math.sin(lam2);
  const z2 = Math.sin(phi2);

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);
  if (omega < 1e-9 || Math.PI - omega < 1e-9) {
    return [
      lat1 + (lat2 - lat1) * fraction,
      lng1 + (lng2 - lng1) * fraction,
    ];
  }

  const sinOmega = Math.sin(omega);
  if (Math.abs(sinOmega) < 1e-12) {
    return [
      lat1 + (lat2 - lat1) * fraction,
      lng1 + (lng2 - lng1) * fraction,
    ];
  }
  const weight1 = Math.sin((1 - fraction) * omega) / sinOmega;
  const weight2 = Math.sin(fraction * omega) / sinOmega;
  const x = weight1 * x1 + weight2 * x2;
  const y = weight1 * y1 + weight2 * y2;
  const z = weight1 * z1 + weight2 * z2;
  const norm = Math.hypot(x, y, z);
  if (!Number.isFinite(norm) || norm <= 0) {
    return [
      lat1 + (lat2 - lat1) * fraction,
      lng1 + (lng2 - lng1) * fraction,
    ];
  }
  const nx = x / norm;
  const ny = y / norm;
  const nz = z / norm;
  return [
    toDeg(Math.atan2(nz, Math.hypot(nx, ny))),
    toDeg(Math.atan2(ny, nx)),
  ];
}

function addEdgeSeedCells(
  ring: readonly [number, number][],
  resolution: number,
  spacingKm: number,
  seedCells: Set<string>,
): void {
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [lng1, lat1] = ring[i];
    const [lng2, lat2] = ring[i + 1];
    const edgeKm = greatCircleDistance([lat1, lng1], [lat2, lng2], "km");
    if (!Number.isFinite(edgeKm) || edgeKm <= 0) {
      continue;
    }
    const steps = Math.max(1, Math.ceil(edgeKm / spacingKm));
    if (steps > MAX_EDGE_SAMPLE_STEPS) {
      throw new H3CoverageLimitError(
        `Polygon edge is too long to sample safely at resolution ${resolution}`,
      );
    }
    for (let step = 0; step <= steps; step += 1) {
      const fraction = step / steps;
      const [sampleLat, sampleLng] = interpolateGreatCircle(
        lat1,
        lng1,
        lat2,
        lng2,
        fraction,
      );
      seedCells.add(latLngToCell(sampleLat, sampleLng, resolution));
      if (seedCells.size > MAX_BOUNTY_H3_CELLS) {
        throw new H3CoverageLimitError(
          `Polygon edge sampling exceeds ${MAX_BOUNTY_H3_CELLS} cells at resolution ${resolution}`,
        );
      }
    }
  }
}

function polygonToCellsSafe(
  rings: [number, number][][],
  resolution: number,
): string[] {
  try {
    return polygonToCells(rings, resolution, true);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new H3CoverageLimitError(
      `Failed to convert polygon to H3 coverage at resolution ${resolution}: ${reason}`,
    );
  }
}

export function polygonToCoverageCells(
  geoJson: BountyBoundaryGeoJson,
  resolution: number = RES_ZONE,
): string[] {
  assertValidResolution(resolution);
  const boundary = bountyBoundaryGeoJsonSchema.parse(geoJson);
  const polygons =
    boundary.type === "Polygon" ? [boundary.coordinates] : boundary.coordinates;

  const interior = new Set<string>();
  const vertexCells = new Set<string>();
  const rawSpacingKm = getHexagonEdgeLengthAvg(resolution, "km") / 2;
  const spacingKm =
    Number.isFinite(rawSpacingKm) && rawSpacingKm > 0 ? rawSpacingKm : 0.5;

  for (const polygon of polygons) {
    guardPolygonSize(polygon, resolution);
    for (const ring of polygon) {
      for (const [lng, lat] of ring) {
        vertexCells.add(latLngToCell(lat, lng, resolution));
      }
      addEdgeSeedCells(ring, resolution, spacingKm, vertexCells);
    }
    const cells = polygonToCellsSafe(polygon, resolution);
    for (const cell of cells) {
      interior.add(cell);
    }
    if (interior.size > MAX_BOUNTY_H3_CELLS) {
      throw new H3CoverageLimitError(
        `Polygon coverage exceeds ${MAX_BOUNTY_H3_CELLS} cells at resolution ${resolution}`,
      );
    }
  }

  const coverage = expandCoverageCells(interior, vertexCells);
  if (coverage.size > MAX_BOUNTY_H3_CELLS) {
    throw new H3CoverageLimitError(
      `Expanded polygon coverage exceeds ${MAX_BOUNTY_H3_CELLS} cells at resolution ${resolution}`,
    );
  }
  return Array.from(coverage).sort();
}

function destinationPoint(
  lat: number,
  lng: number,
  distanceKm: number,
  bearingRad: number,
): [number, number] {
  const angularDistance = distanceKm / EARTH_RADIUS_KM;
  const latRad = (lat * Math.PI) / 180;
  const lngRad = (lng * Math.PI) / 180;
  const sinLat2 =
    Math.sin(latRad) * Math.cos(angularDistance) +
    Math.cos(latRad) * Math.sin(angularDistance) * Math.cos(bearingRad);
  const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
  const lng2 =
    lngRad +
    Math.atan2(
      Math.sin(bearingRad) *
        Math.sin(angularDistance) *
        Math.cos(latRad),
      Math.cos(angularDistance) - Math.sin(latRad) * Math.sin(lat2),
    );
  const lngDeg = ((((lng2 * 180) / Math.PI) + 540) % 360) - 180;
  return [(lat2 * 180) / Math.PI, lngDeg];
}

function buildCircleCoverageCells(
  lat: number,
  lng: number,
  radiusKm: number,
  resolution: number,
): string[] | null {
  const bufferedRadiusKm = radiusKm * CIRCLE_BUFFER_FACTOR;
  const ring: [number, number][] = [];
  const vertexCells = new Set<string>();
  for (let i = 0; i < CIRCLE_VERTEX_COUNT; i += 1) {
    const bearing = (2 * Math.PI * i) / CIRCLE_VERTEX_COUNT;
    const [vertexLat, vertexLng] = destinationPoint(
      lat,
      lng,
      bufferedRadiusKm,
      bearing,
    );
    ring.push([vertexLng, vertexLat]);
    vertexCells.add(latLngToCell(vertexLat, vertexLng, resolution));
  }
  ring.push([ring[0][0], ring[0][1]]);

  let cells: string[];
  try {
    cells = polygonToCells([ring], resolution, true);
  } catch {
    return null;
  }

  const interior = new Set<string>(cells);
  interior.add(latLngToCell(lat, lng, resolution));
  const coverage = expandCoverageCells(interior, vertexCells);
  return Array.from(coverage).sort();
}

export function circleToCoverageCells(
  lat: number,
  lng: number,
  radiusKm: number,
): CircleCoverageResult {
  assertValidCoordinates(lat, lng);
  if (!Number.isFinite(radiusKm) || radiusKm <= 0) {
    throw new RangeError(`Invalid circle radius: ${radiusKm}`);
  }
  if (radiusKm > 75) {
    return { resolution: null, cells: [] };
  }

  let resolution =
    radiusKm <= 8 ? RES_ZONE : radiusKm <= 25 ? RES_DISCOVERY : RES_REGION;
  while (resolution >= RES_REGION) {
    const cells = buildCircleCoverageCells(lat, lng, radiusKm, resolution);
    if (cells !== null && cells.length <= MAX_BOUNTY_H3_CELLS) {
      return { resolution, cells };
    }
    resolution -= 1;
  }
  return { resolution: null, cells: [] };
}

export function cellsToGeoJsonBoundary(cells: string[]): BountyBoundaryGeoJson {
  if (!Array.isArray(cells) || cells.length === 0) {
    throw new Error("cellsToGeoJsonBoundary requires at least one H3 cell");
  }
  const unique = new Set<string>();
  for (const cell of cells) {
    if (typeof cell !== "string" || !isValidCell(cell)) {
      throw new Error(`Invalid H3 cell: ${String(cell)}`);
    }
    if (getResolution(cell) !== RES_ZONE) {
      throw new Error(`H3 cell must be resolution ${RES_ZONE}: ${cell}`);
    }
    unique.add(cell);
  }
  if (unique.size > MAX_BOUNTY_H3_CELLS) {
    throw new H3CoverageLimitError(
      `Boundary exceeds ${MAX_BOUNTY_H3_CELLS} H3 cells`,
    );
  }
  const coordinates = cellsToMultiPolygon(
    Array.from(unique),
    true,
  ) as unknown as [number, number][][][];
  return { type: "MultiPolygon", coordinates };
}

function normalizeLongitude(lng: number): number {
  const normalized = ((((lng + 180) % 360) + 360) % 360) - 180;
  return normalized === -180 && lng > 0 ? 180 : normalized;
}

export function computeGeoJsonBoundsSummary(
  geoJson: BountyBoundaryGeoJson,
): GeoJsonBoundsSummary {
  const boundary = bountyBoundaryGeoJsonSchema.parse(geoJson);
  const polygons =
    boundary.type === "Polygon" ? [boundary.coordinates] : boundary.coordinates;

  const vertices: [number, number][] = [];
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (let i = 0; i < ring.length - 1; i += 1) {
        vertices.push(ring[i]);
      }
    }
  }
  if (vertices.length === 0) {
    throw new Error("Boundary contains no vertices");
  }

  const referenceLng = vertices[0][0];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minAdjustedLng = Infinity;
  let maxAdjustedLng = -Infinity;
  for (const [lng, lat] of vertices) {
    const delta = (((lng - referenceLng + 540) % 360) - 180);
    const adjustedLng = referenceLng + delta;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (adjustedLng < minAdjustedLng) minAdjustedLng = adjustedLng;
    if (adjustedLng > maxAdjustedLng) maxAdjustedLng = adjustedLng;
  }

  const centerLatitude = (minLat + maxLat) / 2;
  const centerLongitude = normalizeLongitude(
    (minAdjustedLng + maxAdjustedLng) / 2,
  );

  let maxDistanceKm = 0;
  for (const [lng, lat] of vertices) {
    const distance = greatCircleDistance(
      [centerLatitude, centerLongitude],
      [lat, lng],
      "km",
    );
    if (distance > maxDistanceKm) {
      maxDistanceKm = distance;
    }
  }

  return {
    centerLatitude,
    centerLongitude,
    radiusKm: Math.max(0.1, maxDistanceKm),
  };
}

export function getCellDensityPerKm2(count: number, cell: string): number {
  if (!isValidCell(cell)) {
    throw new RangeError(`Invalid H3 cell: ${cell}`);
  }
  if (!Number.isFinite(count) || count < 0) {
    throw new RangeError(`Invalid count: ${count}`);
  }
  const areaKm2 = cellArea(cell, "km2");
  if (!Number.isFinite(areaKm2) || areaKm2 <= 0) {
    throw new RangeError(`Invalid cell area for ${cell}`);
  }
  return count / areaKm2;
}
