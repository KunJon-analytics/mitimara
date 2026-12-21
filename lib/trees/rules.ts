import {
  getVerificationQuorum,
  MIN_POLICING_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  treeLogicConfig,
  VERIFIER_ECOSYSTEM_REWARD,
} from "@/config/rules";

import type {
  AdminLogEntry,
  BountyRewardAdjustment,
  EditableTreeStatus,
  EvidenceAuthSnapshot,
  MediaType,
  ReportableTree,
  ReportResolutionPlan,
  ReportResolutionSnapshot,
  Reporter,
  TreeConfig,
  TreeFailure,
  TreeFailureCode,
  TreeReportAuthorization,
  TreeResult,
  TreeStatus,
  UserPointAdjustment,
  VerificationMaturityPlan,
  VerificationMaturitySnapshot,
  VerifierClaimUpdate,
} from "./types";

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

  if (snapshot.archivedAt !== null || !isEditableTreeStatus(snapshot.status)) {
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

  if (tree.isAuthentic) {
    const isPlanter = tree.planter.id === user.id;
    const isVerifier = tree.verifications.some(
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
  return failure("forbidden", 403, reason);
}

export function evaluateTreeReportEligibility(
  tree:
    | (ReportableTree & { status?: TreeStatus; archivedAt?: Date | null })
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

  if (tree.status !== undefined && tree.status !== "MATURED") {
    return failure("forbidden", 403, "Only matured trees can be reported");
  }

  const authorization = getTreeReportAuthorization(tree, user);
  if (!authorization.canReport) {
    return reportDenialFailure(authorization.reason);
  }

  return {
    ok: true,
    kind: tree.isAuthentic ? "outsider_report" : "planter_contest",
  };
}

function clampDecrement(currentPoints: number, magnitude: number): number {
  const safeCurrent = Number.isFinite(currentPoints)
    ? Math.max(0, currentPoints)
    : 0;
  if (safeCurrent <= 0 || magnitude <= 0) {
    return 0;
  }
  return -Math.min(safeCurrent, magnitude);
}

export function planVerificationMaturity(
  snapshot: VerificationMaturitySnapshot,
): VerificationMaturityPlan | null {
  const { tree } = snapshot;

  if (tree.status !== "VERIFIED") {
    return null;
  }

  const userPoints: UserPointAdjustment[] = [];
  const verifierRewards: VerifierClaimUpdate[] = [];
  const bountyRewards: BountyRewardAdjustment[] = [];

  if (tree.isAuthentic) {
    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: PLANTER_ECOSYSTEM_REWARD,
      policingDelta: 0,
    });

    if (
      tree.localBountyId !== null &&
      tree.planterBountyReward?.isClaimed !== true
    ) {
      bountyRewards.push({
        userId: tree.planterId,
        localBountyId: tree.localBountyId,
        field: "treesPlanted",
        delta: 1,
        createIfMissing: true,
      });
    }
  }

  for (const verification of snapshot.verifications) {
    const isWinner = verification.treeIsAuthentic === tree.isAuthentic;
    if (!isWinner) {
      continue;
    }

    userPoints.push({
      userId: verification.verifierId,
      ecosystemDelta: VERIFIER_ECOSYSTEM_REWARD,
      policingDelta: 0,
    });
    verifierRewards.push({
      verificationId: verification.id,
      verifierId: verification.verifierId,
      rewardClaimed: true,
    });

    if (
      tree.localBountyId !== null &&
      verification.bountyReward?.isClaimed !== true
    ) {
      bountyRewards.push({
        userId: verification.verifierId,
        localBountyId: tree.localBountyId,
        field: "treesVerified",
        delta: 1,
        createIfMissing: true,
      });
    }
  }

  return {
    treeId: tree.id,
    status: "MATURED",
    treeIsAuthentic: tree.isAuthentic,
    treeRewardClaimed: tree.isAuthentic,
    userPoints,
    verifierRewards,
    bountyRewards,
  };
}

