import { withCaller } from "@/lib/auth";
import { getUserRewardsSummary } from "@/lib/queries";

export const GET = withCaller(async (_request, caller) => {
  const user = await getUserRewardsSummary(caller.id);
  return Response.json(user);
});
