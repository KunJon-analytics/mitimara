import type {
  MilestoneStage,
  MilestoneStatus,
  PointsExchangeStatus,
  TreeRecommendationStatus,
  TreeStatus,
} from "@/generated/prisma/enums";

export type StatusTone =
  | "success"
  | "warning"
  | "destructive"
  | "info"
  | "neutral";

export type StatusMeta = {
  label: string;
  tone: StatusTone;
  description: string;
};

export type TreeStageMeta = StatusMeta & {
  shortLabel: string;
};

export function getTreeStageMeta(
  status: TreeStatus,
  isAuthentic?: boolean,
): TreeStageMeta {
  switch (status) {
    case "PLANTED":
      return {
        label: "Needs Tree Evidence",
        shortLabel: "Tree Evidence",
        description:
          "Add Tree Evidence so this Tree can enter Tree Verification.",
        tone: "warning",
      };
    case "LISTED":
      return {
        label: "Awaiting Verification",
        shortLabel: "Listed",
        description:
          "This Tree is listed and ready for nearby Users to submit Tree Verification.",
        tone: "warning",
      };
    case "VERIFYING":
      return {
        label: "Verification In Progress",
        shortLabel: "Verifying",
        description:
          "Tree Verification is underway; assessments count toward the Verification Quorum.",
        tone: "info",
      };
    case "VERIFIED":
      return {
        label: "Quorum Reached",
        shortLabel: "Quorum Reached",
        description:
          "This Tree reached its Verification Quorum and is awaiting reward settlement.",
        tone: "success",
      };
    case "PLANTERS_PAID":
      // Legacy/deprecated status retained for historical rows.
      return {
        label: "Planter Rewarded",
        shortLabel: "Planter Paid",
        description:
          "The planter reward is settled; verifier rewards are being processed.",
        tone: "success",
      };
    case "VERIFIERS_PAID":
      // Legacy/deprecated status retained for historical rows.
      return {
        label: "Verifiers Rewarded",
        shortLabel: "Verifiers Paid",
        description: "Planter and verifier rewards are settled.",
        tone: "success",
      };
    case "ESTABLISHED":
      return {
        label: "Established",
        shortLabel: "Established",
        description:
          "This Tree passed Planting verification and is progressing through survival milestones.",
        tone: "success",
      };
    case "FLAGGED":
      return {
        label: "Flagged",
        shortLabel: "Flagged",
        description: "This Tree is under review after a Tree Report.",
        tone: "destructive",
      };
    case "MATURED":
      if (isAuthentic === true) {
        return {
          label: "Verified Authentic",
          shortLabel: "Authentic",
          description: "Tree Verification confirmed this Tree as authentic.",
          tone: "success",
        };
      }
      if (isAuthentic === false) {
        return {
          label: "Marked Fake",
          shortLabel: "Fake",
          description: "Tree Verification marked this Tree as fake.",
          tone: "destructive",
        };
      }
      return {
        label: "Matured",
        shortLabel: "Matured",
        description:
          "This Tree has completed the Tree Verification lifecycle.",
        tone: "neutral",
      };
    default:
      return {
        label: "Unknown Status",
        shortLabel: "Unknown",
        description: "This Tree status is not recognized.",
        tone: "neutral",
      };
  }
}

export function getVerificationBadgeTone(badge: string | null): StatusTone {
  if (!badge) {
    return "neutral";
  }
  if (badge.endsWith("Failed")) {
    return "destructive";
  }
  if (badge.endsWith("Missed")) {
    return "warning";
  }
  if (
    badge === "Planted" ||
    badge === "Legacy Verified" ||
    badge.endsWith("Proven")
  ) {
    return "success";
  }
  return "neutral";
}

export const MILESTONE_STAGE_LABELS: Readonly<
  Record<MilestoneStage, string>
> = Object.freeze({
  PLANTING: "Planting",
  SURVIVAL_90D: "90-Day Survival",
  SURVIVAL_365D: "1-Year Survival",
});

