import { withCaller } from "@/lib/auth";
import { getDraftBountiesByCreator } from "@/lib/queries";

export const GET = withCaller(async (_request, caller) => {
  const drafts = await getDraftBountiesByCreator(caller.id);
  return Response.json(drafts);
});
