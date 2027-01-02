import {
  cellToChildren,
  cellToChildrenSize,
  cellToParent,
  getResolution,
  isValidCell,
  latLngToCell,
} from "h3-js";

import { RES_ZONE, circleToCoverageCells } from "@/lib/geo/h3";

export const GROVE_HEX_OUTSIDE_ERROR =
  "All selected hexes must fall within your Grove's territory.";

export const GROVE_LOCATION_OUTSIDE_ERROR =
  "This Local Bounty extends outside your Grove's territory. Reduce the radius or switch to hex territory mode to stay within your Grove.";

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

function toValidGroveCellSet(
  cells: readonly string[] | null | undefined,
): Set<string> {
  const result = new Set<string>();
  if (!Array.isArray(cells)) return result;
  for (const cell of cells) {
    if (typeof cell !== "string" || !isValidCell(cell)) continue;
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

function isCellContainedInGrove(
  cell: string,
  groveCells: ReadonlySet<string>,
): boolean {
  if (groveCells.has(cell)) return true;
  if (!isValidCell(cell)) return false;

  const cellResolution = getResolution(cell);
  for (const groveCell of groveCells) {
    const groveResolution = getResolution(groveCell);

    if (cellResolution > groveResolution) {
      if (cellToParent(cell, groveResolution) === groveCell) return true;
      continue;
    }

    if (cellResolution < groveResolution) {
      // "Every child at the Grove cell's resolution" cannot be present when
      // the Grove set is smaller than the child count. Guard before expanding.
      if (cellToChildrenSize(cell, groveResolution) > groveCells.size) {
        continue;
      }
      const children = cellToChildren(cell, groveResolution);
      if (children.every((child) => groveCells.has(child))) return true;
    }
  }

  return false;
}

function resolveCircleCoverageCells(
  territory: Extract<BountyTerritoryKind, { type: "circle" }>,
): string[] {
  if (territory.coverageCells !== undefined) {
    return toValidCoverageCells(territory.coverageCells);
  }

  try {
    const result = circleToCoverageCells(
      territory.centerLatitude,
      territory.centerLongitude,
      territory.radius,
    );
    return toValidCoverageCells(result.cells);
  } catch {
    return [];
  }
}

/**
 * Validates that a Local Bounty's territory sits within a Grove's coverage.
 *
 * - Invalid H3 strings in the Grove's stored coverage are ignored.
 * - Hex (H3) territories must be fully contained in the Grove's coverage.
 * - Radius territories must be fully contained in the Grove's coverage: the
 *   center Res-8 cell and every coverage cell must fall inside the Grove.
 * - Containment matches across H3 resolutions in both directions: a finer
 *   bounty cell may sit inside a coarser Grove cell, while a coarser bounty
 *   cell is accepted only when every child at the Grove cell's resolution is
 *   present in the Grove.
 * - A Grove with no valid coverage cells imposes no geographic restriction.
 */
export function validateBountyTerritoryAgainstGrove(
  input: ValidateBountyTerritoryAgainstGroveInput,
): BountyTerritoryValidationResult {
  const groveCells = toValidGroveCellSet(input.groveH3Coverage);
  if (groveCells.size === 0) {
    return { ok: true };
  }

  if (input.territory.type === "h3") {
    const selectedCells = toUniqueCellSet(input.territory.selectedH3Cells);
    if (selectedCells.size === 0) {
      return {
        ok: false,
        error: "Select at least one hex cell inside your Grove's territory.",
        code: "hex_outside_grove",
      };
    }
    for (const cell of selectedCells) {
      if (!isCellContainedInGrove(cell, groveCells)) {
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

  if (!centerCell || !isCellContainedInGrove(centerCell, groveCells)) {
    return {
      ok: false,
      error: GROVE_LOCATION_OUTSIDE_ERROR,
      code: "location_outside_grove",
    };
  }

  const coverageCells = resolveCircleCoverageCells(input.territory);
  if (coverageCells.length === 0) {
    return {
      ok: false,
      error: GROVE_LOCATION_OUTSIDE_ERROR,
      code: "location_outside_grove",
    };
  }

  for (const cell of coverageCells) {
    if (!isCellContainedInGrove(cell, groveCells)) {
      return {
        ok: false,
        error: GROVE_LOCATION_OUTSIDE_ERROR,
        code: "location_outside_grove",
      };
    }
  }

  return { ok: true };
}
