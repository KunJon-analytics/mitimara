import {
  getVerificationQuorum,
  MIN_POLICING_POINTS,
  treeLogicConfig,
} from "@/config/rules";

import type {
  EditableTreeStatus,
  EvidenceAuthSnapshot,
  ReportableTree,
  Reporter,
  TreeFailure,
  TreeFailureCode,
  TreeReportAuthorization,
  TreeResult,
  TreeStatus,
  VerificationUploadAuthSnapshot,
} from "../types";

export const EDITABLE_TREE_STATUSES = ["PLANTED", "LISTED"] as const;

export const VERIFIABLE_TREE_STATUSES = ["LISTED", "VERIFYING"] as const;

function isEditableTreeStatus(
  status: TreeStatus,
): status is EditableTreeStatus {
  return (EDITABLE_TREE_STATUSES as readonly TreeStatus[]).includes(status);
}

function failure(
  code: TreeFailureCode,
  status: TreeFailure["status"],
  message: string,
  retryable?: boolean,
): TreeFailure {
  return retryable === undefined
    ? { ok: false, failure: code, status, message }
    : { ok: false, failure: code, status, message, retryable };
}

export function isTreeVerificationEnded(status: TreeStatus): boolean {
  return (
    status === "VERIFIED" ||
    status === "PLANTERS_PAID" ||
    status === "VERIFIERS_PAID" ||
    status === "MATURED"
  );
}

export function matchesTreeCode(
  storedCode: string,
  submittedCode: string,
): boolean {
  const stored = storedCode.trim().toLowerCase();
  const submitted = submittedCode.trim().toLowerCase();

  if (!stored || !submitted) {
    return false;
  }

  if (submitted === stored) {
    return true;
  }

  const suffix = stored.slice(-6);
  return suffix.length === 6 && submitted === suffix;
}

export type VerificationResult =
  | { status: "complete"; result: boolean }
  | { status: "incomplete" };

export type VerificationPolicy = {
  maxVerifications?: number;
};

export function checkVerificationComplete(
  submissions: readonly boolean[],
  newSubmission: boolean,
  policy?: VerificationPolicy,
): VerificationResult {
  const maxVerifications =
    policy?.maxVerifications ?? treeLogicConfig.maxNoOfTreeVerifications;
  const cutoff = getVerificationQuorum(maxVerifications);

  const allSubmissions = [...submissions, newSubmission];
  const realCount = allSubmissions.filter(
    (submission) => submission === true,
  ).length;
  const fakeCount = allSubmissions.filter(
    (submission) => submission === false,
  ).length;

  if (realCount >= cutoff && realCount > fakeCount) {
    return { status: "complete", result: true };
  }

  if (fakeCount >= cutoff && fakeCount > realCount) {
    return { status: "complete", result: false };
  }

  return { status: "incomplete" };
}

export function getTreeEvidenceAuthorization(
  snapshot: EvidenceAuthSnapshot | null,
  callerId: string,
): TreeResult<{ treeId: string }> {
  if (!snapshot) {
    return failure("not_found", 404, "Tree not found");
  }

  if (snapshot.planterId !== callerId) {
    return failure(
      "forbidden",
      403,
      "You can only manage evidence for trees you planted",
    );
  }

  if (snapshot.archivedAt !== null) {
    return failure("tree_not_editable", 409, "Tree is not editable");
  }

  if (snapshot.status === "FLAGGED") {
    return failure(
      "tree_not_editable",
      409,
      "This tree is flagged under dispute review",
    );
  }

  if (snapshot.hasUploadableMilestone === true) {
    return { ok: true, treeId: snapshot.treeId };
  }

  if (!isEditableTreeStatus(snapshot.status)) {
    return failure("tree_not_editable", 409, "Tree is not editable");
  }

  if (snapshot.mediaCount >= treeLogicConfig.maxNoOfTreeEvidences) {
    return failure(
      "max_evidence_reached",
      409,
      "Maximum number of tree evidence items reached",
    );
  }

  return { ok: true, treeId: snapshot.treeId };
}

