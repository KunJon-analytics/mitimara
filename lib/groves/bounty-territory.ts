import {
  cellToParent,
  getResolution,
  isValidCell,
  latLngToCell,
} from "h3-js";

import { RES_ZONE } from "@/lib/geo/h3";

export const GROVE_HEX_OUTSIDE_ERROR =
  "All selected hexes must fall within your Grove's territory.";

export const GROVE_LOCATION_OUTSIDE_ERROR =
  "This Local Bounty's location is outside your Grove's territory.";

export type BountyTerritoryKind =
  | Readonly<{
      readonly type: "h3";
      readonly selectedH3Cells: readonly string[];
    }>
  | Readonly<{
      readonly type: "circle";
      readonly centerLatitude: number;
      readonly centerLongitude: number;
      readonly radius: number;
      readonly coverageCells?: readonly string[];
    }>;

export type ValidateBountyTerritoryAgainstGroveInput = Readonly<{
  readonly groveH3Coverage: readonly string[];
  readonly territory: BountyTerritoryKind;
}>;

export type BountyTerritoryValidationResult =
  | Readonly<{ readonly ok: true }>
  | Readonly<{
      readonly ok: false;
      readonly error: string;
      readonly code: "hex_outside_grove" | "location_outside_grove";
    }>;

function toUniqueCellSet(cells: readonly string[] | null | undefined): Set<string> {
  const result = new Set<string>();
  if (!Array.isArray(cells)) return result;
  for (const cell of cells) {
    if (typeof cell !== "string" || cell.trim().length === 0) continue;
    result.add(cell);
  }
  return result;
}

function toValidCoverageCells(
  cells: readonly string[] | null | undefined,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(cells)) return result;
  for (const cell of cells) {
    if (
      typeof cell !== "string" ||
      seen.has(cell) ||
      !isValidCell(cell)
    ) {
      continue;
    }
    seen.add(cell);
    result.push(cell);
  }
  return result;
}

function coverageIntersectsGrove(
  coverageCells: readonly string[],
  groveCells: ReadonlySet<string>,
): boolean {
  if (coverageCells.length === 0 || groveCells.size === 0) return false;

  const coverageSet = new Set(coverageCells);
  const coverageResolutions = new Set<number>();
  for (const cell of coverageCells) {
    coverageResolutions.add(getResolution(cell));
  }

  for (const groveCell of groveCells) {
    if (!isValidCell(groveCell)) continue;
    if (coverageSet.has(groveCell)) return true;

    const groveResolution = getResolution(groveCell);
    for (const resolution of coverageResolutions) {
      if (resolution >= groveResolution) continue;
      const parent = cellToParent(groveCell, resolution);
      if (coverageSet.has(parent)) return true;
    }
  }

  return false;
}

/**
 * Validates that a Local Bounty's territory sits within a Grove's coverage.
 *
 * - Hex (H3) territories must be fully contained in the Grove's coverage.
 * - Radius territories must intersect the Grove's coverage via their center
 *   Res-8 cell or their radius coverage cells.
 * - A Grove with no coverage cells imposes no geographic restriction.
 */
export function validateBountyTerritoryAgainstGrove(
  input: ValidateBountyTerritoryAgainstGroveInput,
): BountyTerritoryValidationResult {
  const groveCells = toUniqueCellSet(input.groveH3Coverage);
  if (groveCells.size === 0) {
    return { ok: true };
  }

  if (input.territory.type === "h3") {
    const selectedCells = toUniqueCellSet(input.territory.selectedH3Cells);
    for (const cell of selectedCells) {
      if (!groveCells.has(cell)) {
        return {
          ok: false,
          error: GROVE_HEX_OUTSIDE_ERROR,
          code: "hex_outside_grove",
        };
      }
    }
    return { ok: true };
  }

  let centerCell: string | null = null;
  try {
    centerCell = latLngToCell(
      input.territory.centerLatitude,
      input.territory.centerLongitude,
      RES_ZONE,
    );
  } catch {
    centerCell = null;
  }

  if (centerCell && groveCells.has(centerCell)) {
    return { ok: true };
  }

  const coverageCells = toValidCoverageCells(input.territory.coverageCells);
  if (coverageIntersectsGrove(coverageCells, groveCells)) {
    return { ok: true };
  }

  return {
    ok: false,
    error: GROVE_LOCATION_OUTSIDE_ERROR,
    code: "location_outside_grove",
  };
}
