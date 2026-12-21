import { MIN_POLICING_POINTS } from "@/config/rules";

export type ReportableTree = {
  isAuthentic: boolean;
  planter: { id: string };
  verifications: readonly { verifierId: string }[];
  report: { id: string } | null;
} | null;

export type Reporter = {
  id: string;
  policingPoints: number;
} | null;

export type TreeReportAuthorization =
  | { canReport: true; reason: null }
  | { canReport: false; reason: string };

export const getTreeReportAuthorization = (
  tree: ReportableTree,
  user: Reporter,
): TreeReportAuthorization => {
  if (!tree) {
    return { canReport: false, reason: "Tree not found" };
  }

  // Check if the tree has already been reported
  if (tree.report) {
    return {
      canReport: false,
      reason: "This tree has already been reported",
    };
  }

  if (!user) {
    return { canReport: false, reason: "User not found" };
  }

  // Check if the user has enough policing points
  if (user.policingPoints < MIN_POLICING_POINTS) {
    return {
      canReport: false,
      reason: `You don't have enough policing points (minimum ${MIN_POLICING_POINTS} required)`,
    };
  }

  // For real trees (user wants to report as fake)
  if (tree.isAuthentic) {
    // Check if the user is the planter or a verifier
    const isPlanter = tree.planter.id === user.id;
    const isVerifier = tree.verifications.some((v) => v.verifierId === user.id);

    if (isPlanter || isVerifier) {
      return {
        canReport: false,
        reason: "You cannot report a tree you planted or verified",
      };
    }

    return { canReport: true, reason: null };
  }
  // For fake trees (planter wants to contest)
  else {
    // Only the planter can contest a fake tree
    const isPlanter = tree.planter.id === user.id;

    if (!isPlanter) {
      return {
        canReport: false,
        reason: "Only the tree planter can contest a tree marked as fake",
      };
    }

    return { canReport: true, reason: null };
  }
};
