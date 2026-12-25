import type {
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
      return {
        label: "Planter Rewarded",
        shortLabel: "Planter Paid",
        description:
          "The planter reward is settled; verifier rewards are being processed.",
        tone: "success",
      };
    case "VERIFIERS_PAID":
      return {
        label: "Verifiers Rewarded",
        shortLabel: "Verifiers Paid",
        description:
          "Planter and verifier rewards are settled in Ecosystem Points.",
        tone: "success",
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
  if (current >= end) return "ENDED";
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
    return status === "UPCOMING" ? "Starting now" : "Ended";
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
