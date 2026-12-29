import type { AdminUserSummary, ReportDetails } from "./types";

type ReportsQueryDb = {
  treeReport: {
    findUnique(args: unknown): Promise<unknown>;
  };
  user: {
    findUnique(args: unknown): Promise<unknown>;
  };
};

export async function queryReportDetails(
  db: ReportsQueryDb,
  reportId: string,
): Promise<ReportDetails | null> {
  try {
    return (await db.treeReport.findUnique({
      where: { id: reportId },
      select: {
        status: true,
        resolver: true,
        report: true,
        id: true,
        createdAt: true,
        updatedAt: true,
        milestone: {
          select: {
            id: true,
            stage: true,
            status: true,
          },
        },
        tree: {
          select: {
            isAuthentic: true,
            id: true,
            createdAt: true,
            planter: {
              select: {
                id: true,
                username: true,
              },
            },
            verifications: {
              select: {
                verifier: {
                  select: {
                    id: true,
                    username: true,
                  },
                },
              },
            },
          },
        },
        reporter: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    })) as ReportDetails | null;
  } catch (error) {
    console.error("Error fetching report details:", error);
    return null;
  }
}

export async function queryUserForAdmin(
  db: ReportsQueryDb,
  userId: string,
): Promise<AdminUserSummary | null> {
  try {
    return (await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        points: true,
        policingPoints: true,
        isActive: true,
      },
    })) as AdminUserSummary | null;
  } catch (error) {
    console.error("Error fetching user for admin:", error);
    return null;
  }
}
