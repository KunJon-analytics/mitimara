import { withCaller } from "@/lib/auth";
import { getCompletedTreeRecommendation } from "@/lib/queries";

export const GET = withCaller<{ params: Promise<{ id: string }> }>(
  async (_request, caller, { params }) => {
    const { id } = await params;
    const trimmedId = id.trim();

    if (trimmedId.length === 0) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    const tree = await getCompletedTreeRecommendation(trimmedId);

    if (!tree || (tree.userId !== caller.id && !caller.isAdmin)) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    const { userId, ...publicTree } = tree;
    void userId;

    return Response.json(publicTree);
  },
);