export function planReportResolution(
  snapshot: ReportResolutionSnapshot,
  resolution: "AGREED" | "DECLINED",
  adminUsername: string,
  notes: string,
  now: Date,
): ReportResolutionPlan {
  const { report, tree } = snapshot;
  const treeWasAuthentic = tree.isAuthentic;

  const adminLog: AdminLogEntry = {
    action: `REPORT_RESOLUTION_${report.id}`,
    reason: notes,
    admin: adminUsername,
  };

  const userPoints: UserPointAdjustment[] = [];
  const verifierRewards: VerifierClaimUpdate[] = [];
  const bountyRewards: BountyRewardAdjustment[] = [];
  let treePatch: ReportResolutionPlan["treePatch"] = {};

  if (resolution === "DECLINED") {
    if (!treeWasAuthentic) {
      treePatch = { archivedAt: now };
    }
  } else if (!treeWasAuthentic) {
    // AGREED + FAKE: restore the contested tree as REAL.
    treePatch = {
      isAuthentic: true,
      archivedAt: null,
      rewardClaimed: true,
    };

    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: PLANTER_ECOSYSTEM_REWARD,
      policingDelta: MIN_POLICING_POINTS,
    });

    if (
      tree.localBountyId !== null &&
      tree.planterBountyReward?.isClaimed !== true
    ) {
      bountyRewards.push({
        userId: tree.planterId,
        localBountyId: tree.localBountyId,
        field: "treesPlanted",
        delta: 1,
        createIfMissing: true,
      });
    }

    for (const verification of snapshot.verifications) {
      if (verification.treeIsAuthentic) {
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: VERIFIER_ECOSYSTEM_REWARD,
          policingDelta: 0,
        });
        verifierRewards.push({
          verificationId: verification.id,
          verifierId: verification.verifierId,
          rewardClaimed: true,
        });

        if (
          tree.localBountyId !== null &&
          verification.bountyReward?.isClaimed !== true
        ) {
          bountyRewards.push({
            userId: verification.verifierId,
            localBountyId: tree.localBountyId,
            field: "treesVerified",
            delta: 1,
            createIfMissing: true,
          });
        }
      } else {
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: clampDecrement(
            verification.verifierPoints,
            VERIFIER_ECOSYSTEM_REWARD,
          ),
          policingDelta: 0,
        });
        verifierRewards.push({
          verificationId: verification.id,
          verifierId: verification.verifierId,
          rewardClaimed: false,
        });

        if (
          tree.localBountyId !== null &&
          verification.bountyReward !== null &&
          !verification.bountyReward.isClaimed &&
          verification.bountyReward.treesVerified !== 0
        ) {
          bountyRewards.push({
            userId: verification.verifierId,
            localBountyId: tree.localBountyId,
            field: "treesVerified",
            delta: -1,
            createIfMissing: false,
          });
        }
      }
    }
  } else {
    // AGREED + REAL: mark the tree FAKE, archive it, and reward the reporter.
    treePatch = {
      isAuthentic: false,
      archivedAt: now,
      rewardClaimed: false,
    };

    userPoints.push({
      userId: tree.planterId,
      ecosystemDelta: clampDecrement(
        tree.planterPoints,
        PLANTER_ECOSYSTEM_REWARD,
      ),
      policingDelta: 0,
    });
    userPoints.push({
      userId: report.reporterId,
      ecosystemDelta: 0,
      policingDelta: POLICING_REWARDS,
    });

    if (
      tree.localBountyId !== null &&
      tree.planterBountyReward !== null &&
      !tree.planterBountyReward.isClaimed &&
      tree.planterBountyReward.treesPlanted !== 0
    ) {
      bountyRewards.push({
        userId: tree.planterId,
        localBountyId: tree.localBountyId,
        field: "treesPlanted",
        delta: -1,
        createIfMissing: false,
      });
    }

    for (const verification of snapshot.verifications) {
      if (!verification.treeIsAuthentic) {
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: VERIFIER_ECOSYSTEM_REWARD,
          policingDelta: 0,
        });
        verifierRewards.push({
          verificationId: verification.id,
          verifierId: verification.verifierId,
          rewardClaimed: true,
        });

        if (
          tree.localBountyId !== null &&
          verification.bountyReward?.isClaimed !== true
        ) {
          bountyRewards.push({
            userId: verification.verifierId,
            localBountyId: tree.localBountyId,
            field: "treesVerified",
            delta: 1,
            createIfMissing: true,
          });
        }
      } else {
        userPoints.push({
          userId: verification.verifierId,
          ecosystemDelta: clampDecrement(
            verification.verifierPoints,
            VERIFIER_ECOSYSTEM_REWARD,
          ),
          policingDelta: 0,
        });
        verifierRewards.push({
          verificationId: verification.id,
          verifierId: verification.verifierId,
          rewardClaimed: false,
        });

        if (
          tree.localBountyId !== null &&
          verification.bountyReward !== null &&
          !verification.bountyReward.isClaimed &&
          verification.bountyReward.treesVerified !== 0
        ) {
          bountyRewards.push({
            userId: verification.verifierId,
            localBountyId: tree.localBountyId,
            field: "treesVerified",
            delta: -1,
            createIfMissing: false,
          });
        }
      }
    }
  }

  return {
    resolution,
    treeId: tree.id,
    reportPatch: {
      status: resolution,
      resolver: adminUsername,
    },
    treePatch,
    userPoints,
    verifierRewards,
    bountyRewards,
    adminLog,
  };
}

