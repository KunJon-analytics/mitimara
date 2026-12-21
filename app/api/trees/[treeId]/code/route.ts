import { withCaller } from "@/lib/auth";
import prisma from "@/lib/prisma";

export const GET = withCaller<{ params: Promise<{ treeId: string }> }>(
  async (_request, caller, { params }) => {
    const { treeId } = await params;

    if (!treeId) {
      return Response.json(null);
    }

    try {
      const treeCode = await prisma.tree.findFirst({
        where: {
          id: treeId,
          planterId: caller.id,
          archivedAt: null,
        },
        select: { code: true },
      });

      return Response.json(treeCode);
    } catch (error) {
      console.error("Failed to get tree code:", error);
      return Response.json(null);
    }
  },
);
