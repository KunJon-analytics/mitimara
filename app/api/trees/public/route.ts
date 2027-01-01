import * as z from "zod";

import { getTreesPage } from "@/lib/queries";

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
} as const;

const booleanQueryParam = z
  .enum(["1", "true", "0", "false"])
  .transform((value) => value === "1" || value === "true")
  .optional();

const publicTreesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(24),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
  query: z.string().trim().max(120).optional(),
  status: z.enum(["VERIFYING", "MATURED"]).optional(),
  stage: z
    .enum([
      "all",
      "needs_check",
      "confirmed_planting",
      "survived_90d",
      "survived_365d",
    ])
    .optional(),
  bounties: booleanQueryParam,
  range: z.enum(["30d", "90d", "1y", "all"]).optional(),
  sort: z.enum(["newest", "oldest", "distance"]).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radius: z.coerce.number().positive().max(20000).optional(),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = url.searchParams;
  const parsed = publicTreesQuerySchema.safeParse({
    limit: params.get("limit") ?? undefined,
    offset: params.get("offset") ?? undefined,
    query: params.get("query") ?? undefined,
    status: params.get("status") ?? undefined,
    stage: params.get("stage") ?? undefined,
    bounties: params.get("bounties") ?? undefined,
    range: params.get("range") ?? undefined,
    sort: params.get("sort") ?? undefined,
    lat: params.get("lat") ?? undefined,
    lng: params.get("lng") ?? undefined,
    radius: params.get("radius") ?? undefined,
  });

  if (!parsed.success) {
    return Response.json(
      { error: "Invalid public tree query parameters" },
      { status: 400 },
    );
  }

  const {
    limit,
    offset,
    query,
    status,
    stage,
    bounties,
    range,
    sort,
    lat,
    lng,
    radius,
  } = parsed.data;

  try {
    const page = await getTreesPage({
      limit,
      offset,
      query: query && query.length > 0 ? query : null,
      status: status ?? null,
      stage,
      activeBountiesOnly: bounties === true,
      timeRange: range,
      sortBy: sort,
      latitude: lat ?? null,
      longitude: lng ?? null,
      radius,
    });
    return Response.json(
      {
        trees: page.trees,
        hasMore: page.hasMore,
        nextOffset: page.nextOffset,
        totalMatching: page.totalMatching,
      },
      { headers: CACHE_HEADERS },
    );
  } catch (error) {
    console.error("PUBLIC_TREES_PAGE_ERROR", error);
    return Response.json(
      { error: "Failed to load public trees" },
      { status: 500 },
    );
  }
}
