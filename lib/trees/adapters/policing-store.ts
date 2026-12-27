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
import {
  applyBountyRewards,
  applyTreePatch,
  applyUserPoints,
  applyVerifierRewards,
  failure,
  loadBountyRewards,
  type SerializableRunner,
} from "./shared";

export function createPolicingStore(
  runSerializable: SerializableRunner,
): TreePolicingStorePort {
  async function createReport(
    input: {
      callerId: string;
      treeId: string;
      report: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      reporterUsername: string;
      treeIsAuthentic: boolean;
    }>
  > {
    return runSerializable<
      TreeResult<{
        reportId: string;
        reporterUsername: string;
        treeIsAuthentic: boolean;
      }>
    >(async (tx) => {
      const tree = await tx.tree.findFirst({
        where: {
          id: input.treeId,
          archivedAt: null,
          status: "MATURED",
        },
        select: {
          id: true,
          status: true,
          archivedAt: true,
          isAuthentic: true,
          planter: { select: { id: true } },
          verifications: { select: { verifierId: true } },
          reports: {
            where: { status: "PENDING" },
            select: { id: true },
            take: 1,
          },
        },
      });

      if (!tree) {
        const existing = await tx.tree.findFirst({
          where: { id: input.treeId, archivedAt: null },
          select: { status: true },
        });
        if (existing && existing.status !== "MATURED") {
          return failure(
            "forbidden",
            403,
            "Only matured trees can be reported",
          );
        }
      }

      const user = await tx.user.findUnique({
        where: { id: input.callerId },
        select: { id: true, username: true, policingPoints: true },
      });

      const reportable:
        | (ReportableTree & {
            status?: TreeStatus;
            archivedAt?: Date | null;
          })
        | null = tree
        ? {
            isAuthentic: tree.isAuthentic,
            planter: { id: tree.planter.id },
            verifications: tree.verifications.map((verification) => ({
              verifierId: verification.verifierId,
            })),
            report: tree.reports[0] ?? null,
            status: tree.status,
            archivedAt: tree.archivedAt,
          }
        : null;
      const reporter: Reporter = user
        ? { id: user.id, policingPoints: user.policingPoints }
        : null;

      const eligibility = evaluateTreeReportEligibility(reportable, reporter);
      if (!eligibility.ok) {
        return eligibility;
      }
      if (!tree || !user) {
        return failure("not_found", 404, "Tree not found");
      }

      const debit = await tx.user.updateMany({
        where: {
          id: user.id,
          policingPoints: { gte: MIN_POLICING_POINTS },
        },
        data: {
          policingPoints: { decrement: MIN_POLICING_POINTS },
        },
      });
      if (debit.count !== 1) {
        return failure(
          "insufficient_policing_points",
          400,
          `You don't have enough policing points (minimum ${MIN_POLICING_POINTS} required)`,
        );
      }

      const report = await tx.treeReport.create({
        data: {
          treeId: tree.id,
          reporterId: user.id,
          report: input.report,
          status: "PENDING",
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });

      return {
        ok: true as const,
        reportId: report.id,
        reporterUsername: user.username,
        treeIsAuthentic: tree.isAuthentic,
      };
    });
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
    return runSerializable<
      TreeResult<{
        reportId: string;
        treeId: string;
        resolution: "AGREED" | "DECLINED";
        resolver: string;
        treeWasAuthentic: boolean;
      }>
    >(async (tx) => {
      const report = await tx.treeReport.findUnique({
        where: { id: input.reportId },
        select: {
          id: true,
          status: true,
          reporterId: true,
          reporter: { select: { policingPoints: true } },
          tree: {
            select: {
              id: true,
              isAuthentic: true,
              archivedAt: true,
              planterId: true,
              localBountyId: true,
              rewardClaimed: true,
              planter: { select: { points: true } },
              verifications: {
                select: {
                  id: true,
                  verifierId: true,
                  treeIsAuthentic: true,
                  rewardClaimed: true,
                  verifier: { select: { points: true } },
                },
                orderBy: { id: "asc" },
              },
            },
          },
        },
      });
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

      const tree = report.tree;
      if (!tree) {
        return failure("not_found", 404, "Tree not found");
      }

      const treeWasAuthentic = tree.isAuthentic;
      const rewards = await loadBountyRewards(tx, tree.localBountyId);
      const snapshot: ReportResolutionSnapshot = {
        report: {
          id: report.id,
          status: report.status,
          reporterId: report.reporterId,
          reporterPolicingPoints: report.reporter.policingPoints,
        },
        tree: {
          id: tree.id,
          isAuthentic: tree.isAuthentic,
          archivedAt: tree.archivedAt,
          planterId: tree.planterId,
          planterPoints: tree.planter.points,
          localBountyId: tree.localBountyId,
          rewardClaimed: tree.rewardClaimed,
          planterBountyReward: rewards.get(tree.planterId) ?? null,
        },
        verifications: tree.verifications.map((verification) => ({
          id: verification.id,
          verifierId: verification.verifierId,
          treeIsAuthentic: verification.treeIsAuthentic,
          rewardClaimed: verification.rewardClaimed,
          verifierPoints: verification.verifier.points,
          bountyReward: rewards.get(verification.verifierId) ?? null,
        })),
      };

      const plan = planReportResolution(
        snapshot,
        input.resolution,
        input.adminUsername,
        input.notes,
        now,
      );

      const locked = await tx.treeReport.updateMany({
        where: { id: report.id, status: "PENDING" },
        data: {
          status: plan.reportPatch.status,
          resolver: plan.reportPatch.resolver,
          updatedAt: now,
        },
      });
      if (locked.count !== 1) {
        return failure(
          "report_not_pending",
          409,
          "This report has already been resolved",
        );
      }

      await applyTreePatch(tx, plan.treeId, plan.treePatch, now);

      await applyUserPoints(tx, plan.userPoints);
      await applyVerifierRewards(tx, plan.verifierRewards, now);
      await applyBountyRewards(tx, plan.bountyRewards, now);

      await tx.adminLogAction.create({
        data: {
          action: plan.adminLog.action,
          reason: plan.adminLog.reason,
          admin: plan.adminLog.admin,
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });

      return {
        ok: true as const,
        reportId: report.id,
        treeId: plan.treeId,
        resolution: plan.resolution,
        resolver: plan.reportPatch.resolver,
        treeWasAuthentic,
      };
    });
  }

  return { createReport, resolveReport };
}
