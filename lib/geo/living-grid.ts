import {
  cellToParent,
  getHexagonAreaAvg,
  getResolution,
  gridDisk,
  isValidCell,
  latLngToCell,
  polygonToCells,
} from "h3-js";

import {
  formatH3ZoneCode,
  getCellBoundaryRingGeoJson,
  unwrapRingLongitudes,
} from "./h3";
import type { H3StatsCounts, H3StatsResolution } from "./stats";

export type LivingGridCellState =
  | "uncovered"
  | "needs_check"
  | "active"
  | "growing"
  | "mature"
  | "sponsored";

export type LivingGridStageFilter =
  | "all"
  | "needs_check"
  | "confirmed_planting"
  | "survived_90d"
  | "survived_365d";

export type LivingGridTimeRange = "30d" | "90d" | "1y" | "all";

export type LivingGridCellItem = {
  h3Index: string;
  resolution: H3StatsResolution;
  zoneCode: string;
  state: LivingGridCellState;
  hasActiveBounty: boolean;
  totalTrees: number;
  pendingVerification: number;
  verifiedPlantings: number;
  survived90Days: number;
  survived365Days: number;
  activeBounties: number;
  activeParticipants: number;
  updatedAt: string;
};

export type LivingGridFeatureProperties = {
  h3Index: string;
  resolution: H3StatsResolution;
  zoneCode: string;
  state: LivingGridCellState;
  hasActiveBounty: boolean;
  totalTrees: number;
  pendingVerification: number;
  verifiedPlantings: number;
  survived90Days: number;
  survived365Days: number;
  activeBounties: number;
  activeParticipants: number;
};

export type LivingGridPolygonGeometry = {
  type: "Polygon";
  coordinates: [number, number][][];
};

export type LivingGridPolygonFeature = {
  type: "Feature";
  id: string;
  geometry: LivingGridPolygonGeometry;
  properties: LivingGridFeatureProperties;
};

export type LivingGridFeatureCollection = {
  type: "FeatureCollection";
  features: LivingGridPolygonFeature[];
};

export function getLivingGridResolutionForZoom(
  zoom: number,
): H3StatsResolution {
  if (!Number.isFinite(zoom)) {
    return 6;
  }
  if (zoom < 6) return 6;
  if (zoom < 9) return 7;
  if (zoom < 12) return 8;
  return 9;
}

const ADOPT_HEX_RESOLUTION = 8;
const ADOPT_HEX_DEFAULT_MAX_CELLS = 250;
const SYNTHESIZED_CELL_UPDATED_AT = new Date(0).toISOString();

export function isRes8H3Index(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0) return false;
  try {
    return (
      isValidCell(value) &&
      getResolution(value) === ADOPT_HEX_RESOLUTION
    );
  } catch {
    return false;
  }
}

export function resolveAdoptableRes8Hex(h3Index: string): string | null {
  if (typeof h3Index !== "string" || h3Index.trim().length === 0) {
    return null;
  }
  const candidate = h3Index.trim();
  try {
    if (!isValidCell(candidate)) return null;
    const resolution = getResolution(candidate);
    if (resolution === ADOPT_HEX_RESOLUTION) return candidate;
    if (resolution > ADOPT_HEX_RESOLUTION) {
      return cellToParent(candidate, ADOPT_HEX_RESOLUTION);
    }
    return null;
  } catch {
    return null;
  }
}

type SynthesizeBounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

function normalizeSynthesizeBounds(
  bbox: readonly number[],
): SynthesizeBounds | null {
  if (bbox.length !== 4) return null;
  const [rawWest, rawSouth, rawEast, rawNorth] = bbox;
  if (
    ![rawWest, rawSouth, rawEast, rawNorth].every((value) =>
      Number.isFinite(value),
    )
  ) {
    return null;
  }
  const west = Math.max(-180, Math.min(180, rawWest));
  const east = Math.max(-180, Math.min(180, rawEast));
  let south = Math.max(-85, Math.min(85, rawSouth));
  let north = Math.max(-85, Math.min(85, rawNorth));
  if (south > north) {
    const swap = south;
    south = north;
    north = swap;
  }
  return { west, south, east, north };
}

function getBoundsCenter(bounds: SynthesizeBounds): {
  lat: number;
  lng: number;
} {
  const { west, south, east, north } = bounds;
  const lat = (south + north) / 2;
  const lngSpan = west > east ? 360 - west + east : east - west;
  const rawLng = west + lngSpan / 2;
  const lng =
    ((((rawLng + 180) % 360) + 360) % 360) - 180;
  return { lat, lng };
}

