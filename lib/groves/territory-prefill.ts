import { getResolution, isValidCell } from "h3-js";

import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import {
  RES_ZONE,
  cellsToGeoJsonBoundary,
  computeGeoJsonBoundsSummary,
} from "@/lib/geo/h3";

export type GroveTerritorySource = Readonly<{
  h3Coverage: readonly string[];
  centerLatitude: number;
  centerLongitude: number;
}>;

export type GroveTerritoryPrefill = {
  selectedH3Cells: string[];
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
};

export function normalizeGroveCoverageCells(
  coverage: readonly string[] | null | undefined,
): string[] {
  if (!Array.isArray(coverage)) return [];
  const cells = new Set<string>();
  for (const cell of coverage) {
    if (
      typeof cell === "string" &&
      isValidCell(cell) &&
      getResolution(cell) === RES_ZONE
    ) {
      cells.add(cell);
    }
  }
  return Array.from(cells).sort();
}

export function buildGroveTerritoryPrefill(
  grove: GroveTerritorySource,
): GroveTerritoryPrefill | null {
  const selectedH3Cells = normalizeGroveCoverageCells(grove.h3Coverage);
  if (selectedH3Cells.length === 0) return null;

  try {
    const boundaryGeoJson = cellsToGeoJsonBoundary(selectedH3Cells);
    const bounds = computeGeoJsonBoundsSummary(boundaryGeoJson);
    return {
      selectedH3Cells,
      boundaryGeoJson,
      centerLatitude: bounds.centerLatitude,
      centerLongitude: bounds.centerLongitude,
      radius: bounds.radiusKm > 0 ? bounds.radiusKm : 0.5,
    };
  } catch {
    return {
      selectedH3Cells,
      boundaryGeoJson: null,
      centerLatitude: grove.centerLatitude,
      centerLongitude: grove.centerLongitude,
      radius: 0.5,
    };
  }
}
