import type { PrismaClient } from "@/generated/prisma/client";

import { planReportResolution } from "../rules";
import type {
  MilestoneStage,
  MilestoneStatus,
  ReportResolutionSnapshot,
  TreeReportStatus,
  TreeWorkerStorePort,
} from "../types";
import { sweepTreeAdoptionRewards } from "./adoption-settlement";
import {
  applyBountyRewards,
  applyEpochShares,
  applyTrancheRewards,
  applyTreePatch,
  applyUserPoints,
  applyVerifierRewards,
  loadBountyRewards,
  loadBountyTrancheRewards,
  type SerializableRunner,
} from "./shared";

export function createWorkersSettlementStore(
  prisma: PrismaClient,
  runSerializable: SerializableRunner,
): Pick<
  TreeWorkerStorePort,
  "getReportResolutionContext" | "settleLegacyResolvedReport"
> {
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
    const report = await prisma.treeReport.findUnique({
      where: { id: reportId },
      select: {
        id: true,
        status: true,
        resolver: true,
        reporterId: true,
        milestone: { select: { stage: true, status: true } },
        tree: {
          select: {
            id: true,
            planterId: true,
            isAuthentic: true,
            archivedAt: true,
          },
        },
      },
    });
    if (
      !report ||
      report.status === "PENDING" ||
      report.resolver === null
    ) {
      return null;
    }
    const status: Exclude<TreeReportStatus, "PENDING"> = report.status;
    const resolver = report.resolver;
    const tree = report.tree;
    if (!tree) {
      return null;
    }

    const adminLog = await prisma.adminLogAction.findFirst({
      where: { action: `REPORT_RESOLUTION_${reportId}` },
      select: { reason: true },
      orderBy: { createdAt: "asc" },
    });

    return {
      reportId: report.id,
      resolution: status,
      resolver,
      notes: adminLog?.reason ?? "",
      treeId: tree.id,
      reporterId: report.reporterId,
      planterId: tree.planterId,
      treeIsAuthentic: tree.isAuthentic,
      treeArchivedAt: tree.archivedAt,
      milestoneStage: report.milestone?.stage ?? null,
      milestoneStatus: report.milestone?.status ?? null,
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
    return runSerializable<Readonly<{
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      resolver: string;
      notes: string;
      treeId: string;
      reporterId: string;
      planterId: string;
      treeWasAuthentic: boolean;
    }> | null>(async (tx) => {
      const report = await tx.treeReport.findUnique({
        where: { id: reportId },
        select: {
          id: true,
          status: true,
          resolver: true,
          reporterId: true,
          milestoneId: true,
          milestone: { select: { stage: true, status: true } },
          reporter: { select: { policingPoints: true } },
          tree: {
            select: {
              id: true,
              status: true,
              isAuthentic: true,
              archivedAt: true,
              planterId: true,
              localBountyId: true,
              rewardClaimed: true,
              milestones: {
                select: {
                  stage: true,
                  status: true,
                  legacyGrandfathered: true,
                },
              },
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
      if (
        !report ||
        report.status === "PENDING" ||
        report.resolver === null
      ) {
        return null;
      }
      const tree = report.tree;
      if (!tree) {
        return null;
      }

      const existingLog = await tx.adminLogAction.findFirst({
        where: { action: `REPORT_RESOLUTION_${reportId}` },
        select: { reason: true },
        orderBy: { createdAt: "asc" },
      });
      if (existingLog) {
        const currentTargetAuthentic =
          report.milestone?.status != null
            ? report.milestone.status === "VERIFIED_AUTHENTIC"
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

      const rewards = await loadBountyRewards(tx, tree.localBountyId);
      const trancheRewards = await loadBountyTrancheRewards(
        tx,
        tree.localBountyId,
        null,
      );
      const snapshot: ReportResolutionSnapshot = {
        report: {
          id: report.id,
          status: report.status,
          reporterId: report.reporterId,
          reporterPolicingPoints: report.reporter.policingPoints,
          milestoneId: report.milestoneId ?? null,
          milestoneStage: report.milestone?.stage ?? null,
        },
        tree: {
          id: tree.id,
          status: tree.status,
          isAuthentic: tree.isAuthentic,
          archivedAt: tree.archivedAt,
          planterId: tree.planterId,
          planterPoints: tree.planter.points,
          localBountyId: tree.localBountyId,
          rewardClaimed: tree.rewardClaimed,
          planterBountyReward: rewards.get(tree.planterId) ?? null,
          planterTrancheReward: trancheRewards.get(tree.planterId) ?? null,
          milestones: tree.milestones ?? [],
        },
        verifications: tree.verifications.map((verification) => ({
          id: verification.id,
          verifierId: verification.verifierId,
          treeIsAuthentic: verification.treeIsAuthentic,
          rewardClaimed: verification.rewardClaimed,
          verifierPoints: verification.verifier.points,
          bountyReward: rewards.get(verification.verifierId) ?? null,
          trancheReward: trancheRewards.get(verification.verifierId) ?? null,
        })),
      };
      const plan = planReportResolution(
        snapshot,
        report.status,
        report.resolver,
        notes,
        now,
      );

      await applyTreePatch(tx, plan.treeId, plan.treePatch, now);
      const targetWasAuthentic =
        report.milestone?.status != null
          ? report.milestone.status === "VERIFIED_AUTHENTIC"
          : tree.isAuthentic;
      const treeFailed =
        plan.treePatch.isAuthentic === false ||
        (plan.treePatch.archivedAt !== undefined &&
          plan.treePatch.archivedAt !== null) ||
        (report.status === "AGREED" && targetWasAuthentic);
      if (treeFailed) {
        await sweepTreeAdoptionRewards(tx, { treeId: plan.treeId, now });
      }
      await applyUserPoints(tx, plan.userPoints);
      await applyVerifierRewards(tx, plan.verifierRewards, now);
      await applyBountyRewards(tx, plan.bountyRewards, now);
      await applyTrancheRewards(tx, plan.trancheRewards, now);
      await applyEpochShares(tx, plan.epochShares, now);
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
        reportId: report.id,
        resolution: report.status,
        resolver: report.resolver,
        notes,
        treeId: tree.id,
        reporterId: report.reporterId,
        planterId: tree.planterId,
        treeWasAuthentic:
          report.milestone?.status != null
            ? report.milestone.status === "VERIFIED_AUTHENTIC"
            : tree.isAuthentic,
      };
    });
  }

  return { getReportResolutionContext, settleLegacyResolvedReport };
}
