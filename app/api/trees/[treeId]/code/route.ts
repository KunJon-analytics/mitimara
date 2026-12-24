import { withCaller } from "@/lib/auth";
import { getTreeCode } from "@/lib/queries";

export const GET = withCaller<{ params: Promise<{ treeId: string }> }>(
  async (_request, caller, { params }) => {
    const { treeId } = await params;

    if (!treeId) {
      return Response.json(null);
    }

    const treeCode = await getTreeCode(treeId, caller.id);
    return Response.json(treeCode);
  },
);
