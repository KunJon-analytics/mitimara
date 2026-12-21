import { withCaller } from "@/lib/auth";
import { getUserRewards } from "@/lib/services/profile";

export const GET = withCaller(async (_request, caller) => {
  const user = await getUserRewards(caller.id);
  return Response.json(user);
});