export function getTreeVerificationUploadAuthorization(
  snapshot: VerificationUploadAuthSnapshot | null,
  callerId: string,
): TreeResult<{ treeId: string }> {
  if (!snapshot || snapshot.archivedAt !== null) {
    return failure("not_found", 404, "Tree not found");
  }

  if (snapshot.treeStatus === "FLAGGED") {
    return failure(
      "verification_closed",
      409,
      "This tree is flagged under dispute review",
    );
  }

  if (snapshot.planterId === callerId) {
    return failure(
      "self_verification",
      403,
      "You cannot verify your own tree",
    );
  }

  if (
    snapshot.bountyCreatorId &&
    snapshot.bountyCreatorId === callerId
  ) {
    return failure(
      "forbidden",
      403,
      "Local bounty creators cannot verify trees in their own bounty",
    );
  }

  if (snapshot.callerTrustTier === "RESTRICTED") {
    return failure(
      "forbidden",
      403,
      "Restricted accounts cannot verify trees",
    );
  }

  if (!snapshot.hasOpenLocalMilestone) {
    return failure(
      "verification_closed",
      409,
      "No open local verification milestone for this tree",
    );
  }

  if (snapshot.alreadyVerifiedByCaller) {
    return failure(
      "already_verified",
      409,
      "You have already verified this milestone",
    );
  }

  return { ok: true, treeId: snapshot.treeId };
}

export function getTreeReportAuthorization(
  tree: ReportableTree | null,
  user: Reporter,
): TreeReportAuthorization {
  if (!tree) {
    return { canReport: false, reason: "Tree not found" };
  }

  if (tree.report) {
    return {
      canReport: false,
      reason: "This tree has already been reported",
    };
  }

  if (!user) {
    return { canReport: false, reason: "User not found" };
  }

  if (user.policingPoints < MIN_POLICING_POINTS) {
    return {
      canReport: false,
      reason: `You don't have enough policing points (minimum ${MIN_POLICING_POINTS} required)`,
    };
  }

  const target = tree.targetMilestone ?? null;
  if (
    target &&
    target.status !== "VERIFIED_AUTHENTIC" &&
    target.status !== "VERIFIED_FAKE"
  ) {
    return {
      canReport: false,
      reason: "Only settled milestones can be reported",
    };
  }

  const isTargetAuthentic = target
    ? target.status === "VERIFIED_AUTHENTIC"
    : tree.isAuthentic;

  if (isTargetAuthentic) {
    const isPlanter = tree.planter.id === user.id;
    const verifications = target
      ? (target.verifications ?? tree.verifications)
      : tree.verifications;
    const isVerifier = verifications.some(
      (verification) => verification.verifierId === user.id,
    );

    if (isPlanter || isVerifier) {
      return {
        canReport: false,
        reason: "You cannot report a tree you planted or verified",
      };
    }

    return { canReport: true, reason: null };
  }

  const isPlanter = tree.planter.id === user.id;

  if (!isPlanter) {
    return {
      canReport: false,
      reason: "Only the tree planter can contest a tree marked as fake",
    };
  }

  return { canReport: true, reason: null };
}

function reportDenialFailure(reason: string): TreeFailure {
  if (reason === "Tree not found") {
    return failure("not_found", 404, reason);
  }
  if (reason === "This tree has already been reported") {
    return failure("already_reported", 409, reason);
  }
  if (reason.startsWith("You don't have enough policing points")) {
    return failure("insufficient_policing_points", 400, reason);
  }
  if (reason === "Only settled milestones can be reported") {
    return failure("invalid_milestone", 400, reason);
  }
  return failure("forbidden", 403, reason);
}

export function evaluateTreeReportEligibility(
  tree:
    | (ReportableTree & {
        status?: TreeStatus;
        archivedAt?: Date | null;
        verifiedMilestoneCount?: number;
      })
    | null,
  user: Reporter,
):
  | { ok: true; kind: "outsider_report" | "planter_contest" }
  | TreeFailure {
  if (!tree) {
    return failure("not_found", 404, "Tree not found");
  }

  if (tree.archivedAt !== null && tree.archivedAt !== undefined) {
    return failure("not_found", 404, "Tree not found");
  }

  if (tree.report) {
    return failure(
      "already_reported",
      409,
      "This tree has already been reported",
    );
  }

  if (
    tree.status !== undefined &&
    tree.status !== "MATURED" &&
    tree.status !== "ESTABLISHED" &&
    tree.status !== "FLAGGED"
  ) {
    return failure("forbidden", 403, "Only matured trees can be reported");
  }

  if (
    tree.verifiedMilestoneCount !== undefined &&
    tree.verifiedMilestoneCount < 1
  ) {
    return failure(
      "forbidden",
      403,
      "Only trees with a verified milestone can be reported",
    );
  }

  const authorization = getTreeReportAuthorization(tree, user);
  if (!authorization.canReport) {
    return reportDenialFailure(authorization.reason);
  }

  const target = tree.targetMilestone ?? null;
  const isTargetAuthentic = target
    ? target.status === "VERIFIED_AUTHENTIC"
    : tree.isAuthentic;

  return {
    ok: true,
    kind: isTargetAuthentic ? "outsider_report" : "planter_contest",
  };
}