export function getMilestoneStatusMeta(
  status: MilestoneStatus,
): StatusMeta {
  switch (status) {
    case "AWAITING_EVIDENCE":
      return {
        label: "Awaiting Evidence",
        tone: "warning",
        description: "Waiting for the planter to add a fresh photo for this check.",
      };
    case "AI_SCREENING":
      return {
        label: "AI Screening",
        tone: "info",
        description: "We are checking the photo to make sure it shows a real tree.",
      };
    case "AI_PENDING_RETRY":
      return {
        label: "AI Check Retrying",
        tone: "warning",
        description:
          "The automatic photo check is temporarily unavailable and will retry automatically.",
      };
    case "AI_REJECTED":
      return {
        label: "AI Rejected",
        tone: "destructive",
        description:
          "The photo did not pass the automatic check. Re-upload it for free, or use 1 Policing Point to ask for a second look.",
      };
    case "OPEN_LOCAL":
      return {
        label: "Open for Local Verification",
        tone: "info",
        description:
          "Neighbors within 50 m (up to 100 m with lower GPS accuracy) can check this tree in person and add a fresh photo.",
      };
    case "OPEN_JURY":
      return {
        label: "Steward Jury",
        tone: "info",
        description:
          "Trusted community reviewers are checking this case on their own.",
      };
    case "VERIFIED_AUTHENTIC":
      return {
        label: "Verified Authentic",
        tone: "success",
        description: "This check passed and the tree is confirmed at this stage.",
      };
    case "VERIFIED_FAKE":
      return {
        label: "Marked Fake",
        tone: "destructive",
        description: "This check was rejected as fake.",
      };
    case "EXPIRED_DEAD":
      return {
        label: "Expired Dead",
        tone: "neutral",
        description: "The check-in window closed before a photo was added.",
      };
    case "EXPIRED_UNRESOLVED":
      return {
        label: "Expired Unresolved",
        tone: "neutral",
        description: "The review window closed before enough reviewers answered.",
      };
    default:
      return {
        label: String(status),
        tone: "neutral",
        description: "This milestone status is not recognized.",
      };
  }
}

export type LocalBountyStatus = "DRAFT" | "UPCOMING" | "LIVE" | "ENDED";

export type LocalBountyStatusInput = {
  startDate: Date | string;
  endDate: Date | string;
  paymentId: string | null;
};

export type LocalBountyStatusMeta = StatusMeta & {
  status: LocalBountyStatus;
};

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

const LOCAL_BOUNTY_STATUS_META: Record<
  LocalBountyStatus,
  Omit<LocalBountyStatusMeta, "status">
> = {
  DRAFT: {
    label: "Draft",
    tone: "neutral",
    description: "Deposit Pi to activate this Local Bounty.",
  },
  UPCOMING: {
    label: "Upcoming",
    tone: "info",
    description: "This Local Bounty opens soon.",
  },
  LIVE: {
    label: "Live",
    tone: "success",
    description:
      "This Local Bounty is open for Tree planting and Tree Verification.",
  },
  ENDED: {
    label: "Ended",
    tone: "neutral",
    description: "This Local Bounty has ended.",
  },
};

export function isActiveSupporter(
  supporterUntil: Date | string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (supporterUntil === null || supporterUntil === undefined) {
    return false;
  }
  const timestamp =
    supporterUntil instanceof Date
      ? supporterUntil.getTime()
      : new Date(supporterUntil).getTime();
  if (!Number.isFinite(timestamp)) {
    return false;
  }
  return timestamp > now.getTime();
}

function toTimestamp(value: Date | string): number {
  return (value instanceof Date ? value : new Date(value)).getTime();
}

function formatRemaining(ms: number): string {
  if (ms >= MS_PER_DAY) return `${Math.ceil(ms / MS_PER_DAY)}d`;
  if (ms >= MS_PER_HOUR) return `${Math.ceil(ms / MS_PER_HOUR)}h`;
  return `${Math.max(1, Math.ceil(ms / MS_PER_MINUTE))}m`;
}

export function getLocalBountyStatus(
  bounty: LocalBountyStatusInput,
  now: Date = new Date(),
): LocalBountyStatus {
  if (!bounty.paymentId) return "DRAFT";

  const start = toTimestamp(bounty.startDate);
  const end = toTimestamp(bounty.endDate);
  const current = now.getTime();

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    !Number.isFinite(current)
  ) {
    return "ENDED";
  }

  if (current < start) return "UPCOMING";
  if (current > end) return "ENDED";
  return "LIVE";
}

