import { withCaller } from "@/lib/auth";
import { getUserProfile } from "@/lib/queries";

export const GET = withCaller(async (_request, caller) => {
  const user = await getUserProfile(caller.id);
  return Response.json(user);
});
