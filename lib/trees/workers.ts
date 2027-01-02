import { climateZoneFallback } from "@/lib/ai/rules";
import { verificationV2Config } from "@/config/rules";
import {
  HIGH_RISK_JURY_WARNINGS,
  type CaptureWarningCode,
} from "@/lib/media/types";
import {
  buildDisputeResolvedNotice,
  buildSurvivalReminderNotice,
  buildSurvivalWindowOpenNotice,
  buildUserNotifyEventId,
} from "@/lib/notifications/triggers";

import {
  buildTreeEventId,
  formatEvidenceAddedNotice,
  formatReportResolvedNotice,
  formatTreeInfoUpdatedNotice,
  formatTreeMaturedNotice,
  formatTreePlantedNotice,
  formatTreeReportedNotice,
  formatVerificationAddedNotice,
} from "./rules";
import type {
  DetectCollusionRingsResult,
  ExpireAiRejectedResult,
  ExpireStaleJuryResult,
  EscalateUnverifiedResult,
  MilestoneScreenApplyResult,
  OpenSurvivalWindowsResult,
  ReportResolvedEventData,
  TreeDeps,
  TreeEvent,
  TreeReportedEventData,
  TreeStepPort,
  TreeWorkers,
} from "./types";

const VISION_ERROR_SUMMARY =
  "AI vision screening is temporarily unavailable; queued for retry.";

/**
 * Deterministic step ids. Every id is keyed by a stable entity id (treeId,
 * evidenceId, verificationId, reportId) — never by list index or wall-clock
 * time — so a replayed run memoizes onto the same steps.
 */
export const treeStepId = {
  verificationCompleted: {
    settle: (treeId: string) => `verification-completed.settle:${treeId}`,
    notice: (treeId: string) => `verification-completed.emit-notice:${treeId}`,
  },
  archiveOutdated: "archive-outdated.archive",
  archiveOutdatedRefreshH3Stats: "archive-outdated.refresh-h3-stats",
  treePlanted: {
    load: (treeId: string) => `tree-planted.load:${treeId}`,
    notice: (treeId: string) => `tree-planted.emit-notice:${treeId}`,
  },
  treeInfoUpdated: {
    load: (treeId: string) => `tree-info-updated.load:${treeId}`,
    notice: (treeId: string) => `tree-info-updated.emit-notice:${treeId}`,
  },
  evidenceAdded: {
    load: (evidenceId: string) => `evidence-added.load:${evidenceId}`,
    notice: (evidenceId: string) => `evidence-added.emit-notice:${evidenceId}`,
  },
  verificationAdded: {
    load: (verificationId: string) =>
      `verification-added.load:${verificationId}`,
    verificationCompleted: (treeId: string) =>
      `verification-added.emit-completed:${treeId}`,
    notice: (verificationId: string) =>
      `verification-added.emit-notice:${verificationId}`,
  },
  treeReported: {
    load: (treeId: string) => `tree-reported.load:${treeId}`,
    notice: (reportId: string) => `tree-reported.emit-notice:${reportId}`,
  },
  reportResolved: {
    load: (reportId: string) => `report-resolved.load:${reportId}`,
    notice: (reportId: string) => `report-resolved.emit-notice:${reportId}`,
    notify: (reportId: string) => `report-resolved.emit-user-notify:${reportId}`,
  },
  screenMilestone: {
    load: (milestoneId: string, mediaId?: string, attempt = 0) =>
      `screen-milestone.load:${milestoneId}:${mediaId ?? "none"}:${attempt}`,
    screen: (milestoneId: string, mediaId?: string, attempt = 0) =>
      `screen-milestone.screen:${milestoneId}:${mediaId ?? "none"}:${attempt}`,
    apply: (milestoneId: string, mediaId?: string, attempt = 0) =>
      `screen-milestone.apply:${milestoneId}:${mediaId ?? "none"}:${attempt}`,
    refreshH3Stats: (milestoneId: string, mediaId?: string, attempt = 0) =>
      `screen-milestone.refresh-h3-stats:${milestoneId}:${mediaId ?? "none"}:${attempt}`,
    retrySleep: (milestoneId: string, mediaId?: string, attempt = 0) =>
      `screen-milestone.retry-sleep:${milestoneId}:${mediaId ?? "none"}:${attempt}`,
    retryEmit: (milestoneId: string, mediaId?: string, attempt = 0) =>
      `screen-milestone.retry-emit:${milestoneId}:${mediaId ?? "none"}:${attempt}`,
  },
  retryAiScreening: "retry-ai-screening.run",
  retryAiScreeningItem: (milestoneId: string, attempt: number) =>
    `retry-ai-screening.emit:${milestoneId}:${attempt}`,
  retryAiScreeningBatch: "retry-ai-screening.emit-batch",
  escalateUnverified: "escalate-unverified-milestones.run",
  escalateUnverifiedRefreshH3Stats:
    "escalate-unverified-milestones.refresh-h3-stats",
  openSurvivalWindows: "open-survival-windows.run",
  openSurvivalWindowsNotifyOpen: "open-survival-windows.notify-open",
  openSurvivalWindowsNotifyReminders: "open-survival-windows.notify-reminders",
  openSurvivalWindowsRefreshH3Stats: "open-survival-windows.refresh-h3-stats",
  expireStaleJuryAssignments: "expire-stale-jury-assignments.run",
  expireAiRejected: "expire-ai-rejected.run",
  expireAiRejectedNotify: "expire-ai-rejected.notify-adoption-bonus",
  expireAiRejectedRefreshH3Stats: "expire-ai-rejected.refresh-h3-stats",
  escalateTimedOutDisputes: "escalate-timed-out-disputes.run",
  detectCollusionRings: "detect-collusion-rings.run",
} as const;