function toIsoTimestamp(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

export const buildTreeEventId = {
  treePlanted: (treeId: string) => `tree/tree.planted:${treeId}`,
  infoUpdated: (treeId: string, updatedAt: Date | string) =>
    `tree/info.updated:${treeId}:${toIsoTimestamp(updatedAt)}`,
  evidenceAdded: (evidenceId: string) =>
    `tree/evidence.added:${evidenceId}`,
  verificationAdded: (verificationId: string) =>
    `tree/verification.added:${verificationId}`,
  verificationCompleted: (treeId: string) =>
    `tree/verification.completed:${treeId}`,
  treeReported: (reportId: string) => `tree/tree.reported:${reportId}`,
  reportResolved: (reportId: string) =>
    `tree/report.resolved:${reportId}`,
  deleteCloudinary: (handle: string) =>
    `cloudinary/file.delete:${handle}`,
  deleteUploadthing: (handle: string) =>
    `uploadthing/file.delete:${handle}`,
  tgTreePlanted: (treeId: string) =>
    `notifications/telegram.post:tree-planted:${treeId}`,
  tgTreeInfoUpdated: (treeId: string, updatedAt: Date | string) =>
    `notifications/telegram.post:tree-info-updated:${treeId}:${toIsoTimestamp(updatedAt)}`,
  tgEvidenceAdded: (evidenceId: string) =>
    `notifications/telegram.post:evidence-added:${evidenceId}`,
  tgVerificationAdded: (verificationId: string) =>
    `notifications/telegram.post:verification-added:${verificationId}`,
  tgTreeMatured: (treeId: string) =>
    `notifications/telegram.post:tree-matured:${treeId}`,
  tgTreeReported: (reportId: string) =>
    `notifications/telegram.post:tree-reported:${reportId}`,
  tgReportResolved: (reportId: string) =>
    `notifications/telegram.post:report-resolved:${reportId}`,
} as const;

function trimTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

export function formatTreePlantedNotice(
  tree: Readonly<{
    planterUsername: string;
    latitude: number;
    longitude: number;
  }>,
  config: Pick<TreeConfig, "siteName">,
): string {
  const latitude = tree.latitude.toFixed(6);
  const longitude = tree.longitude.toFixed(6);

  return `<b>🌳 New Tree Planted!</b>
    
Planted by <b>${tree.planterUsername}</b>!
Coordinates:  <b>${latitude}, ${longitude}</b>!

Thank you for contributing to a greener planet with ${config.siteName}!
`;
}

export function formatTreeInfoUpdatedNotice(
  tree: Readonly<{
    planterUsername: string;
    additionalInfo: string | null;
  }>,
  config: Pick<TreeConfig, "siteName">,
): string {
  return `<b>Tree Information Updated!</b>
    
🌳 Tree updated by <b>${tree.planterUsername}</b>.

New Information: <b>${tree.additionalInfo || ""}</b>

Thank you for keeping our records accurate and contributing to a greener planet with ${
    config.siteName
  }!

`;
}

export function formatEvidenceAddedNotice(
  evidence: Readonly<{
    type: MediaType;
    url: string;
    planterUsername: string | null;
  }>,
  config: Pick<TreeConfig, "siteName">,
): string {
  return `<b>New Media Evidence Added!</b>

A new tree <b>${evidence.type.toLowerCase()}</b> has been added by ${
    evidence.planterUsername || "the planter"
  }.
<a href='${evidence.url}'>View Evidence</a>

Thank you for contributing to a greener planet with ${config.siteName}!
`;
}

export function formatVerificationAddedNotice(
  verification: Readonly<{
    verifierUsername: string;
    verificationIsAuthentic: boolean;
    treeStatus: TreeStatus;
    treeIsAuthentic: boolean;
    additionalInfo: string | null;
  }>,
  config: Pick<TreeConfig, "siteName">,
): string {
  const verifEnded = isTreeVerificationEnded(verification.treeStatus);
  const finalAuthenticity = !verifEnded
    ? "N/A"
    : verification.treeIsAuthentic
      ? "REAL"
      : "FAKE";

  return `<b>🌳 New Tree Verification Submitted!</b>

Verifier Username: <b>${verification.verifierUsername}</b>
Tree Authenticity Submitted: <b>${
    verification.verificationIsAuthentic ? "REAL" : "FAKE"
  }</b>
Final Tree Authenticity: <b>${finalAuthenticity}</b>
    
Additional Information: <b>${verification.additionalInfo || ""}</b>

Thank you for contributing to the verification process and helping us maintain accurate records with ${
    config.siteName
  }!

`;
}

export function formatTreeMaturedNotice(
  tree: Readonly<{
    treeId: string;
    isAuthentic: boolean;
    mediaEvidence: readonly Readonly<{
      url: string;
      type: MediaType;
    }>[];
  }>,
  config: Pick<TreeConfig, "appUrl" | "siteName">,
): string {
  const baseUrl = trimTrailingSlashes(config.appUrl);
  const treeUrl = `${baseUrl}/app/tree/${tree.treeId}`;
  const reportTreeUrl = `${baseUrl}/app/tree/${tree.treeId}/report`;
  const finalAuthenticity = tree.isAuthentic ? "REAL" : "FAKE";

  let policingMessage = "";

  if (finalAuthenticity === "REAL") {
    policingMessage = policingMessage.concat(`\n\n`);
    policingMessage = policingMessage.concat(`View all Tree Evidence: \n`);
    const evidences = tree.mediaEvidence.map((media, index) => {
      return `<a href='${media.url}'>Evidence ${index + 1}</a>`;
    });
    policingMessage = policingMessage.concat(
      "- ",
      evidences.join(" "),
      `\n`,
    );
    policingMessage = policingMessage.concat(
      `- Concerned about the verification process? <a href='${reportTreeUrl}'>Report This Tree</a>`,
    );
  }

  return `<b>Tree Verification Complete</b> 🌳

A tree has been <a href='${treeUrl}'>completely verified</a> on ${config.siteName}.
<b>Status:</b> <i>${finalAuthenticity}</i>${policingMessage}

If eligible, planter and verifiers are <b>paid</b>.
`;
}

export function formatTreeReportedNotice(
  report: Readonly<{
    reportId: string;
    treeId: string;
    report: string;
    reporterUsername: string;
    treeIsAuthentic: boolean;
  }>,
  config: Pick<TreeConfig, "appUrl">,
): string {
  const baseUrl = trimTrailingSlashes(config.appUrl);
  const treeUrl = `${baseUrl}/app/tree/${report.treeId}`;
  const reportUrl = `${baseUrl}/app/reports/${report.reportId}`;
  const snippet =
    report.report.length > 100
      ? report.report.substring(0, 100) + "..."
      : report.report;

  return `
    <b>🚨 NEW TREE REPORT</b>
    
    <b>Tree:</b> <a href="${treeUrl}">Tree #${report.treeId.slice(-6)}</a>
    
    <b>Type:</b> ${
      !report.treeIsAuthentic
        ? "⚠️ Contesting tree marked as FAKE"
        : "❌ Reporting tree marked as REAL"
    }
    
    <b>Reporter:</b> ${report.reporterUsername}
    
    <b>Report Snippet:</b>
    <i>${snippet}</i>
    
    <b><a href="${reportUrl}">👉 REVIEW THIS REPORT</a></b>
    `;
}

export function formatReportResolvedNotice(
  report: Readonly<{
    reportId: string;
    treeId: string;
    resolution: "AGREED" | "DECLINED";
    resolver: string;
    notes: string;
    treeWasAuthentic: boolean;
  }>,
  config: Pick<TreeConfig, "appUrl">,
): string {
  const baseUrl = trimTrailingSlashes(config.appUrl);
  const reportUrl = `${baseUrl}/app/reports/${report.reportId}`;
  const treeUrl = `${baseUrl}/app/tree/${report.treeId}`;
  const notesSnippet =
    report.notes.length > 100
      ? report.notes.substring(0, 100) + "..."
      : report.notes;
  const planterRewards = PLANTER_ECOSYSTEM_REWARD;

  let emoji: string;
  let impactText: string;

  if (report.resolution === "AGREED") {
    if (report.treeWasAuthentic) {
      emoji = "❌";
      impactText = `Tree marked as FAKE. Reporter +${POLICING_REWARDS} policing points. Planter -${planterRewards.toFixed(
        2,
      )} points. Verifiers adjusted.`;
    } else {
      emoji = "✅";
      impactText = `Tree restored as REAL. Planter +${planterRewards.toFixed(
        2,
      )} points. Verifiers adjusted.`;
    }
  } else if (report.treeWasAuthentic) {
    emoji = "✅";
    impactText = "Tree remains REAL. No point changes.";
  } else {
    emoji = "🗑️";
    impactText = "Fake tree archived. No point changes.";
  }

  return `
<b>${emoji} REPORT RESOLUTION</b>

<b>Report:</b> <a href="${reportUrl}">Report #${report.reportId.slice(-6)}</a>
<b>Tree:</b> <a href="${treeUrl}">Tree #${report.treeId.slice(-6)}</a>

<b>Resolution:</b> ${report.resolution}
<b>Resolved by:</b> ${report.resolver}

<b>Impact:</b> ${impactText}

<b>Notes:</b>
<i>${notesSnippet}</i>
`;
}
