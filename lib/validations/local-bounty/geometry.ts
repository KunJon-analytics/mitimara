import { getResolution, isValidCell } from "h3-js";
import { z } from "zod";

import {
  bountyBoundaryGeoJsonSchema,
  type BountyBoundaryGeoJson,
} from "@/lib/geo/boundary";
import {
  H3CoverageLimitError,
  MAX_BOUNTY_H3_CELLS,
  RES_ZONE,
  cellsToGeoJsonBoundary,
  circleToCoverageCells,
  computeGeoJsonBoundsSummary,
  polygonToCoverageCells,
} from "@/lib/geo/h3";

export const boundaryGeoJsonInputSchema = bountyBoundaryGeoJsonSchema
  .nullable()
  .optional();

export const selectedH3CellsSchema = z
  .array(
    z.string().superRefine((cell, ctx) => {
      if (!isValidCell(cell) || getResolution(cell) !== RES_ZONE) {
        ctx.addIssue({
          code: "custom",
          message: "Each selected hex must be a valid resolution-8 H3 cell.",
        });
      }
    }),
  )
  .min(1, { message: "Select at least one hex for the territory boundary." })
  .max(MAX_BOUNTY_H3_CELLS, {
    message: `Select at most ${MAX_BOUNTY_H3_CELLS} hexes for the territory boundary.`,
  });

export type ResolvedBountyGeometry = {
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  h3Coverage: string[];
  h3Resolution: number | null;
};

export type ResolveBountyGeometryParams = {
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
  selectedH3Cells?: readonly string[] | null;
};

export type ResolveBountyGeometryResult =
  | { ok: true; geometry: ResolvedBountyGeometry }
  | { ok: false; error: string };

const MAX_TERRITORY_RADIUS_KM = 1000;

export function resolveBountyGeometry(
  params: ResolveBountyGeometryParams,
): ResolveBountyGeometryResult {
  const selectedH3Cells = params.selectedH3Cells;

  if (Array.isArray(selectedH3Cells) && selectedH3Cells.length > 0) {
    try {
      const uniqueCells = Array.from(new Set(selectedH3Cells));
      if (uniqueCells.length > MAX_BOUNTY_H3_CELLS) {
        return {
          ok: false,
          error: `Select at most ${MAX_BOUNTY_H3_CELLS} hexes for the territory boundary.`,
        };
      }
      const boundaryGeoJson = cellsToGeoJsonBoundary(uniqueCells);
      const summary = computeGeoJsonBoundsSummary(boundaryGeoJson);
      if (summary.radiusKm > MAX_TERRITORY_RADIUS_KM) {
        return {
          ok: false,
          error: `Territory boundary must fit within a ${MAX_TERRITORY_RADIUS_KM} km radius.`,
        };
      }
      return {
        ok: true,
        geometry: {
          centerLatitude: summary.centerLatitude,
          centerLongitude: summary.centerLongitude,
          radius: summary.radiusKm,
          boundaryGeoJson,
          h3Coverage: [...uniqueCells].sort(),
          h3Resolution: RES_ZONE,
        },
      };
    } catch (error) {
      if (error instanceof H3CoverageLimitError) {
        return { ok: false, error: error.message };
      }
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Invalid selected H3 territory.",
      };
    }
  }

  if (params.boundaryGeoJson !== undefined && params.boundaryGeoJson !== null) {
    const parsed = bountyBoundaryGeoJsonSchema.safeParse(
      params.boundaryGeoJson,
    );
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return {
        ok: false,
        error: firstIssue?.message || "Invalid boundary geometry.",
      };
    }
    try {
      const boundaryGeoJson = parsed.data;
      const h3Coverage = polygonToCoverageCells(boundaryGeoJson, RES_ZONE);
      const summary = computeGeoJsonBoundsSummary(boundaryGeoJson);
      if (summary.radiusKm > MAX_TERRITORY_RADIUS_KM) {
        return {
          ok: false,
          error: `Territory boundary must fit within a ${MAX_TERRITORY_RADIUS_KM} km radius.`,
        };
      }
      return {
        ok: true,
        geometry: {
          centerLatitude: summary.centerLatitude,
          centerLongitude: summary.centerLongitude,
          radius: summary.radiusKm,
          boundaryGeoJson,
          h3Coverage,
          h3Resolution: RES_ZONE,
        },
      };
    } catch (error) {
      if (error instanceof H3CoverageLimitError) {
        return { ok: false, error: error.message };
      }
      return {
        ok: false,
        error: "Could not compute H3 coverage for this boundary.",
      };
    }
  }

  try {
    const { resolution, cells } = circleToCoverageCells(
      params.centerLatitude,
      params.centerLongitude,
      params.radius,
    );
    return {
      ok: true,
      geometry: {
        centerLatitude: params.centerLatitude,
        centerLongitude: params.centerLongitude,
        radius: params.radius,
        boundaryGeoJson: null,
        h3Coverage: cells,
        h3Resolution: resolution,
      },
    };
  } catch {
    return { ok: false, error: "Could not compute H3 coverage for this circle." };
  }
}
