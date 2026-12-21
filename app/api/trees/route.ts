import { withCaller } from "@/lib/auth";
import { getTreesAwaitingVerification } from "@/lib/tree/services";

export const GET = withCaller(async (_request, caller) => {
  try {
    const unverifiedTrees = await getTreesAwaitingVerification(caller.id);

    return Response.json(unverifiedTrees);
  } catch (error) {
    console.error("Failed to find user unverified trees:", error);
    return Response.json([]);
  }
});
