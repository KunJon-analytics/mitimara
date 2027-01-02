import { isValidCell, getResolution } from "h3-js";
import * as z from "zod";

import type {
  LivingGridBoundingBox,
} from "@/lib/queries/geo/living-grid";
import {
  getHexPublicAdoptionSummary,
  getLivingGridCellDetail,
  getLivingGridCells,
} from "@/lib/queries";

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
} as const;

const resolutionSchema = z.coerce.number().int().min(6).max(9);
const timeRangeSchema = z.enum(["30d", "90d", "1y", "all"]).default("all");
const stageSchema = z
  .enum([
    "all",
    "needs_check",
    "confirmed_planting",
    "survived_90d",
    "survived_365d",
  ])
  .default("all");

const livingGridQuerySchema = z.object({
  cell: z.string().min(1).optional(),
  resolution: resolutionSchema,
  timeRange: timeRangeSchema,
  stage: stageSchema,
  bbox: z.string().optional(),
  activeBounties: z.string().optional(),
  limit: z.coerce.number().int().positive().optional(),
});

function parseBoundingBox(
  raw: string | undefined,
): { bbox?: LivingGridBoundingBox; error?: string } {
  if (!raw) return {};
  const parts = raw.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return { error: "Invalid bbox parameter" };
  }
  const [west, south, east, north] = parts;
  if (
    west < -180 ||
    west > 180 ||
    east < -180 ||
    east > 180 ||
    south < -90 ||
    north > 90 ||
    south > north
  ) {
    return { error: "Invalid bbox bounds" };
  }
  return { bbox: [west, south, east, north] };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = url.searchParams;
  const parsed = livingGridQuerySchema.safeParse({
    cell: params.get("cell") ?? undefined,
    resolution: params.get("resolution") ?? undefined,
    timeRange: params.get("timeRange") ?? undefined,
    stage: params.get("stage") ?? undefined,
    bbox: params.get("bbox") ?? undefined,
    activeBounties: params.get("activeBounties") ?? undefined,
    limit: params.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return Response.json(
      { error: "Invalid Living Grid query parameters" },
      { status: 400 },
    );
  }

  const {
    cell,
    resolution,
    timeRange,
    stage,
    bbox: rawBbox,
    activeBounties,
    limit,
  } = parsed.data;
  const typedResolution = resolution as 6 | 7 | 8 | 9;

  try {
    if (cell) {
      if (
        !isValidCell(cell) ||
        getResolution(cell) !== typedResolution
      ) {
        return Response.json(
          { error: "Invalid H3 cell or resolution" },
          { status: 400 },
        );
      }
      const detail = await getLivingGridCellDetail({
        h3Index: cell,
        resolution: typedResolution,
        timeRange,
        limit,
      });
      if (!detail) {
        return Response.json(
          { error: "Invalid H3 cell or resolution" },
          { status: 400 },
        );
      }
      if (typedResolution === 8) {
        const hexAdoptionSummary = await getHexPublicAdoptionSummary(
          cell,
        ).catch((error: unknown) => {
          console.error("HEX_ADOPTION_SUMMARY_ERROR", error);
          return null;
        });
        return Response.json(
          { ...detail, hexAdoptionSummary },
          { headers: CACHE_HEADERS },
        );
      }
      return Response.json(detail, { headers: CACHE_HEADERS });
    }

    const bboxResult = parseBoundingBox(rawBbox);
    if (bboxResult.error) {
      return Response.json({ error: bboxResult.error }, { status: 400 });
    }

    const activeBountiesOnly =
      activeBounties === "1" || activeBounties === "true";
    const result = await getLivingGridCells({
      resolution: typedResolution,
      bbox: bboxResult.bbox,
      stage,
      activeBountiesOnly,
      timeRange,
      limit,
    });
    return Response.json(result, { headers: CACHE_HEADERS });
  } catch (error) {
    console.error("LIVING_GRID_QUERY_ERROR", error);
    return Response.json(
      { error: "Failed to load Living Grid" },
      { status: 500 },
    );
  }
}
