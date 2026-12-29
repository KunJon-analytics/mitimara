import { trustTierConfig, verificationV2Config } from "@/config/rules";

import {
  computeEffectiveStake,
  computeSurvivalWindow,
  planMilestoneSettlement,
} from "../rules";
import type {
  EscalateUnverifiedResult,
  ExpireAiRejectedResult,
  ExpireStaleJuryResult,
  MilestoneScreenApplyResult,
  MilestoneScreeningContext,
  OpenSurvivalWindowsResult,
  TreeWorkerStorePort,
} from "../types";
import {
  applyMilestoneSettlementPlan,
  buildMilestoneSettlementSnapshot,
  milestoneVerificationsFor,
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
      aiSummary: milestone.aiSummary,
    };
  }

  async function applyMilestoneScreen(
    milestoneId: string,
    result: {
      route: "AI_REJECTED" | "OPEN_LOCAL";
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
  ): Promise<MilestoneScreenApplyResult> {
    return state.runSerializable<MilestoneScreenApplyResult>(
      () => {
        const milestone = state.milestones.get(milestoneId);
        if (!milestone || milestone.status !== "AI_SCREENING") {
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
        const rejected = result.route === "AI_REJECTED";
        state.milestones.set(milestone.id, {
          ...milestone,
          status: rejected ? "AI_REJECTED" : "OPEN_LOCAL",
          openedLocalAt: rejected
            ? milestone.openedLocalAt
            : cloneDate(now),
          aiVerdict: result.verdict,
          aiConfidence: result.confidence,
          aiSummary: result.summary,
          rejectedAt: rejected ? cloneDate(now) : null,
          aiRawSignals: result.rawSignals ?? null,
          updatedAt: cloneDate(now),
        });
        let nextTreeStatus = tree.status;
        if (milestone.stage === "PLANTING") {
          if (rejected) {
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
        return { outcome: rejected ? "ai_rejected" : "open_local" };
      },
      () => true,
    );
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
      const createMilestone = (
        treeId: string,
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
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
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

      return { openedCount, expiredDeadCount };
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
            status: "OPEN_LOCAL",
            openedLocalAt: cloneDate(now),
            aiVerdict: "ERROR",
            updatedAt: cloneDate(now),
          });
        }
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
          applyMilestoneSettlementPlan(state, plan, snapshot, now);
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

      return { expiredFakeCount, expiredUnresolvedCount };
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
    escalateUnverifiedMilestones,
    openSurvivalWindows,
    expireStaleJuryAssignments,
    expireAiRejectedMilestones,
    escalateTimedOutDisputes,
  };
}
