import { canCreateGrove } from "@/lib/groves";
import { withCaller } from "@/lib/auth";
import { getUserGroves, getUserProfile } from "@/lib/queries";

export const GET = withCaller(async (_request, caller) => {
  const [groves, profile] = await Promise.all([
    getUserGroves(caller.id),
    getUserProfile(caller.id),
  ]);
  const trustScore = profile?.trustScore ?? 0;
  return Response.json({
    groves,
    trustScore,
    canCreate: canCreateGrove({
      trustScore,
      role: caller.isAdmin ? "ADMIN" : "USER",
    }),
  });
});
