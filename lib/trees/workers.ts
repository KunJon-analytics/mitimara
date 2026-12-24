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
  ReportResolvedEventData,
  TreeDeps,
  TreeReportedEventData,
  TreeStepPort,
  TreeWorkers,
} from "./types";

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
  },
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
    return steps.run(treeStepId.archiveOutdated, () =>
      stores.workers.archiveOutdated(now()),
    );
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

    return { sent: true };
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
  };
}
