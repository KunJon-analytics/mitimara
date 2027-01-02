import { trustTierConfig, verificationV2Config } from "@/config/rules";
import {
  evaluateReminderBucket,
  type NotificationTriggerPayload,
} from "@/lib/notifications/triggers";

import {
  computeEffectiveStake,
  computeSurvivalWindow,
  getAiScreenRetryDelayMs,
  planMilestoneSettlement,
  shouldRouteCollusionFlaggedToJury,
} from "../rules";
import type {
  DueAiScreening,
  EscalateUnverifiedResult,
  ExpireAiRejectedResult,
  ExpireStaleJuryResult,
  MilestoneScreenApplyResult,
  MilestoneScreeningContext,
  OpenSurvivalWindowsResult,
  SurvivalMilestoneStage,
  SurvivalWindowNoticeMilestone,
  SurvivalWindowReminderMilestone,
  TreeWorkerStorePort,
} from "../types";
import {
  applyMilestoneSettlementPlan,
  buildMilestoneSettlementSnapshot,
  milestoneVerificationsFor,
  sweepAdoptionRewardsForTree,
  treeMilestones,
  userTrustTier,
} from "./state-ops";
import {
  cloneDate,
  type InMemoryTreeMilestone,
  type InMemoryTreeState,
} from "./state";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function createInMemoryWorkersV2Store(
  state: InMemoryTreeState,
): Pick<
  TreeWorkerStorePort,
  | "loadMilestoneForScreening"
  | "applyMilestoneScreen"
  | "listDueAiScreenings"
  | "escalateUnverifiedMilestones"
  | "openSurvivalWindows"
  | "expireStaleJuryAssignments"
  | "expireAiRejectedMilestones"
  | "escalateTimedOutDisputes"
