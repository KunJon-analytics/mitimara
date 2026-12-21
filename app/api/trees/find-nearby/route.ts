import { treeLogicConfig } from "@/config/rules";
import { withCaller } from "@/lib/auth";
import { findNearbyTree } from "@/lib/tree/services";
import { parseCoordinates } from "@/lib/validations/location";

export const GET = withCaller(async (request, caller) => {
  const sp = request.nextUrl.searchParams;
  const coordinates = parseCoordinates(sp.get("lat"), sp.get("lng"));

  if (!coordinates) {
    return Response.json({ error: "Invalid coordinates" }, { status: 400 });
  }

  const { latitude, longitude } = coordinates;

  if (caller.points < treeLogicConfig.minVerifierPoints) {
    return Response.json(null);
  }

  try {
    const nearbyTrees = await findNearbyTree(caller.id, latitude, longitude);

    return Response.json(nearbyTrees);
  } catch (error) {
    console.error("Failed to find nearby tree:", error);
    return Response.json(null);
  }
});
