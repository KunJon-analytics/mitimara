import { withCaller } from "@/lib/auth";
import { getTreeExactLocation } from "@/lib/queries";

export const GET = withCaller<{ params: Promise<{ treeId: string }> }>(
  async (_request, caller, { params }) => {
    const { treeId } = await params;

    if (!treeId) {
      return Response.json({ error: "Tree not found" }, { status: 404 });
    }

    const result = await getTreeExactLocation(treeId, caller.id, caller.isAdmin);

    if (result.status === "not_found") {
      return Response.json({ error: "Tree not found" }, { status: 404 });
    }
    if (result.status === "forbidden") {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    return Response.json(result.data);
  },
);
