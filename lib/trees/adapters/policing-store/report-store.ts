import type { MilestoneStage } from "@/generated/prisma/enums";
import { MIN_POLICING_POINTS, epochShareWeights } from "@/config/rules";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import {
  evaluateTreeReportEligibility,
  planReportResolution,
} from "../../rules";
import type {
  EpochShareMint,
  ReportResolutionSnapshot,
  ReportableTree,
  Reporter,
  TreePolicingStorePort,
  TreeResult,
  TreeStatus,
} from "../../types";
import { sweepTreeAdoptionRewards } from "../adoption-settlement";
import {
  applyBountyRewards,
  applyEpochShares,
  applyTrancheRewards,
  applyTreePatch,
  applyUserPoints,
  applyVerifierRewards,
  failure,
  getOpenEpochContext,
  loadBountyRewards,
  loadBountyTrancheRewards,
  type SerializableRunner,
} from "../shared";
import {
  applyReportResolutionTrustAdjustments,
  loadAdditionalTrancheReversals,
  loadSettledTargetMilestone,
} from "./shared";

export function createReportStore(
  runSerializable: SerializableRunner,
): Pick<TreePolicingStorePort, "createReport" | "resolveReport"> {
  async function createReport(
    input: {
      callerId: string;
      treeId: string;
      report: string;
      milestoneId?: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      reportId: string;
      reporterUsername: string;
      treeIsAuthentic: boolean;
    }>
  > {
    try {
      return await runSerializable<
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
            status: { in: ["ESTABLISHED", "MATURED", "FLAGGED"] },
          },
          select: {
            id: true,
            status: true,
            archivedAt: true,
            isAuthentic: true,
            planter: { select: { id: true } },
            verifications: { select: { verifierId: true } },
            milestones: {
              select: {
                verifications: { select: { verifierId: true } },
              },
            },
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
        if (
          existing &&
          existing.status !== "ESTABLISHED" &&
          existing.status !== "MATURED" &&
          existing.status !== "FLAGGED"
        ) {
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

        let targetMilestone:
          | Readonly<{
              id: string;
              stage: MilestoneStage;
              status: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
              verifications: readonly Readonly<{ verifierId: string }>[];
            }>
          | null = null;
        if (
          tree &&
          input.milestoneId !== undefined &&
          input.milestoneId.length > 0
        ) {
          const milestone = await tx.treeMilestone.findFirst({
            where: { id: input.milestoneId, treeId: tree.id },
            select: {
              id: true,
              stage: true,
              status: true,
              verifications: { select: { verifierId: true } },
            },
          });
          if (!milestone) {
            return failure("invalid_milestone", 400, "Invalid milestone");
          }
          if (
            milestone.status !== "VERIFIED_AUTHENTIC" &&
            milestone.status !== "VERIFIED_FAKE"
          ) {
            return failure(
              "invalid_milestone",
              400,
              "Only settled milestones can be reported",
            );
          }
          targetMilestone = {
            id: milestone.id,
            stage: milestone.stage,
            status: milestone.status,
            verifications: milestone.verifications ?? [],
          };
        }

        const verifiedMilestones = tree
          ? await tx.treeMilestone.count({
              where: {
                treeId: tree.id,
                status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
              },
            })
          : 0;
        const verifiedMilestoneCount =
          tree && (verifiedMilestones > 0 || tree.status === "MATURED")
            ? Math.max(1, verifiedMilestones)
            : verifiedMilestones;

        const reportable:
          | (ReportableTree & {
              status?: TreeStatus;
              archivedAt?: Date | null;
              verifiedMilestoneCount?: number;
            })
          | null = tree
          ? {
              isAuthentic: tree.isAuthentic,
              planter: { id: tree.planter.id },
              verifications: [
                ...tree.verifications.map((verification) => ({
                  verifierId: verification.verifierId,
                })),
                ...(tree.milestones ?? []).flatMap((milestone) =>
                  milestone.verifications.map((verification) => ({
                    verifierId: verification.verifierId,
                  })),
                ),
              ],
              report: tree.reports[0] ?? null,
              status: tree.status,
              archivedAt: tree.archivedAt,
              verifiedMilestoneCount,
              targetMilestone,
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

        let resolvedMilestoneId: string | null =
          input.milestoneId && input.milestoneId.length > 0
            ? input.milestoneId
            : null;
        if (resolvedMilestoneId === null) {
          const latestMilestone = await tx.treeMilestone.findFirst({
            where: {
              treeId: tree.id,
              status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
            },
            orderBy: [{ verifiedAt: "desc" }, { createdAt: "desc" }],
            select: { id: true },
          });
          resolvedMilestoneId = latestMilestone?.id ?? null;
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
            ...(resolvedMilestoneId !== null
              ? { milestoneId: resolvedMilestoneId }
              : {}),
            createdAt: now,
            updatedAt: now,
          },
          select: { id: true },
        });

        await tx.tree.update({
          where: { id: tree.id },
          data: { status: "FLAGGED", updatedAt: now },
          select: { id: true },
        });

        return {
          ok: true as const,
          reportId: report.id,
          reporterUsername: user.username,
          treeIsAuthentic: tree.isAuthentic,
        };
      });
    } catch (error) {
      if (isP2002Error(error)) {
        return failure(
          "already_reported",
          409,
          "This tree has already been reported",
        );
      }
      throw error;
    }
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
      reporterId: string;
      planterId: string;
    }>
  > {
    return runSerializable<
      TreeResult<{
        reportId: string;
        treeId: string;
        resolution: "AGREED" | "DECLINED";
        resolver: string;
        treeWasAuthentic: boolean;
        reporterId: string;
        planterId: string;
      }>
    >(async (tx) => {
      const report = await tx.treeReport.findUnique({
        where: { id: input.reportId },
        select: {
          id: true,
          status: true,
          reporterId: true,
          milestoneId: true,
          reporter: { select: { policingPoints: true } },
          panelVotes: { select: { panelistId: true, vote: true } },
          tree: {
            select: {
              id: true,
              status: true,
              isAuthentic: true,
              archivedAt: true,
              planterId: true,
              localBountyId: true,
              localBounty: { select: { mode: true } },
              rewardClaimed: true,
              planter: { select: { points: true } },
              milestones: {
                select: {
                  stage: true,
                  status: true,
                  legacyGrandfathered: true,
                },
              },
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

      const rewards = await loadBountyRewards(tx, tree.localBountyId);
      const openEpoch = await getOpenEpochContext(tx);
      const openEpochId = openEpoch?.id ?? null;
      const openEpochWeights = openEpoch?.workWeights ?? null;
      const targetMilestone = await loadSettledTargetMilestone(
        tx,
        tree.id,
        report.milestoneId ?? null,
      );
      const targetWasAuthentic =
        targetMilestone !== null
          ? targetMilestone.status === "VERIFIED_AUTHENTIC"
          : tree.isAuthentic;
      const trancheRewards = await loadBountyTrancheRewards(
        tx,
        tree.localBountyId,
        targetMilestone?.stage ?? null,
      );
      const additionalTrancheReversals = await loadAdditionalTrancheReversals(
        tx,
        {
          treeId: tree.id,
          planterId: tree.planterId,
          localBountyId: tree.localBountyId,
          bountyMode: tree.localBounty?.mode ?? null,
          targetWasAuthentic,
          resolution: input.resolution,
          reportMilestoneId: report.milestoneId ?? null,
          targetStage: targetMilestone?.stage ?? null,
        },
      );
      const milestoneVerificationRows =
        targetMilestone !== null
          ? await tx.milestoneVerification.findMany({
              where: { milestoneId: targetMilestone.id },
              select: {
                verifierId: true,
                treeIsAuthentic: true,
                channel: true,
              },
            })
          : [];
      const snapshot: ReportResolutionSnapshot = {
        openEpochId,
        openEpochWeights,
        report: {
          id: report.id,
          status: report.status,
          reporterId: report.reporterId,
          reporterPolicingPoints: report.reporter.policingPoints,
          milestoneId: report.milestoneId ?? targetMilestone?.id ?? null,
          milestoneStage: targetMilestone?.stage ?? null,
          milestoneStatus: targetMilestone?.status ?? null,
        },
        tree: {
          id: tree.id,
          status: tree.status,
          isAuthentic: tree.isAuthentic,
          archivedAt: tree.archivedAt,
          planterId: tree.planterId,
          planterPoints: tree.planter.points,
          localBountyId: tree.localBountyId,
          bountyMode: tree.localBounty?.mode ?? null,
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
        milestoneVerifications: milestoneVerificationRows.map(
          (verification) => {
            const tranche = trancheRewards.get(verification.verifierId);
            return {
              verifierId: verification.verifierId,
              treeIsAuthentic: verification.treeIsAuthentic,
              channel: verification.channel,
              trancheReward: tranche
                ? {
                    isClaimed: tranche.isClaimed,
                    treesVerified: tranche.treesVerified,
                  }
                : null,
            };
          },
        ),
        additionalTrancheReversals,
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
      const treeFailed =
        plan.treePatch.isAuthentic === false ||
        (plan.treePatch.archivedAt !== undefined &&
          plan.treePatch.archivedAt !== null) ||
        (input.resolution === "AGREED" && targetWasAuthentic);
      if (treeFailed) {
        await sweepTreeAdoptionRewards(tx, { treeId: plan.treeId, now });
      }
      await tx.disputePanelAssignment.updateMany({
        where: { reportId: report.id, status: "ASSIGNED" },
        data: { status: "EXPIRED", updatedAt: now },
      });

      const alignedPanelistIds = (report.panelVotes ?? [])
        .filter((vote) => vote.vote === plan.resolution)
        .map((vote) => vote.panelistId);

      await applyUserPoints(tx, [
        ...plan.userPoints,
        ...(openEpochId === null
          ? alignedPanelistIds.map((panelistId) => ({
              userId: panelistId,
              ecosystemDelta: 0,
              policingDelta: 1,
            }))
          : []),
      ]);
      await applyVerifierRewards(tx, plan.verifierRewards, now);
      await applyBountyRewards(tx, plan.bountyRewards, now);
      await applyTrancheRewards(tx, plan.trancheRewards, now);

      const alignedPanelistShares: EpochShareMint[] =
        openEpochId === null
          ? []
          : alignedPanelistIds.map((panelistId) => ({
              epochId: openEpochId,
              userId: panelistId,
              pool: "POLICING" as const,
              sourceType: "DISPUTE_PANEL" as const,
              sourceId: report.id,
              shares:
                openEpochWeights?.disputePanel ??
                epochShareWeights.disputePanel,
            }));
      await applyEpochShares(
        tx,
        [...plan.epochShares, ...alignedPanelistShares],
        now,
      );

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

      await applyReportResolutionTrustAdjustments(
        tx,
        {
          treeId: plan.treeId,
          treePlanterId: tree.planterId,
          treeLocalBountyId: tree.localBountyId,
          reporterId: report.reporterId,
          resolution: input.resolution,
          milestoneId: report.milestoneId ?? null,
          targetMilestone,
        },
        now,
      );

      return {
        ok: true as const,
        reportId: report.id,
        treeId: plan.treeId,
        resolution: plan.resolution,
        resolver: plan.reportPatch.resolver,
        treeWasAuthentic: targetWasAuthentic,
        reporterId: report.reporterId,
        planterId: tree.planterId,
      };
    });
  }

  return { createReport, resolveReport };
}
