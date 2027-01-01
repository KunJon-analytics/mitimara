import * as z from "zod";

import { getTrees } from "@/lib/queries";

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
} as const;

const publicTreesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(24),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
  query: z.string().trim().max(120).optional(),
  status: z.enum(["VERIFYING", "MATURED"]).optional(),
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
    sort,
    lat,
    lng,
    radius,
  } = parsed.data;

  try {
    const trees = await getTrees({
      limit: limit + 1,
      offset,
      query: query && query.length > 0 ? query : null,
      status: status ?? null,
      sortBy: sort,
      latitude: lat ?? null,
      longitude: lng ?? null,
      radius,
    });
    const hasMore = trees.length > limit;
    const page = hasMore ? trees.slice(0, limit) : trees;
    return Response.json(
      {
        trees: page,
        hasMore,
        nextOffset: offset + page.length,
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