function estimateBoundsRes8CellCount(bounds: SynthesizeBounds): number {
  const { west, south, east, north } = bounds;
  const lngSpan = west > east ? 360 - west + east : east - west;
  const latSpan = north - south;
  if (lngSpan <= 0 || latSpan <= 0) return 0;
  const avgCellAreaKm2 = getHexagonAreaAvg(
    ADOPT_HEX_RESOLUTION,
    "km2",
  );
  if (!Number.isFinite(avgCellAreaKm2) || avgCellAreaKm2 <= 0) {
    return Number.POSITIVE_INFINITY;
  }
  const midLatRad = (((south + north) / 2) * Math.PI) / 180;
  const widthKm =
    lngSpan * 111.32 * Math.max(0.05, Math.cos(midLatRad));
  const heightKm = latSpan * 110.57;
  return Math.max(0, widthKm * heightKm) / avgCellAreaKm2;
}

function createBoundsRing(
  west: number,
  south: number,
  east: number,
  north: number,
): [number, number][] {
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
}

function buildRes8DiskAround(
  lat: number,
  lng: number,
  cap: number,
): string[] {
  const centerCell = latLngToCell(lat, lng, ADOPT_HEX_RESOLUTION);
  const k = Math.max(
    0,
    Math.floor((-3 + Math.sqrt(9 + 12 * (cap - 1))) / 6),
  );
  try {
    return gridDisk(centerCell, k).slice(0, cap);
  } catch {
    return [centerCell];
  }
}

export function createSynthesizedUncoveredCell(
  h3Index: string,
): LivingGridCellItem {
  return {
    h3Index,
    resolution: ADOPT_HEX_RESOLUTION,
    zoneCode: formatH3ZoneCode(h3Index),
    state: "uncovered",
    hasActiveBounty: false,
    totalTrees: 0,
    pendingVerification: 0,
    verifiedPlantings: 0,
    survived90Days: 0,
    survived365Days: 0,
    activeBounties: 0,
    activeParticipants: 0,
    updatedAt: SYNTHESIZED_CELL_UPDATED_AT,
  };
}

export function synthesizeViewportRes8Cells(
  bbox: [number, number, number, number],
  existingCells: readonly LivingGridCellItem[],
  maxCells = ADOPT_HEX_DEFAULT_MAX_CELLS,
): { cells: LivingGridCellItem[]; capped: boolean } {
  const cap = Number.isFinite(maxCells)
    ? Math.floor(maxCells)
    : ADOPT_HEX_DEFAULT_MAX_CELLS;
  if (cap < 1) {
    return { cells: [], capped: false };
  }

  const existingMap = new Map<string, LivingGridCellItem>();
  for (const cell of existingCells) {
    if (
      cell &&
      cell.resolution === ADOPT_HEX_RESOLUTION &&
      isRes8H3Index(cell.h3Index)
    ) {
      existingMap.set(cell.h3Index, cell);
    }
  }

  const bounds = normalizeSynthesizeBounds(bbox);
  if (!bounds) {
    const cells = Array.from(existingMap.values()).slice(0, cap);
    return { cells, capped: existingMap.size > cap };
  }

  const center = getBoundsCenter(bounds);
  let capped = false;
  let synthesizedIndexes: string[] = [];

  const estimatedCells = estimateBoundsRes8CellCount(bounds);
  if (!Number.isFinite(estimatedCells) || estimatedCells > cap) {
    capped = true;
    try {
      synthesizedIndexes = buildRes8DiskAround(center.lat, center.lng, cap);
    } catch {
      synthesizedIndexes = [];
    }
  } else {
    const polygons: [number, number][][] = [];
    if (bounds.north > bounds.south && bounds.west !== bounds.east) {
      if (bounds.west < bounds.east) {
        polygons.push(
          createBoundsRing(
            bounds.west,
            bounds.south,
            bounds.east,
            bounds.north,
          ),
        );
      } else {
        if (bounds.west < 180) {
          polygons.push(
            createBoundsRing(
              bounds.west,
              bounds.south,
              180,
              bounds.north,
            ),
          );
        }
        if (bounds.east > -180) {
          polygons.push(
            createBoundsRing(
              -180,
              bounds.south,
              bounds.east,
              bounds.north,
            ),
          );
        }
      }
    }

    const unique = new Set<string>();
    for (const polygon of polygons) {
      try {
        const cells = polygonToCells(
          [polygon],
          ADOPT_HEX_RESOLUTION,
          true,
        );
        for (const cell of cells) {
          if (isRes8H3Index(cell)) {
            unique.add(cell);
          }
        }
      } catch {
        // Ignore invalid viewport rings; the center cell still renders.
      }
    }
    try {
      unique.add(
        latLngToCell(center.lat, center.lng, ADOPT_HEX_RESOLUTION),
      );
    } catch {
      // Ignore invalid centers; keep any valid cells found above.
    }

    if (unique.size > cap) {
      capped = true;
      try {
        synthesizedIndexes = buildRes8DiskAround(
          center.lat,
          center.lng,
          cap,
        );
      } catch {
        synthesizedIndexes = Array.from(unique).slice(0, cap);
      }
    } else {
      synthesizedIndexes = Array.from(unique);
    }
  }

  const synthesizedSet = new Set(synthesizedIndexes);
  if (!capped) {
    let combinedCount = synthesizedSet.size;
    for (const h3Index of existingMap.keys()) {
      if (!synthesizedSet.has(h3Index)) combinedCount += 1;
    }
    if (combinedCount > cap) {
      capped = true;
      try {
        synthesizedIndexes = buildRes8DiskAround(
          center.lat,
          center.lng,
          cap,
        );
      } catch {
        synthesizedIndexes = Array.from(
          new Set([...synthesizedIndexes, ...existingMap.keys()]),
        ).slice(0, cap);
      }
    }
  }

  const merged = new Map<string, LivingGridCellItem>();
  if (capped) {
    // Prioritize a clean, symmetric center disk and merge any existing DB
    // stats onto the matching disk cells.
    for (const h3Index of synthesizedIndexes) {
      if (merged.size >= cap) break;
      const existing = existingMap.get(h3Index);
      merged.set(
        h3Index,
        existing ?? createSynthesizedUncoveredCell(h3Index),
      );
    }
    // Only fill any remaining capacity with other existing cells.
    for (const [h3Index, cell] of existingMap) {
      if (merged.size >= cap) {
        capped = true;
        break;
      }
      if (!merged.has(h3Index)) {
        merged.set(h3Index, cell);
      }
    }
  } else {
    for (const [h3Index, cell] of existingMap) {
      if (merged.size >= cap) {
        capped = true;
        break;
      }
      merged.set(h3Index, cell);
    }
    for (const h3Index of synthesizedIndexes) {
      if (merged.size >= cap) {
        capped = true;
        break;
      }
      if (!merged.has(h3Index)) {
        merged.set(h3Index, createSynthesizedUncoveredCell(h3Index));
      }
    }
  }

  return { cells: Array.from(merged.values()), capped };
}

