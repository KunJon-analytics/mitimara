import type { StatusTone } from "@/lib/app/status-mappers";
import {
  getTreeStageMeta,
  getVerificationBadgeTone,
} from "@/lib/app/status-mappers";
import type { UnverifiedTreeSummary } from "@/lib/queries/types";

type MyTreeBadgeInput = Pick<
  UnverifiedTreeSummary,
  | "status"
  | "isAuthentic"
  | "failedMilestoneStage"
  | "failedMilestoneStatus"
>;

type MyTreeBucketInput = Pick<
  UnverifiedTreeSummary,
  "status" | "isAuthentic" | "failedMilestoneStatus"
>;

export type MyTreeBadge = {
  label: string;
  tone: StatusTone;
};

export function getMyTreeFailedMilestoneBadge(
  tree: MyTreeBadgeInput,
): MyTreeBadge | null {
  const prefix =
    tree.failedMilestoneStage === "SURVIVAL_365D"
      ? "1-Year"
      : tree.failedMilestoneStage === "SURVIVAL_90D"
        ? "90-Day"
        : null;
  if (!prefix) {
    return null;
  }
  const outcome =
    tree.failedMilestoneStatus === "EXPIRED_DEAD" ? "Missed" : "Failed";
  const label = `${prefix} ${outcome}`;
  return { label, tone: getVerificationBadgeTone(label) };
}

export function getMyTreeBadge(tree: MyTreeBadgeInput): MyTreeBadge {
  const failedBadge = getMyTreeFailedMilestoneBadge(tree);
  if (failedBadge) {
    return failedBadge;
  }
  const stageMeta = getTreeStageMeta(
    tree.status,
    tree.status === "MATURED" ? tree.isAuthentic : undefined,
  );
  return { label: stageMeta.label, tone: stageMeta.tone };
}

export function isMarkedFakeTree(tree: MyTreeBucketInput): boolean {
  return (
    (tree.status === "MATURED" && tree.isAuthentic !== true) ||
    tree.failedMilestoneStatus === "VERIFIED_FAKE"
  );
}

export function bucketMyTrees<T extends MyTreeBucketInput>(
  trees: readonly T[],
): { needsActionTrees: T[]; markedFakeTrees: T[] } {
  const markedFakeTrees: T[] = [];
  const needsActionTrees: T[] = [];
  for (const tree of trees) {
    if (isMarkedFakeTree(tree)) {
      markedFakeTrees.push(tree);
    } else {
      needsActionTrees.push(tree);
    }
  }
  return { needsActionTrees, markedFakeTrees };
}
