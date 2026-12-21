import { MIN_POLICING_POINTS } from "@/config/rules";

import {
  evaluateTreeReportEligibility,
  planReportResolution,
} from "../rules";
import type {
  ReportResolutionSnapshot,
  ReportableTree,
  Reporter,
  TreePolicingStorePort,
  TreeResult,
  TreeStatus,
} from "../types";
import { cloneDate, failure, type InMemoryTreeState } from "./state";
import {
  applyReportResolutionPlan,
  findReportByTreeId,
  findReward,
  treeVerifications,
} from "./state-ops";

export function createInMemoryPolicingStore(
  state: InMemoryTreeState,
): TreePolicingStorePort {
  async function createReport(
    input: { callerId: string; treeId: string; report: string },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      reporterUsername: string;
      treeIsAuthentic: boolean;
    }>
  > {
    return state.runSerializable<
      TreeResult<{
        reportId: string;
        reporterUsername: string;
        treeIsAuthentic: boolean;
      }>
    >(
      () => {
        const tree = state.trees.get(input.treeId);
        const reportRow = tree ? findReportByTreeId(state, tree.id) : undefined;
        const user = state.users.get(input.callerId);
        const reportable: (ReportableTree & {
          status?: TreeStatus;
          archivedAt?: Date | null;
        }) | null = tree
          ? {
              isAuthentic: tree.isAuthentic,
              planter: { id: tree.planterId },
              verifications: treeVerifications(state, tree.id).map(
                (verification) => ({
                  verifierId: verification.verifierId,
                }),
              ),
              report: reportRow ? { id: reportRow.id } : null,
              status: tree.status,
              archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
            }
          : null;
        const reporter: Reporter = user
          ? { id: user.id, policingPoints: user.policingPoints }
          : null;

        const eligibility = evaluateTreeReportEligibility(
          reportable,
          reporter,
        );
        if (!eligibility.ok) {
          return eligibility;
        }
        if (!tree || !user) {
          return failure("not_found", 404, "Tree not found");
        }

        state.users.set(user.id, {
          ...user,
          policingPoints: Math.max(
            0,
            user.policingPoints - MIN_POLICING_POINTS,
          ),
        });
        const reportId = state.nextId("report", (candidate) =>
          state.reports.has(candidate),
        );
        state.reports.set(reportId, {
          id: reportId,
          treeId: tree.id,
          reporterId: user.id,
          report: input.report,
          status: "PENDING",
          resolver: null,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });

        return {
          ok: true,
          reportId,
          reporterUsername: user.username,
          treeIsAuthentic: tree.isAuthentic,
        };
      },
      (result) => result.ok,
    );
  }

  async function resolveReport(
    input: {
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      notes: string;
      adminUsername: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      treeId: string;
      resolution: "AGREED" | "DECLINED";
      resolver: string;
      treeWasAuthentic: boolean;
    }>
  > {
    return state.runSerializable<
      TreeResult<{
        reportId: string;
        treeId: string;
        resolution: "AGREED" | "DECLINED";
        resolver: string;
        treeWasAuthentic: boolean;
      }>
    >(
      () => {
        const report = state.reports.get(input.reportId);
        if (!report) {
          return failure("not_found", 404, "Report not found");
        }
        if (report.status !== "PENDING") {
          return failure(
            "report_not_pending",
            409,
            "This report has already been resolved",
          );
        }
        const tree = state.trees.get(report.treeId);
        if (!tree) {
          return failure("not_found", 404, "Tree not found");
        }

        const treeWasAuthentic = tree.isAuthentic;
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
          input.resolution,
          input.adminUsername,
          input.notes,
          now,
        );

        state.reports.set(report.id, {
          ...report,
          status: plan.reportPatch.status,
          resolver: plan.reportPatch.resolver,
          updatedAt: cloneDate(now),
        });
        applyReportResolutionPlan(state, plan, tree, now);

        return {
          ok: true,
          reportId: report.id,
          treeId: plan.treeId,
          resolution: plan.resolution,
          resolver: plan.reportPatch.resolver,
          treeWasAuthentic,
        };
      },
      (result) => result.ok,
    );
  }

  return { createReport, resolveReport };
}
