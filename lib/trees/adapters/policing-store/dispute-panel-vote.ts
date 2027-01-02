import { epochShareWeights, verificationV2Config } from "@/config/rules";

import {
  evaluateDisputePanelVote,
  evaluatePanelistCollusion,
  planReportResolution,
} from "../../rules";
import type {
  DisputePanelVoteResult,
  EpochShareMint,
  ReportResolutionSnapshot,
  TreePolicingStorePort,
  TreeResult,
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
  loadEligiblePanelist,
  loadSettledTargetMilestone,
} from "./shared";

const DAY_MS = 24 * 60 * 60 * 1000;

export function createDisputePanelVoteStore(
  runSerializable: SerializableRunner,
): Pick<TreePolicingStorePort, "submitDisputePanelVote"> {
  async function submitDisputePanelVote(
    input: {
      panelistId: string;
      reportId: string;
      vote: "AGREED" | "DECLINED";
      notes: string;
    },
    now: Date,
  ): Promise<TreeResult<DisputePanelVoteResult>> {
    if (input.vote !== "AGREED" && input.vote !== "DECLINED") {
      return failure(
        "invalid_vote",
        400,
        "Dispute panel votes must be AGREED or DECLINED",
      );
    }
    return runSerializable<TreeResult<DisputePanelVoteResult>>(async (tx) => {
      const eligibility = await loadEligiblePanelist(
        tx,
        input.panelistId,
        now,
      );
      if (!eligibility.ok) {
        return eligibility;
      }
      const user = eligibility.user;
      const report = await tx.treeReport.findUnique({
        where: { id: input.reportId },
        select: {
          id: true,
          status: true,
          reporterId: true,
          escalatedToAdmin: true,
          milestoneId: true,
          createdAt: true,
          reporter: {
            select: {
              policingPoints: true,
              username: true,
              referrer: true,
            },
          },
          panelVotes: {
            orderBy: { createdAt: "asc" },
            select: { panelistId: true, vote: true },
          },
          tree: {
            select: {
              id: true,
              status: true,
              isAuthentic: true,
              archivedAt: true,
              planterId: true,
              localBountyId: true,
              localBounty: { select: { mode: true, creatorId: true } },
              rewardClaimed: true,
              planter: {
                select: { points: true, username: true, referrer: true },
              },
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
      if (report.escalatedToAdmin) {
        return failure(
          "report_escalated",
          409,
          "This report has been escalated to an admin",
        );
      }
      if (
        report.createdAt.getTime() +
          verificationV2Config.disputePanelTimeoutHours * 60 * 60 * 1000 <=
        now.getTime()
      ) {
        return failure(
          "report_escalated",
          409,
          "This report has been escalated to an admin",
        );
      }
      const tree = report.tree;
      if (!tree) {
        return failure("not_found", 404, "Tree not found");
      }
      if (
        report.reporterId === input.panelistId ||
        tree.planterId === input.panelistId ||
        tree.verifications.some(
          (verification) => verification.verifierId === input.panelistId,
        )
      ) {
        return failure(
          "forbidden",
          403,
          "You cannot judge a dispute you are involved in",
        );
      }
      const milestoneInvolvement = await tx.milestoneVerification.findFirst({
        where: {
          verifierId: input.panelistId,
          milestone: { treeId: tree.id },
        },
        select: { id: true },
      });
      if (milestoneInvolvement) {
        return failure(
          "forbidden",
          403,
          "You cannot judge a dispute you are involved in",
        );
      }
      const windowStart = new Date(now.getTime() - 30 * DAY_MS);
      const pairwiseCount30d = await tx.milestoneVerification.count({
        where: {
          verifierId: input.panelistId,
          createdAt: { gte: windowStart },
          milestone: { tree: { planterId: tree.planterId } },
        },
      });
      const collusion = evaluatePanelistCollusion({
        panelistId: user.id,
        panelistUsername: user.username,
        panelistReferrer: user.referrer,
        tree: {
          planterId: tree.planterId,
          planterUsername: tree.planter.username,
          planterReferrer: tree.planter.referrer,
          localBounty: tree.localBounty
            ? { creatorId: tree.localBounty.creatorId }
            : null,
        },
        reporter: {
          id: report.reporterId,
          username: report.reporter.username,
          referrer: report.reporter.referrer,
        },
        pairwiseCount30d,
      });
      if (!collusion.ok) {
        return collusion;
      }
      if (
        report.panelVotes.some(
          (vote) => vote.panelistId === input.panelistId,
        )
      ) {
        return failure(
          "already_voted",
          409,
          "You have already voted on this dispute",
        );
      }
      const assignment = await tx.disputePanelAssignment.findUnique({
        where: {
          reportId_panelistId: {
            reportId: report.id,
            panelistId: input.panelistId,
          },
        },
        select: { id: true, status: true, expiresAt: true },
      });
      if (
        !assignment ||
        assignment.status !== "ASSIGNED" ||
        assignment.expiresAt.getTime() <= now.getTime()
      ) {
        return failure(
          "assignment_not_active",
          409,
          "This dispute panel assignment is no longer active",
        );
      }
      const claimedAssignment = await tx.disputePanelAssignment.updateMany({
        where: {
          reportId: report.id,
          panelistId: input.panelistId,
          status: "ASSIGNED",
          expiresAt: { gt: now },
        },
        data: {
          status: "SUBMITTED",
          submittedAt: now,
          updatedAt: now,
        },
      });
      if (claimedAssignment.count !== 1) {
        return failure(
          "assignment_not_active",
          409,
          "This dispute panel assignment is no longer active",
        );
      }

      await tx.disputePanelVote.create({
        data: {
          reportId: report.id,
          panelistId: input.panelistId,
          vote: input.vote,
          notes: input.notes,
          createdAt: now,
        },
        select: { id: true },
      });

      const localBounty =
        tree.localBountyId !== null
          ? await tx.localBounty.findUnique({
              where: { id: tree.localBountyId },
              select: { totalBounty: true },
            })
          : null;
      const priorVotes = report.panelVotes.map(
        (vote) => vote.vote as "AGREED" | "DECLINED",
      );
      const verdict = evaluateDisputePanelVote({
        votes: priorVotes,
        newVote: input.vote,
        localBountyTotalPi: localBounty?.totalBounty ?? null,
      });

      if (verdict.action === "pending") {
        return {
          ok: true as const,
          reportId: report.id,
          autoResolved: false,
          escalatedToAdmin: false,
          resolution: null,
        };
      }
      if (verdict.action === "escalate_admin") {
        const escalated = await tx.treeReport.updateMany({
          where: { id: report.id, status: "PENDING" },
          data: { escalatedToAdmin: true, updatedAt: now },
        });
        if (escalated.count !== 1) {
          throw new Error("Report changed during dispute resolution");
        }
        await tx.disputePanelAssignment.updateMany({
          where: { reportId: report.id, status: "ASSIGNED" },
          data: { status: "EXPIRED", updatedAt: now },
        });
        return {
          ok: true as const,
          reportId: report.id,
          autoResolved: false,
          escalatedToAdmin: true,
          resolution: null,
        };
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
          resolution: verdict.resolution,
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
        verdict.resolution,
        "DISPUTE_PANEL",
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
        throw new Error("Report changed during dispute resolution");
      }
      await applyTreePatch(tx, plan.treeId, plan.treePatch, now);
      const treeFailed =
        plan.treePatch.isAuthentic === false ||
        (plan.treePatch.archivedAt !== undefined &&
          plan.treePatch.archivedAt !== null) ||
        (verdict.resolution === "AGREED" && targetWasAuthentic);
      if (treeFailed) {
        await sweepTreeAdoptionRewards(tx, { treeId: plan.treeId, now });
      }
      await tx.disputePanelAssignment.updateMany({
        where: { reportId: report.id, status: "ASSIGNED" },
        data: { status: "EXPIRED", updatedAt: now },
      });
      const panelistVotes = [
        ...report.panelVotes.map((vote) => ({
          panelistId: vote.panelistId,
          vote: vote.vote as "AGREED" | "DECLINED",
        })),
        { panelistId: input.panelistId, vote: input.vote },
      ];
      const alignedPanelistIds = panelistVotes
        .filter((vote) => vote.vote === verdict.resolution)
        .map((vote) => vote.panelistId);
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
          treeId: tree.id,
          treePlanterId: tree.planterId,
          treeLocalBountyId: tree.localBountyId,
          reporterId: report.reporterId,
          resolution: verdict.resolution,
          milestoneId: report.milestoneId ?? null,
          targetMilestone,
        },
        now,
      );
      return {
        ok: true as const,
        reportId: report.id,
        autoResolved: true,
        escalatedToAdmin: false,
        resolution: verdict.resolution,
        treeWasAuthentic: targetWasAuthentic,
      };
    });
  }

  return { submitDisputePanelVote };
}
