import { subMonths } from "date-fns";

import { MONTHS_BEFORE_TREES_ARCHIVE } from "@/config/rules";

import {
  planReportResolution,
  planVerificationMaturity,
} from "../rules";
import type {
  MediaType,
  MilestoneStage,
  MilestoneStatus,
  ReportResolutionSnapshot,
  TreeStatus,
  TreeWorkerStorePort,
  VerificationCompletedStoreResult,
  VerificationMaturitySnapshot,
} from "../types";
import {
  cloneDate,
  isEditableStatus,
  type InMemoryTreeState,
} from "./state";
import {
  applyBountyRewards,
  applyReportResolutionPlan,
  applyUserPoints,
  applyVerifierRewards,
  findReportByTreeId,
  findReward,
  sweepAdoptionRewardsForTree,
  treeMediaEvidence,
  treeMilestones,
  treeVerifications,
} from "./state-ops";

export function createInMemoryWorkersStore(
  state: InMemoryTreeState,
): Pick<
  TreeWorkerStorePort,
  | "completeVerification"
  | "archiveOutdated"
  | "getPlantedTree"
  | "getUpdatedTree"
  | "getEvidence"
  | "getVerification"
  | "getReportContext"
  | "getReportResolutionContext"
  | "settleLegacyResolvedReport"
