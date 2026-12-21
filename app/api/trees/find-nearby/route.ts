import { treeLogicConfig } from "@/config/site";
import { withCaller } from "@/lib/auth";
import { findNearbyTree } from "@/lib/tree/services";
import { createTreeSchema } from "@/lib/validations/tree";

const coordinatesSchema = createTreeSchema.pick({
  latitude: true,
  longitude: true,
});

export const GET = withCaller(async (request, caller) => {
  const sp = request.nextUrl.searchParams;
  const latString = sp.get("lat");
  const lngString = sp.get("lng");
  const validatedFields = coordinatesSchema.safeParse({
    latitude: latString !== null ? parseFloat(latString) : null,
    longitude: lngString !== null ? parseFloat(lngString) : null,
  });

  if (!validatedFields.success) {
    return Response.json({ error: "Invalid coordinates" }, { status: 400 });
  }

  const { latitude, longitude } = validatedFields.data;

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
