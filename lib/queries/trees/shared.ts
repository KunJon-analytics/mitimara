import type {
  TreeDetail,
  TreeMilestoneVerificationSummary,
} from "../types";

export const DEFAULT_TREES_LIMIT = 500;
export const MAX_TREES_LIMIT = 1000;

export const SETTLED_MILESTONE_STATUSES = [
  "VERIFIED_AUTHENTIC",
  "VERIFIED_FAKE",
] as const;

export function clampTreesLimit(limit?: number): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return DEFAULT_TREES_LIMIT;
  }
  return Math.min(MAX_TREES_LIMIT, Math.max(1, Math.trunc(limit)));
}

export type TreeVerificationView = TreeDetail["verifications"][number];

export function mergeTreeVerifications(tree: {
  verifications?: readonly TreeVerificationView[];
  milestones?: readonly Readonly<{
    status: string;
    verifications?: readonly TreeMilestoneVerificationSummary[];
  }>[];
}): TreeVerificationView[] {
  const seen = new Set<string>();
  const merged: TreeVerificationView[] = [];
  const add = (verification: TreeVerificationView) => {
    const username = verification.verifier.username;
    if (seen.has(username)) {
      return;
    }
    seen.add(username);
    merged.push(verification);
  };

  for (const verification of tree.verifications ?? []) {
    add(verification);
  }
  for (const milestone of tree.milestones ?? []) {
    if (
      !(SETTLED_MILESTONE_STATUSES as readonly string[]).includes(
        milestone.status,
      )
    ) {
      continue;
    }
    for (const verification of milestone.verifications ?? []) {
      add({
        id: verification.id,
        createdAt: verification.createdAt,
        rewardClaimed: verification.rewardSettled,
        verifier: { username: verification.verifier.username },
      });
    }
  }
  return merged;
}

export type TreeQueryDb = {
  tree: {
    findMany(args: unknown): Promise<unknown>;
    findUnique(args: unknown): Promise<unknown>;
    findFirst(args: unknown): Promise<unknown>;
    count?(args: unknown): Promise<unknown>;
  };
};

export const BADGE_MILESTONE_STATUSES = [
  "VERIFIED_AUTHENTIC",
  "VERIFIED_FAKE",
  "EXPIRED_DEAD",
] as const;

export const OPEN_MILESTONE_STATUSES = [
  "OPEN_LOCAL",
  "OPEN_JURY",
  "AI_SCREENING",
  "AI_PENDING_RETRY",
] as const;

export type MilestoneBadgeInput = Readonly<{
  stage: string;
  status?: string;
  legacyGrandfathered?: boolean;
}>;

type StageOutcome = "verified" | "failed" | "missed" | null;

function stageOutcome(status: string | undefined): StageOutcome {
  if (status === undefined || status === "VERIFIED_AUTHENTIC") {
    return "verified";
  }
  if (status === "VERIFIED_FAKE") {
    return "failed";
  }
  if (status === "EXPIRED_DEAD") {
    return "missed";
  }
  return null;
}

const BADGE_STAGE_PRIORITY = [
  { stage: "SURVIVAL_365D", prefix: "1-Year" },
  { stage: "SURVIVAL_90D", prefix: "90-Day" },
] as const;

function stageOutcomeFor(
  milestones: readonly MilestoneBadgeInput[],
  stage: string,
): StageOutcome {
  const outcomes = milestones
    .filter((milestone) => milestone.stage === stage)
    .map((milestone) => stageOutcome(milestone.status));
  if (outcomes.includes("verified")) {
    return "verified";
  }
  if (outcomes.includes("failed")) {
    return "failed";
  }
  if (outcomes.includes("missed")) {
    return "missed";
  }
  return null;
}

export function deriveTreeVerificationBadge(
  status: string,
  milestones: readonly MilestoneBadgeInput[] = [],
  isAuthentic = true,
): string | null {
  const verifiedMilestones = milestones.filter(
    (milestone) => stageOutcome(milestone.status) === "verified",
  );
  if (verifiedMilestones.some((milestone) => milestone.legacyGrandfathered)) {
    return "Legacy Verified";
  }

  for (const { stage, prefix } of BADGE_STAGE_PRIORITY) {
    const outcome = stageOutcomeFor(milestones, stage);
    if (outcome === "verified") {
      return `${prefix} Proven`;
    }
    if (outcome === "failed") {
      return `${prefix} Failed`;
    }
    if (outcome === "missed") {
      return `${prefix} Missed`;
    }
  }

  if (stageOutcomeFor(milestones, "PLANTING") === "verified") {
    return "Planted";
  }
  if (status === "MATURED" && isAuthentic) {
    return "Legacy Verified";
  }
  return null;
}

const PUBLIC_LISTING_OPEN_STATUSES = ["LISTED", "VERIFYING"] as const;
const PUBLIC_LISTING_SETTLED_STATUSES = ["ESTABLISHED", "MATURED"] as const;

export function buildPublicListingOrFilter() {
  return [
    { status: { in: [...PUBLIC_LISTING_OPEN_STATUSES] } },
    {
      status: { in: [...PUBLIC_LISTING_SETTLED_STATUSES] },
      isAuthentic: true,
    },
  ];
}

/** Public detail pages render every non-draft, unarchived tree. */
export function isPubliclyVisibleTree(tree: {
  status: string;
  archivedAt?: Date | null;
}): boolean {
  if (tree.archivedAt !== undefined && tree.archivedAt !== null) {
    return false;
  }
  return tree.status !== "PLANTED";
}

/** Search-indexable trees match the public listing/sitemap defaults. */
export function isPubliclyIndexableTree(tree: {
  status: string;
  isAuthentic: boolean;
}): boolean {
  if (tree.status === "LISTED" || tree.status === "VERIFYING") {
    return true;
  }
  if (tree.status === "ESTABLISHED" || tree.status === "MATURED") {
    return tree.isAuthentic === true;
  }
  return false;
}