export function createTreeWorkers(deps: TreeDeps): TreeWorkers {
  const { stores, config, now = () => new Date() } = deps;

  async function completeVerification(
    treeId: string,
    steps: TreeStepPort,
  ): Promise<{ outcome: "matured" | "ignored" }> {
    const result = await steps.run(
      treeStepId.verificationCompleted.settle(treeId),
      () => stores.workers.completeVerification(treeId, now()),
    );

    if (result.outcome === "ignored") {
      return { outcome: "ignored" };
    }

    await steps.emit(treeStepId.verificationCompleted.notice(treeId), {
      id: buildTreeEventId.tgTreeMatured(result.treeId),
      name: "notifications/telegram.post",
      data: {
        message: formatTreeMaturedNotice(
          {
            treeId: result.treeId,
            isAuthentic: result.treeIsAuthentic,
            mediaEvidence: result.mediaEvidence,
          },
          config,
        ),
        type: "BROADCAST",
      },
    });

    return { outcome: "matured" };
  }

  async function archiveOutdated(
    steps: TreeStepPort,
  ): Promise<{ archivedCount: number }> {
    // The store port computes the 3-month cutoff from `now` (using
    // subMonths(now, MONTHS_BEFORE_TREES_ARCHIVE)); pass the clock value, not
    // an already-shifted cutoff, so the cutoff is not subtracted twice.
    const result = await steps.run(treeStepId.archiveOutdated, () =>
      stores.workers.archiveOutdated(now()),
    );
    if (result.archivedCount > 0) {
      await steps.emit(treeStepId.archiveOutdatedRefreshH3Stats, {
        id: buildTreeEventId.h3CellStatsRefreshAll(
          `archive-outdated:${now().toISOString()}`,
        ),
        name: "h3/cell-stats.refresh",
        data: {},
      });
    }
    return result;
  }

  async function notifyTreePlanted(
    treeId: string,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }> {
    const tree = await steps.run(treeStepId.treePlanted.load(treeId), () =>
      stores.workers.getPlantedTree(treeId),
    );
    if (!tree) {
      return { sent: false };
    }

    await steps.emit(treeStepId.treePlanted.notice(treeId), {
      id: buildTreeEventId.tgTreePlanted(treeId),
      name: "notifications/telegram.post",
      data: {
        message: formatTreePlantedNotice(tree, config),
        type: "BROADCAST",
      },
    });

    return { sent: true };
  }

  async function notifyTreeInfoUpdated(
    treeId: string,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }> {
    const tree = await steps.run(
      treeStepId.treeInfoUpdated.load(treeId),
      () => stores.workers.getUpdatedTree(treeId),
    );
    if (!tree) {
      return { sent: false };
    }

    await steps.emit(treeStepId.treeInfoUpdated.notice(treeId), {
      id: buildTreeEventId.tgTreeInfoUpdated(treeId, tree.updatedAt),
      name: "notifications/telegram.post",
      data: {
        message: formatTreeInfoUpdatedNotice(
          {
            planterUsername: tree.planterUsername,
            additionalInfo: tree.additionalInfo,
          },
          config,
        ),
        type: "BROADCAST",
      },
    });

    return { sent: true };
  }

  async function notifyEvidenceAdded(
    evidenceId: string,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }> {
    const evidence = await steps.run(
      treeStepId.evidenceAdded.load(evidenceId),
      () => stores.workers.getEvidence(evidenceId),
    );
    if (!evidence) {
      return { sent: false };
    }

    await steps.emit(treeStepId.evidenceAdded.notice(evidenceId), {
      id: buildTreeEventId.tgEvidenceAdded(evidenceId),
      name: "notifications/telegram.post",
      data: {
        message: formatEvidenceAddedNotice(
          {
            type: evidence.type,
            url: evidence.url,
            planterUsername: evidence.planterUsername,
          },
          config,
        ),
        type: "BROADCAST",
      },
    });

    return { sent: true };
  }

  async function notifyVerificationAdded(
    verificationId: string,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }> {
    const verification = await steps.run(
      treeStepId.verificationAdded.load(verificationId),
      () => stores.workers.getVerification(verificationId),
    );
    if (!verification) {
      return { sent: false };
    }

    const { tree } = verification;

    if (tree.status === "VERIFIED") {
      await steps.emit(
        treeStepId.verificationAdded.verificationCompleted(tree.id),
        {
          id: buildTreeEventId.verificationCompleted(tree.id),
          name: "tree/verification.completed",
          data: { treeId: tree.id },
        },
      );
    }

    await steps.emit(treeStepId.verificationAdded.notice(verificationId), {
      id: buildTreeEventId.tgVerificationAdded(verificationId),
      name: "notifications/telegram.post",
      data: {
        message: formatVerificationAddedNotice(
          {
            verifierUsername: verification.verifierUsername,
            verificationIsAuthentic: verification.treeIsAuthentic,
            treeStatus: tree.status,
            treeIsAuthentic: tree.isAuthentic,
            additionalInfo: verification.additionalInfo,
          },
          config,
        ),
        type: "BROADCAST",
      },
    });

    return { sent: true };
  }

  async function notifyTreeReported(
    payload: TreeReportedEventData,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }> {
    const needsFallback =
      payload.reportId === undefined ||
      payload.reporterUsername === undefined ||
      payload.treeIsAuthentic === undefined;

    const context = needsFallback
      ? await steps.run(
          treeStepId.treeReported.load(payload.treeId),
          async () => {
            const existing = await stores.workers.getReportContext(
              payload.treeId,
            );
            if (existing) {
              return existing;
            }
            if (payload.reportId !== undefined) {
              return null;
            }
            const created = await stores.policing.createReport(
              {
                callerId: payload.reporterId,
                treeId: payload.treeId,
                report: payload.report,
              },
              now(),
            );
            if (!created.ok) {
              return null;
            }
            return {
              reportId: created.reportId,
              treeId: payload.treeId,
              report: payload.report,
              reporterUsername: created.reporterUsername,
              treeIsAuthentic: created.treeIsAuthentic,
            };
          },
        )
      : null;

    if (needsFallback && !context) {
      return { sent: false };
    }

    const reportId = payload.reportId ?? context?.reportId;
    const treeId = payload.treeId ?? context?.treeId;
    const reporterUsername =
      payload.reporterUsername ?? context?.reporterUsername;
    const treeIsAuthentic = payload.treeIsAuthentic ?? context?.treeIsAuthentic;
    const report =
      payload.report.length > 0 ? payload.report : (context?.report ?? "");

    if (
      reportId === undefined ||
      treeId === undefined ||
      reporterUsername === undefined ||
      treeIsAuthentic === undefined
    ) {
      return { sent: false };
    }

    await steps.emit(treeStepId.treeReported.notice(reportId), {
      id: buildTreeEventId.tgTreeReported(reportId),
      name: "notifications/telegram.post",
      data: {
        message: formatTreeReportedNotice(
          {
            reportId,
            treeId,
            report,
            reporterUsername,
            treeIsAuthentic,
          },
          config,
        ),
        type: "BUG_REPORT",
      },
    });

    return { sent: true };
  }

  async function notifyReportResolved(
    payload: ReportResolvedEventData,
    steps: TreeStepPort,
  ): Promise<{ sent: boolean }> {
    const needsFallback =
      payload.treeWasAuthentic === undefined ||
      payload.treeId === undefined ||
      payload.resolution === undefined ||
      payload.resolver === undefined;

    const context = needsFallback
      ? await steps.run(
          treeStepId.reportResolved.load(payload.reportId),
          () =>
            stores.workers.settleLegacyResolvedReport(
              payload.reportId,
              payload.notes,
              now(),
            ),
        )
      : null;

    if (needsFallback && !context) {
      return { sent: false };
    }

    const treeId = payload.treeId ?? context?.treeId;
    const resolution = payload.resolution ?? context?.resolution;
    const resolver = payload.resolver ?? context?.resolver;
    const notes =
      payload.notes.length > 0 ? payload.notes : (context?.notes ?? "");
    const treeWasAuthentic =
      payload.treeWasAuthentic !== undefined
        ? payload.treeWasAuthentic
        : context?.treeWasAuthentic;

    if (
      treeId === undefined ||
      resolution === undefined ||
      resolver === undefined ||
      treeWasAuthentic === undefined
    ) {
      return { sent: false };
    }

    await steps.emit(treeStepId.reportResolved.notice(payload.reportId), {
      id: buildTreeEventId.tgReportResolved(payload.reportId),
      name: "notifications/telegram.post",
      data: {
        message: formatReportResolvedNotice(
          {
            reportId: payload.reportId,
            treeId,
            resolution,
            resolver,
            notes,
            treeWasAuthentic,
          },
          config,
        ),
        type: "BUG_REPORT",
      },
    });

    const reporterId = payload.reporterId ?? context?.reporterId;
    const planterId = payload.planterId ?? context?.planterId;
    const recipients = [
      ...new Set(
        [reporterId, planterId].filter(
          (id): id is string => typeof id === "string" && id.length > 0,
        ),
      ),
    ];
    if (recipients.length > 0) {
      const notifications = recipients.map((userId) =>
        buildDisputeResolvedNotice({
          userId,
          reportId: payload.reportId,
          resolution,
          treeWasAuthentic,
        }),
      );
      await steps.emit(treeStepId.reportResolved.notify(payload.reportId), {
        id: buildUserNotifyEventId(
          `report-resolved:${payload.reportId}`,
          notifications,
        ),
        name: "notifications/user.notify",
        data: { notifications },
      });
    }

    return { sent: true };
  }

  async function resolveReportTreeId(
    reportId: string,
    steps: TreeStepPort,
  ): Promise<{ treeId: string | null }> {
    const context = await steps.run(
      `report-resolved.load-tree-id:${reportId}`,
      () => stores.workers.getReportResolutionContext(reportId),
    );
    return { treeId: context?.treeId ?? null };
  }

  async function screenMilestone(
    milestoneId: string,
    steps: TreeStepPort,
    mediaId?: string,
    attempt = 0,
  ): Promise<MilestoneScreenApplyResult> {
    const context = await steps.run(
      treeStepId.screenMilestone.load(milestoneId, mediaId, attempt),
      () => stores.workers.loadMilestoneForScreening(milestoneId, mediaId),
    );
    if (
      !context ||
      (context.status !== "AI_SCREENING" &&
        context.status !== "AI_PENDING_RETRY") ||
      context.imageUrls.length === 0
    ) {
      return { outcome: "ignored" };
    }

    const screenInput = {
      imageUrls: [...context.imageUrls],
      stage: context.stage,
      priorImageUrls: [...context.priorImageUrls],
      ...(context.stage === "PLANTING"
        ? { expectedTreeCode: context.code.slice(-6) }
        : {}),
      exifStatus: context.exifStatus,
      coarseClimateZone: climateZoneFallback(context.latitude),
    };

    const screenResult = await steps.run(
      treeStepId.screenMilestone.screen(milestoneId, mediaId, attempt),
      async () => {
        try {
          if (!deps.visionScreener) {
            return {
              verdict: "ERROR" as const,
              routeTo: "AI_PENDING_RETRY" as const,
              summary: VISION_ERROR_SUMMARY,
            };
          }
          return await deps.visionScreener.screenMilestone(screenInput);
        } catch {
          return {
            verdict: "ERROR" as const,
            routeTo: "AI_PENDING_RETRY" as const,
            summary: VISION_ERROR_SUMMARY,
          };
        }
      },
    );

    const confidence =
      typeof screenResult.confidence === "number"
        ? screenResult.confidence
        : null;
    const rejected =
      screenResult.routeTo === "AI_REJECTED" ||
      (screenResult.verdict === "REJECT" &&
        confidence !== null &&
        confidence >= verificationV2Config.aiRejectConfidenceThreshold);
    const hasHighRiskWarning = context.captureWarnings.some((warning) =>
      HIGH_RISK_JURY_WARNINGS.has(warning as CaptureWarningCode),
    );
    const landmarkMismatch =
      screenResult.matchesPriorLandmark === false &&
      context.stage !== "PLANTING";

    let route: "AI_REJECTED" | "OPEN_LOCAL" | "OPEN_JURY" | "AI_PENDING_RETRY";
    if (
      screenResult.verdict === "ERROR" ||
      screenResult.routeTo === "AI_PENDING_RETRY"
    ) {
      route = "AI_PENDING_RETRY";
    } else if (screenResult.routeTo === "OPEN_JURY" || landmarkMismatch) {
      route = "OPEN_JURY";
    } else if (rejected) {
      route = "AI_REJECTED";
    } else {
      route = "OPEN_LOCAL";
    }
    if (hasHighRiskWarning) {
      route = "OPEN_JURY";
    }

    const applied = await steps.run(
      treeStepId.screenMilestone.apply(milestoneId, mediaId, attempt),
      () =>
        stores.workers.applyMilestoneScreen(
          milestoneId,
          {
            route,
            verdict: screenResult.verdict,
            confidence,
            summary: screenResult.summary,
            rawSignals: {
              hasSaplingInSoil: screenResult.hasSaplingInSoil ?? null,
              visibleCodeMatches: screenResult.visibleCodeMatches ?? null,
              matchesPriorLandmark: screenResult.matchesPriorLandmark ?? null,
              suspectedScreenOrStock:
                screenResult.suspectedScreenOrStock ?? null,
            },
          },
          now(),
          mediaId,
          attempt,
        ),
    );
    if (applied.outcome !== "ignored" && context.treeId) {
      await steps.emit(
        treeStepId.screenMilestone.refreshH3Stats(
          milestoneId,
          mediaId,
          attempt,
        ),
        {
          id: buildTreeEventId.h3CellStatsRefreshTree(
            context.treeId,
            `screen:${milestoneId}:${mediaId ?? "none"}:${attempt}:${applied.outcome}`,
          ),
          name: "h3/cell-stats.refresh",
          data: { treeId: context.treeId },
        },
      );
    }

    const nextAttempt = applied.nextAttempt;
    const retryMediaId = applied.retryMediaId ?? mediaId;
    if (
      applied.outcome === "ai_pending_retry" &&
      typeof nextAttempt === "number" &&
      applied.nextRetryAt !== undefined &&
      retryMediaId !== undefined &&
      steps.sleep
    ) {
      const retryAtMs = new Date(applied.nextRetryAt).getTime();
      if (Number.isFinite(retryAtMs)) {
        const delayMs = Math.max(
          5_000,
          Math.min(retryAtMs - now().getTime(), 60 * 60 * 1000),
        );
        const duration = `${Math.ceil(delayMs / 1000)}s`;
        await steps.sleep(
          treeStepId.screenMilestone.retrySleep(
            milestoneId,
            retryMediaId,
            attempt,
          ),
          duration,
        );
        await steps.emit(
          treeStepId.screenMilestone.retryEmit(
            milestoneId,
            retryMediaId,
            attempt,
          ),
          {
            id: buildTreeEventId.milestoneScreen(
              milestoneId,
              retryMediaId,
              nextAttempt,
            ),
            name: "tree/milestone.screen",
            data: {
              milestoneId,
              mediaId: retryMediaId,
              attempt: nextAttempt,
            },
          },
        );
      }
    }
    return applied;
  }

  async function retryAiScreening(
    steps: TreeStepPort,
  ): Promise<{ requeuedCount: number }> {
    const due = await steps.run(treeStepId.retryAiScreening, () =>
      stores.workers.listDueAiScreenings(now()),
    );
    if (due.length > 0) {
      const recoveryKey = `cron:${Math.floor(now().getTime() / (60 * 60 * 1000))}`;
      const events: TreeEvent[] = due.map((item) => ({
        id: `${buildTreeEventId.milestoneScreen(
          item.milestoneId,
          item.mediaId,
          item.attempt,
        )}:${recoveryKey}`,
        name: "tree/milestone.screen",
        data: {
          milestoneId: item.milestoneId,
          mediaId: item.mediaId,
          attempt: item.attempt,
          recoveryKey,
        },
      }));
      await steps.emit(treeStepId.retryAiScreeningBatch, events);
    }
    return { requeuedCount: due.length };
  }

  async function escalateUnverifiedMilestones(
    steps: TreeStepPort,
  ): Promise<EscalateUnverifiedResult> {
    const result = await steps.run(treeStepId.escalateUnverified, () =>
      stores.workers.escalateUnverifiedMilestones(now()),
    );
    if (result.escalatedCount > 0) {
      await steps.emit(treeStepId.escalateUnverifiedRefreshH3Stats, {
        id: buildTreeEventId.h3CellStatsRefreshAll(
          `escalate-unverified:${now().toISOString()}`,
        ),
        name: "h3/cell-stats.refresh",
        data: {},
      });
    }
    return result;
  }

  async function openSurvivalWindows(
    steps: TreeStepPort,
  ): Promise<OpenSurvivalWindowsResult> {
    const result = await steps.run(treeStepId.openSurvivalWindows, () =>
      stores.workers.openSurvivalWindows(now()),
    );

    const openedMilestones = result.openedMilestones ?? [];
    if (openedMilestones.length > 0) {
      const notifications = openedMilestones.map((milestone) =>
        buildSurvivalWindowOpenNotice({
          userId: milestone.planterId,
          milestoneId: milestone.milestoneId,
          treeId: milestone.treeId,
          stage: milestone.stage,
          windowClosesAt: milestone.windowClosesAt,
        }),
      );
      await steps.emit(treeStepId.openSurvivalWindowsNotifyOpen, {
        id: buildUserNotifyEventId("survival-open", notifications),
        name: "notifications/user.notify",
        data: { notifications },
      });
    }

    const reminders = result.reminders ?? [];
    if (reminders.length > 0) {
      const notifications = reminders.map((milestone) =>
        buildSurvivalReminderNotice({
          userId: milestone.planterId,
          milestoneId: milestone.milestoneId,
          treeId: milestone.treeId,
          stage: milestone.stage,
          bucket: milestone.bucket,
          windowClosesAt: milestone.windowClosesAt,
        }),
      );
      await steps.emit(treeStepId.openSurvivalWindowsNotifyReminders, {
        id: buildUserNotifyEventId("survival-reminder", notifications),
        name: "notifications/user.notify",
        data: { notifications },
      });
    }

    if (result.openedCount > 0 || result.expiredDeadCount > 0) {
      await steps.emit(treeStepId.openSurvivalWindowsRefreshH3Stats, {
        id: buildTreeEventId.h3CellStatsRefreshAll(
          `open-survival-windows:${now().toISOString()}`,
        ),
        name: "h3/cell-stats.refresh",
        data: {},
      });
    }
    return result;
  }

  async function expireStaleJuryAssignments(
    steps: TreeStepPort,
  ): Promise<ExpireStaleJuryResult> {
    return steps.run(treeStepId.expireStaleJuryAssignments, () =>
      stores.workers.expireStaleJuryAssignments(now()),
    );
  }

  async function expireAiRejectedMilestones(
    steps: TreeStepPort,
  ): Promise<ExpireAiRejectedResult> {
    const result = await steps.run(treeStepId.expireAiRejected, () =>
      stores.workers.expireAiRejectedMilestones(now()),
    );
    if (result.adoptionNotifications?.length) {
      await steps.emit(treeStepId.expireAiRejectedNotify, {
        id: buildUserNotifyEventId(
          `expire-ai-rejected-adoptions:${now().toISOString()}`,
          result.adoptionNotifications,
        ),
        name: "notifications/user.notify",
        data: { notifications: result.adoptionNotifications },
      });
    }
    if (
      result.expiredFakeCount > 0 ||
      result.expiredUnresolvedCount > 0
    ) {
      await steps.emit(treeStepId.expireAiRejectedRefreshH3Stats, {
        id: buildTreeEventId.h3CellStatsRefreshAll(
          `expire-ai-rejected:${now().toISOString()}`,
        ),
        name: "h3/cell-stats.refresh",
        data: {},
      });
    }
    return result;
  }

  async function escalateTimedOutDisputes(
    steps: TreeStepPort,
  ): Promise<{ escalatedCount: number }> {
    return steps.run(treeStepId.escalateTimedOutDisputes, () =>
      stores.workers.escalateTimedOutDisputes(now()),
    );
  }

  async function detectCollusionRings(
    steps: TreeStepPort,
  ): Promise<DetectCollusionRingsResult> {
    return steps.run(treeStepId.detectCollusionRings, () =>
      stores.workers.detectCollusionRings(now()),
    );
  }

  return {
    completeVerification,
    archiveOutdated,
    notifyTreePlanted,
    notifyTreeInfoUpdated,
    notifyEvidenceAdded,
    notifyVerificationAdded,
    notifyTreeReported,
    notifyReportResolved,
    resolveReportTreeId,
    screenMilestone,
    retryAiScreening,
    escalateUnverifiedMilestones,
    openSurvivalWindows,
    expireStaleJuryAssignments,
    expireAiRejectedMilestones,
    escalateTimedOutDisputes,
    detectCollusionRings,
  };
}
