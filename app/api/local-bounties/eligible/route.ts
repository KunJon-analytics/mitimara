import { withCaller } from "@/lib/auth";
import { getEligibleBountiesAtLocation } from "@/lib/queries";

export const GET = withCaller(async (request, caller) => {
  const latParam = request.nextUrl.searchParams.get("lat");
  const lngParam = request.nextUrl.searchParams.get("lng");
  const lat = latParam === null ? Number.NaN : Number(latParam);
  const lng = lngParam === null ? Number.NaN : Number(lngParam);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return Response.json([]);
  }

  const bounties = await getEligibleBountiesAtLocation(caller.id, lat, lng);
  return Response.json(bounties);
});