export function getLocalBountyCountdown(
  bounty: LocalBountyStatusInput,
  now: Date = new Date(),
): string {
  const status = getLocalBountyStatus(bounty, now);

  if (status === "DRAFT") return "Awaiting deposit";
  if (status === "ENDED") return "Ended";

  const target = toTimestamp(
    status === "UPCOMING" ? bounty.startDate : bounty.endDate,
  );
  const remaining = Math.max(0, target - now.getTime());

  if (!Number.isFinite(remaining) || remaining <= 0) {
    return status === "UPCOMING" ? "Starting now" : "Ending now";
  }

  const formatted = formatRemaining(remaining);
  return status === "UPCOMING"
    ? `Starts in ${formatted}`
    : `${formatted} left`;
}

export function getLocalBountyStatusMeta(
  bounty: LocalBountyStatusInput,
  now: Date = new Date(),
): LocalBountyStatusMeta {
  const status = getLocalBountyStatus(bounty, now);
  return { status, ...LOCAL_BOUNTY_STATUS_META[status] };
}

export function formatDistanceKm(
  km: number | null | undefined,
): string | null {
  if (typeof km !== "number" || !Number.isFinite(km) || km < 0) {
    return null;
  }

  return `${km.toFixed(2)} km`;
}

export function getExchangeStatusMeta(
  status: PointsExchangeStatus,
): StatusMeta {
  switch (status) {
    case "INITIATED":
      return {
        label: "Initiated",
        tone: "neutral",
        description: "Your Points Exchange request is awaiting verification.",
      };
    case "VERIFIED":
      return {
        label: "Verified",
        tone: "info",
        description:
          "Your Points Exchange is verified and awaiting Pi Payment creation.",
      };
    case "PAYMENT_CREATED":
      return {
        label: "Pi Payment Created",
        tone: "success",
        description:
          "A Pi Payment has been created for this Points Exchange; Payment Settlement confirms completion.",
      };
    case "DENIED":
      return {
        label: "Denied",
        tone: "destructive",
        description: "This Points Exchange request was denied.",
      };
    default:
      return {
        label: String(status),
        tone: "neutral",
        description: "This Points Exchange status is not recognized.",
      };
  }
}

const SAFE_RECOMMENDATION_FAILURE_TEXT =
  "We couldn't generate a tree recommendation right now. Please try again later.";
const RECOMMENDATION_ERROR_MAX_LENGTH = 200;
const RECOMMENDATION_ERROR_UNSAFE_PATTERNS: readonly RegExp[] = [
  /[\r\n]/,
  /https?:\/\//i,
  /[{}]/,
  /\bat\s+\S+/,
  /\b(?:Error|TypeError|ReferenceError|SyntaxError|Prisma\w*)\s*:/i,
  /\bPrisma\b/i,
  /\bP20\d{2}\b/,
  /\bstatus\s*code\b/i,
  /\b(?:401|403|429|500|502|503|504)\b/,
  /\b(?:ECONN\w*|ETIMEDOUT|ENOTFOUND)\b/i,
  /\b(?:api[_ -]?key|token|bearer|openrouter|nanogpt|unsplash|inngest)\b/i,
];

/**
 * Guards legacy/free-form Tree Recommendation error strings before rendering:
 * returns a short plain-language message, or null when the string is generic,
 * blank, or could leak stack, database, provider, or HTTP internals.
 */
export function sanitizeRecommendationErrorDisplay(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }

  if (trimmed === SAFE_RECOMMENDATION_FAILURE_TEXT) {
    return null;
  }

  if (trimmed.length > RECOMMENDATION_ERROR_MAX_LENGTH) {
    return null;
  }

  if (
    RECOMMENDATION_ERROR_UNSAFE_PATTERNS.some((pattern) => pattern.test(trimmed))
  ) {
    return null;
  }

  return trimmed;
}

export function getRecommendationStatusMeta(
  status: TreeRecommendationStatus,
): StatusMeta {
  switch (status) {
    case "PENDING":
      return {
        label: "Generating",
        tone: "info",
        description: "Your Tree Recommendation is being generated.",
      };
    case "COMPLETED":
      return {
        label: "Ready",
        tone: "success",
        description: "Your Tree Recommendation is ready to view.",
      };
    case "FAILED":
      return {
        label: "Failed",
        tone: "destructive",
        description:
          "This Tree Recommendation could not be generated. Request a new one.",
      };
    default:
      return {
        label: String(status),
        tone: "neutral",
        description: "This Tree Recommendation status is not recognized.",
      };
  }
}
