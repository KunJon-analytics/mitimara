import type * as $Enums from "@/generated/prisma/enums";
import {
  getVerificationBadgeTone,
  type StatusTone,
  type TreeStageMeta,
} from "@/lib/app/status-mappers";

export type TreeInfoBadgeIcon = "alert" | "x-circle" | "badge-check" | "leaf";

export type TreeInfoBadge = {
  label: string;
  tone: StatusTone;
  icon: TreeInfoBadgeIcon;
};

export function resolveTreeInfoBadge(input: {
  treeStatus: $Enums.TreeStatus;
  stageMeta: Pick<TreeStageMeta, "label" | "tone">;
  verificationBadge?: string | null;
}): TreeInfoBadge {
  if (input.treeStatus === "FLAGGED") {
    return {
      label: input.stageMeta.label,
      tone: input.stageMeta.tone,
      icon: "alert",
    };
  }

  if (!input.verificationBadge) {
    return {
      label: input.stageMeta.label,
      tone: input.stageMeta.tone,
      icon: "leaf",
    };
  }

  const tone = getVerificationBadgeTone(input.verificationBadge);
  return {
    label: input.verificationBadge,
    tone,
    icon:
      tone === "destructive"
        ? "x-circle"
        : tone === "warning"
          ? "alert"
          : "badge-check",
  };
}

type MilestoneStatusLike = Readonly<{ status: string }>;

export type PlanterReportLinkAction =
  | "view_report"
  | "contest_verdict"
  | "report_tree"
  | null;

export function getPlanterReportLinkAction(input: {
  treeStage: $Enums.TreeStatus;
  report: { id: string } | null;
  isAuthentic: boolean;
  planterId: string;
  milestones?: readonly MilestoneStatusLike[];
  isLoggedIn: boolean;
  userId?: string | null;
  username?: string | null;
  verifierUsernames?: readonly string[];
}): PlanterReportLinkAction {
  if (
    input.treeStage !== "MATURED" &&
    input.treeStage !== "ESTABLISHED" &&
    input.treeStage !== "FLAGGED"
  ) {
    return null;
  }

  if (input.report) {
    return "view_report";
  }

  if (input.treeStage === "FLAGGED") {
    return null;
  }

  const milestones = input.milestones ?? [];
  const hasFakeMilestone = milestones.some(
    (milestone) => milestone.status === "VERIFIED_FAKE",
  );
  const hasAuthenticMilestone = milestones.some(
    (milestone) => milestone.status === "VERIFIED_AUTHENTIC",
  );
  const isPlanter =
    input.isLoggedIn &&
    input.userId !== null &&
    input.userId !== undefined &&
    input.userId === input.planterId;
  const isOutsider =
    input.isLoggedIn &&
    input.userId !== null &&
    input.userId !== undefined &&
    input.userId !== input.planterId &&
    !(input.verifierUsernames ?? []).includes(input.username ?? "");

  if (isPlanter && (!input.isAuthentic || hasFakeMilestone)) {
    return "contest_verdict";
  }

  if (isOutsider && (input.isAuthentic || hasAuthenticMilestone)) {
    return "report_tree";
  }

  return null;
}
