import type * as $Enums from "@/generated/prisma/enums";
import {
  getVerificationBadgeTone,
  type StatusTone,
  type TreeStageMeta,
} from "@/lib/app/status-mappers";

const HOUR_MS = 60 * 60 * 1000;

type DateLike = Date | string | null | undefined;

function parseDateLike(value: DateLike): Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export type FreeReuploadState = Readonly<{
  canFreeReupload: boolean;
  windowClosed: boolean;
  graceEndsAt: Date | null;
  effectiveEndsAt: Date | null;
}>;

export function resolveFreeReuploadState(input: {
  isPlanter: boolean;
  isFlagged: boolean;
  status: string;
  aiReuploadUsed: boolean;
  rejectedAt: DateLike;
  updatedAt: DateLike;
  windowClosesAt: DateLike;
  nowMs: number;
  aiRejectGraceHours: number;
}): FreeReuploadState {
  const closesAt = parseDateLike(input.windowClosesAt);
  const windowClosed =
    closesAt !== null &&
    Number.isFinite(input.nowMs) &&
    input.nowMs > closesAt.getTime();
  const graceAnchor =
    parseDateLike(input.rejectedAt) ?? parseDateLike(input.updatedAt);
  const graceEndsAt =
    graceAnchor !== null
      ? new Date(
          graceAnchor.getTime() + input.aiRejectGraceHours * HOUR_MS,
        )
      : null;
  const effectiveEndsAt =
    closesAt && graceEndsAt
      ? new Date(Math.min(closesAt.getTime(), graceEndsAt.getTime()))
      : graceEndsAt;
  const canFreeReupload =
    input.isPlanter &&
    !input.isFlagged &&
    input.status === "AI_REJECTED" &&
    !input.aiReuploadUsed &&
    !windowClosed &&
    graceEndsAt !== null &&
    Number.isFinite(input.nowMs) &&
    input.nowMs < graceEndsAt.getTime();
  return { canFreeReupload, windowClosed, graceEndsAt, effectiveEndsAt };
}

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
