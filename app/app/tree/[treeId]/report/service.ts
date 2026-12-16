import { prisma } from "@/lib/prisma";

export async function getTreeForReport(treeId: string) {
  try {
    return prisma.tree.findUnique({
      where: { id: treeId, status: "MATURED", archivedAt: null },
      select: {
        id: true,
        isAuthentic: true,
        createdAt: true,
        latitude: true,
        longitude: true,
        planter: {
          select: {
            id: true,
            username: true,
          },
        },
        verifications: {
          select: {
            verifierId: true,
          },
        },
        report: { select: { id: true } },
      },
    });
  } catch (error) {
    console.error("Error fetching tree for report:", error);
    return null;
  }
}

export type TreeForReport = Awaited<ReturnType<typeof getTreeForReport>>;
