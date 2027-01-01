import { getResolution, isValidCell } from "h3-js";

import { getCellBoundaryRingGeoJson, unwrapRingLongitudes } from "./h3";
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