export function deriveLivingGridCellState(
  counts: H3StatsCounts,
): LivingGridCellState {
  if (counts.totalTrees === 0 && counts.activeBounties === 0) {
    return "uncovered";
  }
  if (counts.totalTrees === 0 && counts.activeBounties > 0) {
    return "sponsored";
  }
  if (counts.pendingVerification > 0) {
    return "needs_check";
  }
  if (counts.survived365Days > 0) {
    return "mature";
  }
  if (counts.survived90Days > 0 || counts.verifiedPlantings > 0) {
    return "growing";
  }
  return "active";
}

export function doesCellMatchStageFilter(
  counts: H3StatsCounts,
  stage: LivingGridStageFilter,
): boolean {
  switch (stage) {
    case "all":
      return counts.totalTrees > 0 || counts.activeBounties > 0;
    case "needs_check":
      return counts.pendingVerification > 0;
    case "confirmed_planting":
      return counts.verifiedPlantings > 0;
    case "survived_90d":
      return counts.survived90Days > 0;
    case "survived_365d":
      return counts.survived365Days > 0;
    default:
      return false;
  }
}

export function livingGridCellsToGeoJson(
  cells: readonly LivingGridCellItem[],
): LivingGridFeatureCollection {
  const features: LivingGridPolygonFeature[] = [];
  for (const cell of cells) {
    if (
      !cell ||
      typeof cell.h3Index !== "string" ||
      !isValidCell(cell.h3Index) ||
      getResolution(cell.h3Index) !== cell.resolution
    ) {
      continue;
    }
    const ring = unwrapRingLongitudes(
      getCellBoundaryRingGeoJson(cell.h3Index),
    );
    if (ring.length < 4) continue;
    features.push({
      type: "Feature",
      id: cell.h3Index,
      geometry: {
        type: "Polygon",
        coordinates: [ring],
      },
      properties: {
        h3Index: cell.h3Index,
        resolution: cell.resolution,
        zoneCode: cell.zoneCode,
        state: cell.state,
        hasActiveBounty: cell.hasActiveBounty,
        totalTrees: cell.totalTrees,
        pendingVerification: cell.pendingVerification,
        verifiedPlantings: cell.verifiedPlantings,
        survived90Days: cell.survived90Days,
        survived365Days: cell.survived365Days,
        activeBounties: cell.activeBounties,
        activeParticipants: cell.activeParticipants,
      },
    });
  }
  return {
    type: "FeatureCollection",
    features,
  };
}
