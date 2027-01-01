import { withCaller } from "@/lib/auth";
import { getEligibleBountiesAtLocation } from "@/lib/queries";
import { parseCoordinates } from "@/lib/validations/location";

export const GET = withCaller(async (request, caller) => {
  const sp = request.nextUrl.searchParams;
  const coordinates = parseCoordinates(sp.get("lat"), sp.get("lng"));

  if (!coordinates) {
    return Response.json([]);
  }

  const bounties = await getEligibleBountiesAtLocation(
    caller.id,
    coordinates.latitude,
    coordinates.longitude,
  );
  return Response.json(bounties);
});
