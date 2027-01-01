import { PLANTER_ECOSYSTEM_REWARD, POLICING_REWARDS } from "@/config/rules";
import { trimTrailingSlashes } from "@/lib/shared/guards";

import type { MediaType, TreeConfig, TreeStatus } from "../types";
import { isTreeVerificationEnded } from "./lifecycle";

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
  milestoneScreen: (
    milestoneId: string,
    mediaId: string,
    attempt?: number,
  ) =>
    attempt === undefined || attempt <= 0
      ? `tree/milestone.screen:${milestoneId}:${mediaId}`
      : `tree/milestone.screen:${milestoneId}:${mediaId}:${attempt}`,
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
  tgMilestoneVerified: (milestoneId: string) =>
    `notifications/telegram.post:milestone-verified:${milestoneId}`,
  tgMilestoneRejected: (milestoneId: string) =>
    `notifications/telegram.post:milestone-rejected:${milestoneId}`,
  tgDisputePanelEscalated: (reportId: string) =>
    `notifications/telegram.post:dispute-panel-escalated:${reportId}`,
  h3CellStatsRefreshTree: (treeId: string, discriminator?: string) =>
    discriminator === undefined
      ? `h3/cell-stats.refresh:tree:${treeId}`
      : `h3/cell-stats.refresh:tree:${treeId}:${discriminator}`,
  h3CellStatsRefreshBounty: (localBountyId: string) =>
    `h3/cell-stats.refresh:bounty:${localBountyId}`,
  h3CellStatsRefreshAll: (discriminator: string) =>
    `h3/cell-stats.refresh:all:${discriminator}`,
} as const;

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

export function formatDisputePanelEscalatedNotice(
  report: Readonly<{ reportId: string }>,
  config: Pick<TreeConfig, "appUrl">,
): string {
  const baseUrl = trimTrailingSlashes(config.appUrl);
  const reportUrl = `${baseUrl}/app/reports/${report.reportId}`;

  return `
<b>⚖️ DISPUTE PANEL ESCALATED</b>

<b>Report:</b> <a href="${reportUrl}">Report #${report.reportId.slice(-6)}</a>

This dispute requires admin review.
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
