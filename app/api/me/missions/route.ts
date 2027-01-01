import { withCaller } from "@/lib/auth";
import { getNearbyVerificationMissions } from "@/lib/queries";
import { verificationMissionsQuerySchema } from "@/lib/validations/missions";

export const GET = withCaller(async (request, caller) => {
  const searchParams = request.nextUrl.searchParams;
  const parsed = verificationMissionsQuerySchema.safeParse({
    lat: searchParams.get("lat") ?? undefined,
    lng: searchParams.get("lng") ?? undefined,
  });

  if (!parsed.success) {
    return Response.json(
      { error: "Invalid mission query parameters" },
      { status: 400 },
    );
  }

  const result = await getNearbyVerificationMissions(
    caller.id,
    parsed.data.lat,
    parsed.data.lng,
  );
  return Response.json(result);
});