> {
  async function completeVerification(
    treeId: string,
    now: Date,
  ): Promise<VerificationCompletedStoreResult> {
    return state.runSerializable<VerificationCompletedStoreResult>(
      () => {
        const tree = state.trees.get(treeId);
        if (!tree) {
          return { outcome: "ignored" };
        }
        if (
          [...state.milestones.values()].some(
            (milestone) => milestone.treeId === tree.id,
          )
        ) {
          return { outcome: "ignored" };
        }
        const planterReward =
          tree.localBountyId !== null
            ? findReward(state, tree.localBountyId, tree.planterId)
            : undefined;
        const bounty =
          tree.localBountyId !== null
            ? state.localBounties.get(tree.localBountyId)
            : undefined;
        const evidence = treeMediaEvidence(state, tree.id).map((item) => ({
          url: item.url,
          type: item.type,
        }));
        const snapshot: VerificationMaturitySnapshot = {
          tree: {
            id: tree.id,
            status: tree.status,
            isAuthentic: tree.isAuthentic,
            planterId: tree.planterId,
            planterPoints: state.users.get(tree.planterId)?.points ?? 0,
            localBountyId: tree.localBountyId,
            bountyMode: bounty?.mode ?? null,
            rewardClaimed: tree.rewardClaimed,
            mediaEvidence: evidence,
            planterBountyReward: planterReward
              ? {
                  isClaimed: planterReward.isClaimed,
                  treesPlanted: planterReward.treesPlanted,
                }
              : null,
          },
          verifications: treeVerifications(state, tree.id).map((verification) => {
            const reward =
              tree.localBountyId !== null
                ? findReward(state, tree.localBountyId, verification.verifierId)
                : undefined;
            return {
              id: verification.id,
              verifierId: verification.verifierId,
              treeIsAuthentic: verification.treeIsAuthentic,
              rewardClaimed: verification.rewardClaimed,
              verifierPoints:
                state.users.get(verification.verifierId)?.points ?? 0,
              bountyReward: reward
                ? {
                    isClaimed: reward.isClaimed,
                    treesVerified: reward.treesVerified,
                  }
                : null,
            };
          }),
        };

        const plan = planVerificationMaturity(snapshot);
        if (!plan) {
          return { outcome: "ignored" };
        }

        state.trees.set(tree.id, {
          ...tree,
          status: "MATURED",
          isAuthentic: plan.treeIsAuthentic,
          rewardClaimed: plan.treeRewardClaimed,
          updatedAt: cloneDate(now),
        });
        applyUserPoints(state, plan.userPoints);
        applyVerifierRewards(state, plan.verifierRewards, now);
        applyBountyRewards(state, plan.bountyRewards, now);

        return {
          outcome: "matured",
          treeId: tree.id,
          treeIsAuthentic: plan.treeIsAuthentic,
          mediaEvidence: evidence,
        };
      },
      (result) => result.outcome === "matured",
    );
  }

  async function archiveOutdated(now: Date): Promise<{ archivedCount: number }> {
    return state.runSerializable<{ archivedCount: number }>(() => {
      const cutoff = subMonths(now, MONTHS_BEFORE_TREES_ARCHIVE);
      let archivedCount = 0;

      for (const tree of [...state.trees.values()]) {
        if (tree.archivedAt !== null) {
          continue;
        }
        if (tree.updatedAt.getTime() >= cutoff.getTime()) {
          continue;
        }
        const outdatedEditable = isEditableStatus(tree.status);
        const outdatedFakeMatured =
          tree.status === "MATURED" && !tree.isAuthentic;
        if (!outdatedEditable && !outdatedFakeMatured) {
          continue;
        }
        const report = findReportByTreeId(state, tree.id);
        if (report && report.status === "PENDING") {
          continue;
        }
        if (
          treeMilestones(state, tree.id).some(
            (milestone) =>
              milestone.status === "AI_SCREENING" ||
              milestone.status === "AI_PENDING_RETRY" ||
              milestone.status === "OPEN_JURY",
          )
        ) {
          continue;
        }
        state.trees.set(tree.id, {
          ...tree,
          archivedAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
        sweepAdoptionRewardsForTree(state, tree.id, now);
        archivedCount += 1;
      }

      return { archivedCount };
    });
  }

  async function getPlantedTree(treeId: string): Promise<Readonly<{
    planterUsername: string;
    latitude: number;
    longitude: number;
  }> | null> {
    const tree = state.trees.get(treeId);
    if (!tree) {
      return null;
    }
    return {
      planterUsername: state.users.get(tree.planterId)?.username ?? "",
      latitude: tree.latitude,
      longitude: tree.longitude,
    };
  }

  async function getUpdatedTree(treeId: string): Promise<Readonly<{
    planterUsername: string;
    additionalInfo: string | null;
    updatedAt: Date;
  }> | null> {
    const tree = state.trees.get(treeId);
    if (!tree) {
      return null;
    }
    return {
      planterUsername: state.users.get(tree.planterId)?.username ?? "",
      additionalInfo: tree.additionalInfo,
      updatedAt: cloneDate(tree.updatedAt),
    };
  }

  async function getEvidence(evidenceId: string): Promise<Readonly<{
    evidenceId: string;
    url: string;
    type: MediaType;
    planterUsername: string | null;
  }> | null> {
    const item = state.media.get(evidenceId);
    if (!item) {
      return null;
    }

    let treeId: string | null = item.treeId;
    if (treeId === null && item.treeVerificationId !== null) {
      treeId =
        state.verifications.get(item.treeVerificationId)?.treeId ?? null;
    }
    let planterUsername: string | null = null;
    if (treeId !== null) {
      const tree = state.trees.get(treeId);
      if (tree) {
        planterUsername = state.users.get(tree.planterId)?.username ?? null;
      }
    }

    return {
      evidenceId: item.id,
      url: item.url,
      type: item.type,
      planterUsername,
    };
  }

  async function getVerification(verificationId: string): Promise<Readonly<{
    verificationId: string;
    verifierUsername: string;
    additionalInfo: string | null;
    treeIsAuthentic: boolean;
    tree: Readonly<{
      id: string;
      status: TreeStatus;
      isAuthentic: boolean;
    }>;
  }> | null> {
    const verification = state.verifications.get(verificationId);
    if (!verification) {
      return null;
    }
    const tree = state.trees.get(verification.treeId);
    if (!tree) {
      return null;
    }
    return {
      verificationId: verification.id,
      verifierUsername:
        state.users.get(verification.verifierId)?.username ?? "",
      additionalInfo: verification.additionalInfo,
      treeIsAuthentic: verification.treeIsAuthentic,
      tree: {
        id: tree.id,
        status: tree.status,
        isAuthentic: tree.isAuthentic,
      },
    };
  }

  async function getReportContext(treeId: string): Promise<Readonly<{
    reportId: string;
    treeId: string;
    report: string;
    reporterUsername: string;
    treeIsAuthentic: boolean;
  }> | null> {
    const tree = state.trees.get(treeId);
    if (!tree) {
      return null;
    }
    const report = findReportByTreeId(state, treeId);
    if (!report) {
      return null;
    }
    return {
      reportId: report.id,
      treeId: tree.id,
      report: report.report,
      reporterUsername:
        state.users.get(report.reporterId)?.username ?? "",
      treeIsAuthentic: tree.isAuthentic,
    };
  }

  async function getReportResolutionContext(reportId: string): Promise<Readonly<{
    reportId: string;
    resolution: "AGREED" | "DECLINED";
    resolver: string;
    notes: string;
    treeId: string;
    reporterId: string;
    planterId: string;
    treeIsAuthentic: boolean;
    treeArchivedAt: Date | null;
    milestoneStage: MilestoneStage | null;
    milestoneStatus: MilestoneStatus | null;
  }> | null> {
    const report = state.reports.get(reportId);
    if (!report || report.status === "PENDING" || report.resolver === null) {
      return null;
    }
    const tree = state.trees.get(report.treeId);
    if (!tree) {
      return null;
    }
    const milestone = report.milestoneId
      ? state.milestones.get(report.milestoneId)
      : null;
    const adminLog = [...state.adminLogs.values()].find(
      (log) => log.action === `REPORT_RESOLUTION_${report.id}`,
    );
    return {
      reportId: report.id,
      resolution: report.status,
      resolver: report.resolver,
      notes: adminLog?.reason ?? "",
      treeId: tree.id,
      reporterId: report.reporterId,
      planterId: tree.planterId,
      treeIsAuthentic: tree.isAuthentic,
      treeArchivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
      milestoneStage: milestone?.stage ?? null,
      milestoneStatus: milestone?.status ?? null,
    };
  }

  async function settleLegacyResolvedReport(
    reportId: string,
    notes: string,
    now: Date,
  ): Promise<Readonly<{
    reportId: string;
    resolution: "AGREED" | "DECLINED";
    resolver: string;
    notes: string;
    treeId: string;
    reporterId: string;
    planterId: string;
    treeWasAuthentic: boolean;
  }> | null> {
    return state.runSerializable<Readonly<{
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      resolver: string;
      notes: string;
      treeId: string;
      reporterId: string;
      planterId: string;
      treeWasAuthentic: boolean;
    }> | null>(() => {
      const report = state.reports.get(reportId);
      if (
        !report ||
        report.status === "PENDING" ||
        report.resolver === null
      ) {
        return null;
      }
      const tree = state.trees.get(report.treeId);
      if (!tree) {
        return null;
      }
      const milestone = report.milestoneId
        ? state.milestones.get(report.milestoneId)
        : null;
      const existingLog = [...state.adminLogs.values()].find(
        (log) => log.action === `REPORT_RESOLUTION_${report.id}`,
      );
      if (existingLog) {
        const currentTargetAuthentic =
          milestone?.status != null
            ? milestone.status === "VERIFIED_AUTHENTIC"
            : tree.isAuthentic;
        return {
          reportId: report.id,
          resolution: report.status,
          resolver: report.resolver,
          notes: notes || existingLog.reason,
          treeId: tree.id,
          reporterId: report.reporterId,
          planterId: tree.planterId,
          treeWasAuthentic:
            report.status === "AGREED"
              ? !currentTargetAuthentic
              : currentTargetAuthentic,
        };
      }

      const reporterUser = state.users.get(report.reporterId);
      const planterUser = state.users.get(tree.planterId);
      const planterReward =
        tree.localBountyId !== null
          ? findReward(state, tree.localBountyId, tree.planterId)
          : undefined;
      const snapshot: ReportResolutionSnapshot = {
        report: {
          id: report.id,
          status: report.status,
          reporterId: report.reporterId,
          reporterPolicingPoints: reporterUser?.policingPoints ?? 0,
        },
        tree: {
          id: tree.id,
          isAuthentic: tree.isAuthentic,
          archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
          planterId: tree.planterId,
          planterPoints: planterUser?.points ?? 0,
          localBountyId: tree.localBountyId,
          rewardClaimed: tree.rewardClaimed,
          planterBountyReward: planterReward
            ? {
                isClaimed: planterReward.isClaimed,
                treesPlanted: planterReward.treesPlanted,
              }
            : null,
        },
        verifications: treeVerifications(state, tree.id).map((verification) => {
          const reward =
            tree.localBountyId !== null
              ? findReward(state, tree.localBountyId, verification.verifierId)
              : undefined;
          return {
            id: verification.id,
            verifierId: verification.verifierId,
            treeIsAuthentic: verification.treeIsAuthentic,
            rewardClaimed: verification.rewardClaimed,
            verifierPoints:
              state.users.get(verification.verifierId)?.points ?? 0,
            bountyReward: reward
              ? {
                  isClaimed: reward.isClaimed,
                  treesVerified: reward.treesVerified,
                }
              : null,
          };
        }),
      };
      const plan = planReportResolution(
        snapshot,
        report.status,
        report.resolver,
        notes,
        now,
      );

      const targetWasAuthentic =
        milestone?.status != null
          ? milestone.status === "VERIFIED_AUTHENTIC"
          : tree.isAuthentic;
      applyReportResolutionPlan(state, plan, tree, now);
      const failed =
        plan.treePatch.isAuthentic === false ||
        (plan.treePatch.archivedAt !== undefined &&
          plan.treePatch.archivedAt !== null) ||
        (report.status === "AGREED" && targetWasAuthentic);
      if (failed) {
        sweepAdoptionRewardsForTree(state, plan.treeId, now);
      }

      return {
        reportId: report.id,
        resolution: report.status,
        resolver: report.resolver,
        notes,
        treeId: tree.id,
        reporterId: report.reporterId,
        planterId: tree.planterId,
        treeWasAuthentic:
          milestone?.status != null
            ? milestone.status === "VERIFIED_AUTHENTIC"
            : tree.isAuthentic,
      };
    });
  }

  return {
    completeVerification,
    archiveOutdated,
    getPlantedTree,
    getUpdatedTree,
    getEvidence,
    getVerification,
    getReportContext,
    getReportResolutionContext,
    settleLegacyResolvedReport,
  };
}
