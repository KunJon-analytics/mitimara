import { withCaller } from "@/lib/auth";
import { getUserprofile } from "@/lib/services/profile";

export const GET = withCaller(async (_request, caller) => {
  const user = await getUserprofile(caller.id);
  return Response.json(user);
});