> {
  async function loadMilestoneForScreening(
    milestoneId: string,
    mediaId?: string,
  ): Promise<MilestoneScreeningContext | null> {
    const milestone = state.milestones.get(milestoneId);
    if (!milestone) {
      return null;
    }
    const tree = state.trees.get(milestone.treeId);
    if (!tree) {
      return null;
    }
    const images = [...state.media.values()]
      .filter(
        (item) =>
          item.milestoneId === milestone.id &&
          item.type === "IMAGE" &&
          item.url &&
          (mediaId === undefined || item.id === mediaId),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const priorStages: ("PLANTING" | "SURVIVAL_90D")[] =
      milestone.stage === "SURVIVAL_365D"
        ? ["PLANTING", "SURVIVAL_90D"]
        : milestone.stage === "SURVIVAL_90D"
          ? ["PLANTING"]
          : [];
    const priorImageUrls: string[] = [];
    if (priorStages.length > 0) {
      for (const other of treeMilestones(state, tree.id)) {
        if (
          other.status === "VERIFIED_AUTHENTIC" &&
          priorStages.includes(other.stage as "PLANTING" | "SURVIVAL_90D")
        ) {
          for (const item of state.media.values()) {
            if (
              item.milestoneId === other.id &&
              item.type === "IMAGE" &&
              item.url
            ) {
              priorImageUrls.push(item.url);
            }
          }
        }
      }
    }
    const captureWarnings = new Set<string>();
    for (const item of images) {
      for (const warning of item.captureWarnings ?? []) {
        captureWarnings.add(warning);
      }
      if (item.phash == null) {
        captureWarnings.add("PHASH_MISSING");
      }
    }
    return {
      milestoneId: milestone.id,
      treeId: tree.id,
      stage: milestone.stage,
      status: milestone.status,
      code: tree.code,
      latitude: tree.latitude,
      longitude: tree.longitude,
      exifStatus: images[0]?.exifStatus ?? "UNKNOWN",
      imageUrls: images.map((item) => item.url),
      priorImageUrls,
      captureWarnings: [...captureWarnings] as MilestoneScreeningContext["captureWarnings"],
      aiSummary: milestone.aiSummary,
    };
  }

  async function applyMilestoneScreen(
    milestoneId: string,
    result: {
      route: "AI_REJECTED" | "OPEN_LOCAL" | "OPEN_JURY" | "AI_PENDING_RETRY";
      verdict:
        | "PASS"
        | "NEEDS_REVIEW"
        | "REJECT"
        | "ERROR";
      confidence: number | null;
      summary: string;
      rawSignals?: unknown;
    },
    now: Date,
    mediaId?: string,
    expectedAttempt?: number,
  ): Promise<MilestoneScreenApplyResult> {
    return state.runSerializable<MilestoneScreenApplyResult>(
      () => {
        const milestone = state.milestones.get(milestoneId);
        if (
          !milestone ||
          (milestone.status !== "AI_SCREENING" &&
            milestone.status !== "AI_PENDING_RETRY")
        ) {
          return { outcome: "ignored" };
        }
        const tree = state.trees.get(milestone.treeId);
        if (!tree) {
          return { outcome: "ignored" };
        }
        const matchingImage = [...state.media.values()].some(
          (item) =>
            item.milestoneId === milestone.id &&
            item.type === "IMAGE" &&
            (mediaId === undefined || item.id === mediaId),
        );
        if (!matchingImage) {
          return { outcome: "ignored" };
        }
        if (
          expectedAttempt !== undefined &&
          (milestone.aiAttempts ?? 0) !== expectedAttempt
        ) {
          return { outcome: "ignored" };
        }

        let outcome: MilestoneScreenApplyResult["outcome"];
        let nextAttempt: number | undefined;
        let nextRetryAt: Date | undefined;
        let nextMilestone: InMemoryTreeMilestone = {
          ...milestone,
          aiVerdict: result.verdict,
          aiConfidence: result.confidence,
          aiSummary: result.summary,
          aiRawSignals: result.rawSignals ?? null,
          updatedAt: cloneDate(now),
        };
        const planter = state.users.get(tree.planterId);
        const planterFlaggedUntil = planter?.collusionFlaggedUntil ?? null;
        const route =
          result.route === "OPEN_LOCAL" &&
          planterFlaggedUntil !== null &&
          planterFlaggedUntil.getTime() > now.getTime() &&
          shouldRouteCollusionFlaggedToJury(milestone.id)
            ? "OPEN_JURY"
            : result.route;

        if (route === "AI_PENDING_RETRY") {
          const nextAttempts = (milestone.aiAttempts ?? 0) + 1;
          const retryDelayMs = getAiScreenRetryDelayMs(nextAttempts);
          if (retryDelayMs === null) {
            outcome = "open_jury";
            nextMilestone = {
              ...nextMilestone,
              status: "OPEN_JURY",
              aiAttempts: nextAttempts,
              aiUnverifiedFlag: true,
              aiVerdict: "ERROR",
              aiConfidence: null,
              aiNextRetryAt: null,
              escalatedJuryAt: cloneDate(now),
              rejectedAt: null,
            };
          } else {
            outcome = "ai_pending_retry";
            nextAttempt = nextAttempts;
            nextRetryAt = cloneDate(
              new Date(now.getTime() + retryDelayMs),
            );
            nextMilestone = {
              ...nextMilestone,
              status: "AI_PENDING_RETRY",
              aiAttempts: nextAttempts,
              aiVerdict: "ERROR",
              aiNextRetryAt: cloneDate(nextRetryAt),
              rejectedAt: null,
            };
          }
        } else if (route === "OPEN_JURY") {
          outcome = "open_jury";
          nextMilestone = {
            ...nextMilestone,
            status: "OPEN_JURY",
            escalatedJuryAt: cloneDate(now),
            aiNextRetryAt: null,
            aiUnverifiedFlag: result.verdict === "ERROR",
            rejectedAt: null,
          };
        } else if (route === "AI_REJECTED") {
          outcome = "ai_rejected";
          nextMilestone = {
            ...nextMilestone,
            status: "AI_REJECTED",
            rejectedAt: cloneDate(now),
            openedLocalAt: milestone.openedLocalAt,
            aiUnverifiedFlag: false,
            aiNextRetryAt: null,
          };
        } else {
          outcome = "open_local";
          nextMilestone = {
            ...nextMilestone,
            status: "OPEN_LOCAL",
            openedLocalAt: cloneDate(now),
            rejectedAt: null,
            aiUnverifiedFlag: false,
            aiNextRetryAt: null,
          };
        }
        state.milestones.set(milestone.id, nextMilestone);

        let nextTreeStatus = tree.status;
        if (milestone.stage === "PLANTING") {
          if (outcome === "ai_rejected") {
            nextTreeStatus = "PLANTED";
          } else if (tree.status === "PLANTED" || tree.status === "LISTED") {
            nextTreeStatus = "LISTED";
          }
        }
        state.trees.set(tree.id, {
          ...tree,
          status: nextTreeStatus,
          updatedAt: cloneDate(now),
        });
        // Mirror listDueAiScreenings' canonical media selection (first IMAGE
        // by id asc) so sleep-retry and cron-retry emit the same event key.
        const retryMediaId = [...state.media.values()]
          .filter(
            (item) =>
              item.milestoneId === milestone.id &&
              item.type === "IMAGE" &&
              item.url.length > 0,
          )
          .sort((a, b) => a.id.localeCompare(b.id))[0]?.id ?? mediaId;
        return {
          outcome,
          ...(outcome === "ai_pending_retry" &&
          nextAttempt !== undefined &&
          nextRetryAt !== undefined
            ? {
                nextAttempt,
                nextRetryAt: cloneDate(nextRetryAt),
                ...(retryMediaId !== undefined ? { retryMediaId } : {}),
              }
            : {}),
        };
      },
      () => true,
    );
  }

  async function listDueAiScreenings(
    now: Date,
    limit = 100,
  ): Promise<readonly DueAiScreening[]> {
    const due: Array<{ screening: DueAiScreening; dueAt: number }> = [];
    for (const milestone of state.milestones.values()) {
      if (
        milestone.status !== "AI_PENDING_RETRY" ||
        !milestone.aiNextRetryAt ||
        milestone.aiNextRetryAt.getTime() > now.getTime()
      ) {
        continue;
      }
      const tree = state.trees.get(milestone.treeId);
      if (!tree || tree.status === "FLAGGED") {
        continue;
      }
      const media = [...state.media.values()]
        .filter(
          (item) =>
            item.milestoneId === milestone.id &&
            item.type === "IMAGE" &&
            item.url.length > 0,
        )
        .sort((a, b) => a.id.localeCompare(b.id))[0];
      if (!media) {
        continue;
      }
      due.push({
        dueAt: milestone.aiNextRetryAt.getTime(),
        screening: {
          milestoneId: milestone.id,
          mediaId: media.id,
          attempt: Math.max(1, milestone.aiAttempts ?? 1),
        },
      });
    }
    due.sort((a, b) => a.dueAt - b.dueAt);
    return due.slice(0, Math.max(0, limit)).map((entry) => entry.screening);
  }

  async function escalateUnverifiedMilestones(
    now: Date,
  ): Promise<EscalateUnverifiedResult> {
    return state.runSerializable<EscalateUnverifiedResult>(() => {
      const cutoff =
        now.getTime() -
        verificationV2Config.localVerificationWindowDays * DAY_MS;
      let escalatedCount = 0;
      for (const milestone of [...state.milestones.values()]) {
        if (
          milestone.status === "OPEN_LOCAL" &&
          milestone.openedLocalAt !== null &&
          milestone.openedLocalAt.getTime() <= cutoff &&
          state.trees.get(milestone.treeId)?.status !== "FLAGGED"
        ) {
          state.milestones.set(milestone.id, {
            ...milestone,
            status: "OPEN_JURY",
            escalatedJuryAt: cloneDate(now),
            updatedAt: cloneDate(now),
          });
          escalatedCount += 1;
        }
      }
      return { escalatedCount };
    });
  }

  async function openSurvivalWindows(
    now: Date,
  ): Promise<OpenSurvivalWindowsResult> {
    return state.runSerializable<OpenSurvivalWindowsResult>(() => {
      let openedCount = 0;
      let expiredDeadCount = 0;
      const openedMilestones: SurvivalWindowNoticeMilestone[] = [];
      const reminders: SurvivalWindowReminderMilestone[] = [];
      const createMilestone = (
        treeId: string,
        planterId: string,
        stage: "SURVIVAL_90D" | "SURVIVAL_365D",
        status: "AWAITING_EVIDENCE" | "EXPIRED_DEAD",
        window: { opensAt: Date; closesAt: Date },
      ): void => {
        const id = state.nextId("milestone", (candidate) =>
          state.milestones.has(candidate),
        );
        state.milestones.set(id, {
          id,
          treeId,
          stage,
          status,
          windowOpensAt: cloneDate(window.opensAt),
          windowClosesAt: cloneDate(window.closesAt),
          openedLocalAt: null,
          escalatedJuryAt: null,
          verifiedAt: null,
          aiVerdict: null,
          aiConfidence: null,
          aiSummary: null,
          contestReason: null,
          rejectedAt: null,
          aiRawSignals: null,
          aiReuploadUsed: false,
          legacyGrandfathered: false,
          stakeDebited: null,
          aiAttempts: 0,
          aiUnverifiedFlag: false,
          aiNextRetryAt: null,
          requiresLandmarkPhoto: false,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
        if (status === "AWAITING_EVIDENCE") {
          openedMilestones.push({
            milestoneId: id,
            treeId,
            planterId,
            stage,
            windowClosesAt: cloneDate(window.closesAt),
          });
        }
      };

      for (const tree of [...state.trees.values()]) {
        if (
          tree.status !== "ESTABLISHED" ||
          !tree.isAuthentic ||
          tree.archivedAt !== null ||
          tree.dateVerified === null
        ) {
          continue;
        }
        const milestones = treeMilestones(state, tree.id);
        if (
          milestones.some((milestone) => milestone.legacyGrandfathered) ||
          !milestones.some((milestone) => !milestone.legacyGrandfathered)
        ) {
          continue;
        }
        const anchor = tree.dateVerified;
        const window90 = computeSurvivalWindow(anchor, "SURVIVAL_90D");
        const findStage = (
          stage: "SURVIVAL_90D" | "SURVIVAL_365D",
        ): InMemoryTreeMilestone | undefined =>
          treeMilestones(state, tree.id).find(
            (milestone) => milestone.stage === stage,
          );

        let m90 = findStage("SURVIVAL_90D");
        if (!m90) {
          if (now.getTime() >= window90.opensAt.getTime()) {
            const expired =
              now.getTime() > window90.closesAt.getTime();
            createMilestone(
              tree.id,
              tree.planterId,
              "SURVIVAL_90D",
              expired ? "EXPIRED_DEAD" : "AWAITING_EVIDENCE",
              window90,
            );
            if (expired) {
              expiredDeadCount += 1;
            } else {
              openedCount += 1;
            }
            m90 = findStage("SURVIVAL_90D");
          }
        } else if (
          (m90.status === "AWAITING_EVIDENCE" ||
            m90.status === "AI_REJECTED") &&
          m90.windowClosesAt !== null &&
          now.getTime() > m90.windowClosesAt.getTime()
        ) {
          state.milestones.set(m90.id, {
            ...m90,
            status: "EXPIRED_DEAD",
            updatedAt: cloneDate(now),
          });
          expiredDeadCount += 1;
          m90 = state.milestones.get(m90.id);
        }

        if (!m90 || m90.status !== "VERIFIED_AUTHENTIC") {
          continue;
        }
        const window365 = computeSurvivalWindow(anchor, "SURVIVAL_365D");
        const m365 = findStage("SURVIVAL_365D");
        if (!m365) {
          if (now.getTime() >= window365.opensAt.getTime()) {
            const expired =
              now.getTime() > window365.closesAt.getTime();
            createMilestone(
              tree.id,
              tree.planterId,
              "SURVIVAL_365D",
              expired ? "EXPIRED_DEAD" : "AWAITING_EVIDENCE",
              window365,
            );
            if (expired) {
              expiredDeadCount += 1;
            } else {
              openedCount += 1;
            }
          }
        } else if (
          (m365.status === "AWAITING_EVIDENCE" ||
            m365.status === "AI_REJECTED") &&
          m365.windowClosesAt !== null &&
          now.getTime() > m365.windowClosesAt.getTime()
        ) {
          state.milestones.set(m365.id, {
            ...m365,
            status: "EXPIRED_DEAD",
            updatedAt: cloneDate(now),
          });
          expiredDeadCount += 1;
        }
      }

      for (const milestone of state.milestones.values()) {
        if (
          milestone.status !== "AWAITING_EVIDENCE" ||
          (milestone.stage !== "SURVIVAL_90D" &&
            milestone.stage !== "SURVIVAL_365D") ||
          milestone.windowClosesAt === null
        ) {
          continue;
        }
        const tree = state.trees.get(milestone.treeId);
        if (!tree || tree.archivedAt !== null || tree.status === "FLAGGED") {
          continue;
        }
        const bucket = evaluateReminderBucket(
          milestone.windowClosesAt,
          now,
        );
        if (!bucket) {
          continue;
        }
        reminders.push({
          milestoneId: milestone.id,
          treeId: milestone.treeId,
          planterId: tree.planterId,
          stage: milestone.stage as SurvivalMilestoneStage,
          windowClosesAt: cloneDate(milestone.windowClosesAt),
          bucket,
        });
      }

      return { openedCount, expiredDeadCount, openedMilestones, reminders };
    });
  }

  async function expireStaleJuryAssignments(
    now: Date,
  ): Promise<ExpireStaleJuryResult> {
    return state.runSerializable<ExpireStaleJuryResult>(() => {
      let expiredCount = 0;
      for (const assignment of [...state.juryAssignments.values()]) {
        if (
          assignment.status === "ASSIGNED" &&
          assignment.expiresAt.getTime() <= now.getTime()
        ) {
          state.juryAssignments.set(assignment.id, {
            ...assignment,
            status: "EXPIRED",
            updatedAt: cloneDate(now),
          });
          expiredCount += 1;
        }
      }
      for (const assignment of [
        ...state.disputePanelAssignments.values(),
      ]) {
        if (
          assignment.status === "ASSIGNED" &&
          assignment.expiresAt.getTime() <= now.getTime()
        ) {
          state.disputePanelAssignments.set(assignment.id, {
            ...assignment,
            status: "EXPIRED",
            updatedAt: cloneDate(now),
          });
          expiredCount += 1;
        }
      }
      return { expiredCount };
    });
  }

  async function expireAiRejectedMilestones(
    now: Date,
  ): Promise<ExpireAiRejectedResult> {
    return state.runSerializable<ExpireAiRejectedResult>(() => {
      const graceCutoff =
        now.getTime() -
        verificationV2Config.aiRejectGraceHours * HOUR_MS;
      const unresolvedCutoff =
        now.getTime() -
        verificationV2Config.unresolvedJuryExpiryDays * DAY_MS;
      let expiredFakeCount = 0;
      let expiredUnresolvedCount = 0;
      const adoptionNotifications: NotificationTriggerPayload[] = [];

      const screeningCutoff = now.getTime() - HOUR_MS;
      for (const milestone of [...state.milestones.values()]) {
        if (
          milestone.status === "AI_SCREENING" &&
          milestone.updatedAt.getTime() <= screeningCutoff
        ) {
          const tree = state.trees.get(milestone.treeId);
          if (!tree || tree.status === "FLAGGED") {
            continue;
          }
          state.milestones.set(milestone.id, {
            ...milestone,
            status: "OPEN_JURY",
            escalatedJuryAt: cloneDate(now),
            aiVerdict: "ERROR",
            aiUnverifiedFlag: true,
            updatedAt: cloneDate(now),
          });
        }
      }

      const retryGraceCutoff = now.getTime() - HOUR_MS;
      for (const milestone of [...state.milestones.values()]) {
        if (milestone.status !== "AI_PENDING_RETRY") {
          continue;
        }
        const tree = state.trees.get(milestone.treeId);
        if (!tree || tree.status === "FLAGGED") {
          continue;
        }
        const hasImage = [...state.media.values()].some(
          (item) =>
            item.milestoneId === milestone.id && item.type === "IMAGE",
        );
        const nextRetryAt = milestone.aiNextRetryAt ?? null;
        const stalled =
          !hasImage ||
          (nextRetryAt !== null &&
            nextRetryAt.getTime() <= retryGraceCutoff) ||
          (nextRetryAt === null &&
            milestone.updatedAt.getTime() <= screeningCutoff);
        if (!stalled) {
          continue;
        }
        state.milestones.set(milestone.id, {
          ...milestone,
          status: "OPEN_JURY",
          escalatedJuryAt: cloneDate(now),
          aiVerdict: "ERROR",
          aiUnverifiedFlag: true,
          aiNextRetryAt: null,
          updatedAt: cloneDate(now),
        });
      }

      for (const milestone of [...state.milestones.values()]) {
        const graceAnchor = milestone.rejectedAt ?? milestone.updatedAt;
        if (
          milestone.status === "AI_REJECTED" &&
          graceAnchor.getTime() <= graceCutoff
        ) {
          const tree = state.trees.get(milestone.treeId);
          if (!tree || tree.status === "FLAGGED") {
            continue;
          }
          const snapshot = buildMilestoneSettlementSnapshot(
            state,
            milestone,
            tree,
            "VERIFIED_FAKE",
          );
          const plan = planMilestoneSettlement(snapshot, now);
          state.milestones.set(milestone.id, {
            ...milestone,
            status: "VERIFIED_FAKE",
            verifiedAt: cloneDate(plan.milestonePatch.verifiedAt),
            updatedAt: cloneDate(now),
          });
          const applied = applyMilestoneSettlementPlan(
            state,
            plan,
            snapshot,
            now,
          );
          adoptionNotifications.push(...applied.adoptionNotifications);
          expiredFakeCount += 1;
        }
      }

      for (const milestone of [...state.milestones.values()]) {
        if (milestone.status !== "OPEN_JURY") {
          continue;
        }
        const anchor = milestone.escalatedJuryAt ?? milestone.updatedAt;
        if (anchor.getTime() > unresolvedCutoff) {
          continue;
        }
        const tree = state.trees.get(milestone.treeId);
        if (!tree || tree.status === "FLAGGED") {
          continue;
        }
        state.milestones.set(milestone.id, {
          ...milestone,
          status: "EXPIRED_UNRESOLVED",
          updatedAt: cloneDate(now),
        });
        if (milestone.stage === "PLANTING") {
          const planter = state.users.get(tree.planterId);
          if (planter) {
            const refund =
              milestone.stakeDebited ??
              computeEffectiveStake(
                trustTierConfig.baseStakes.PLANTING,
                userTrustTier(planter),
              );
            if (refund > 0) {
              state.users.set(planter.id, {
                ...planter,
                points: planter.points + refund,
              });
            }
          }
          if (tree.archivedAt === null) {
            state.trees.set(tree.id, {
              ...tree,
              archivedAt: cloneDate(now),
              updatedAt: cloneDate(now),
            });
          }
          sweepAdoptionRewardsForTree(state, tree.id, now);
        }
        for (const verification of milestoneVerificationsFor(
          state,
          milestone.id,
        )) {
          if (verification.rewardSettled) {
            continue;
          }
          state.milestoneVerifications.set(verification.id, {
            ...verification,
            rewardSettled: true,
            updatedAt: cloneDate(now),
          });
          if (verification.stakeDebited > 0) {
            const verifier = state.users.get(verification.verifierId);
            if (verifier) {
              state.users.set(verifier.id, {
                ...verifier,
                points: verifier.points + verification.stakeDebited,
              });
            }
          }
        }
        for (const assignment of [...state.juryAssignments.values()]) {
          if (
            assignment.milestoneId === milestone.id &&
            assignment.status === "ASSIGNED"
          ) {
            state.juryAssignments.set(assignment.id, {
              ...assignment,
              status: "EXPIRED",
              updatedAt: cloneDate(now),
            });
          }
        }
        expiredUnresolvedCount += 1;
      }

      return {
        expiredFakeCount,
        expiredUnresolvedCount,
        ...(adoptionNotifications.length > 0
          ? { adoptionNotifications }
          : {}),
      };
    });
  }

  async function escalateTimedOutDisputes(
    now: Date,
  ): Promise<{ escalatedCount: number }> {
    return state.runSerializable<{ escalatedCount: number }>(() => {
      const cutoff = new Date(
        now.getTime() -
          verificationV2Config.disputePanelTimeoutHours * HOUR_MS,
      );
      let escalatedCount = 0;
      for (const report of [...state.reports.values()]) {
        if (
          report.status === "PENDING" &&
          report.escalatedToAdmin !== true &&
          report.createdAt.getTime() <= cutoff.getTime()
        ) {
          state.reports.set(report.id, {
            ...report,
            escalatedToAdmin: true,
            updatedAt: cloneDate(now),
          });
          escalatedCount += 1;
        }
      }
      for (const assignment of [...state.disputePanelAssignments.values()]) {
        if (assignment.status !== "ASSIGNED") {
          continue;
        }
        const report = state.reports.get(assignment.reportId);
        if (
          report &&
          report.status === "PENDING" &&
          report.createdAt.getTime() <= cutoff.getTime()
        ) {
          state.disputePanelAssignments.set(assignment.id, {
            ...assignment,
            status: "EXPIRED",
            updatedAt: cloneDate(now),
          });
        }
      }
      return { escalatedCount };
    });
  }

  return {
    loadMilestoneForScreening,
    applyMilestoneScreen,
    listDueAiScreenings,
    escalateUnverifiedMilestones,
    openSurvivalWindows,
    expireStaleJuryAssignments,
    expireAiRejectedMilestones,
    escalateTimedOutDisputes,
  };
}
