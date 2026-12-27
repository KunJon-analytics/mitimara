import type { Prisma } from "@/generated/prisma/client";
import { MIN_POLICING_POINTS, verificationV2Config } from "@/config/rules";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import {
  evaluateDisputePanelVote,
  evaluateTreeReportEligibility,
  planReportResolution,
  planReportResolutionTrust,
} from "../rules";
import type {
  DisputePanelAssignmentDto,
  DisputePanelVoteResult,
  ReportResolutionSnapshot,
  ReportableTree,
  Reporter,
  TreePolicingStorePort,
  TreeResult,
  TreeStatus,
  TreeFailure,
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
import { applyUserTrustUpdates } from "./milestone-settlement";

async function applyReportResolutionTrustAdjustments(
  tx: Prisma.TransactionClient,
  input: {
    treeId: string;
    reporterId: string;
    resolution: "AGREED" | "DECLINED";
    milestoneId: string | null;
  },
  now: Date,
): Promise<void> {
  let targetMilestone: {
    id: string;
    status: string;
  } | null = null;
  if (input.resolution === "AGREED") {
    if (input.milestoneId !== null) {
      targetMilestone = await tx.treeMilestone.findFirst({
        where: {
          id: input.milestoneId,
          treeId: input.treeId,
        },
        select: { id: true, status: true },
      });
    } else {
      targetMilestone = await tx.treeMilestone.findFirst({
        where: {
          treeId: input.treeId,
          status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
        },
        orderBy: [{ verifiedAt: "desc" }, { createdAt: "desc" }],
        select: { id: true, status: true },
      });
    }
  }

  const settledTarget =
    targetMilestone &&
    (targetMilestone.status === "VERIFIED_AUTHENTIC" ||
      targetMilestone.status === "VERIFIED_FAKE")
      ? {
          id: targetMilestone.id,
          status: targetMilestone.status as
            | "VERIFIED_AUTHENTIC"
            | "VERIFIED_FAKE",
        }
      : null;

  let milestoneVerifications: Array<{
    verifierId: string;
    treeIsAuthentic: boolean;
  }> = [];
  if (input.resolution === "AGREED" && settledTarget) {
    milestoneVerifications = await tx.milestoneVerification.findMany({
      where: { milestoneId: settledTarget.id },
      select: { verifierId: true, treeIsAuthentic: true },
    });
  }

  const plan = planReportResolutionTrust({
    resolution: input.resolution,
    reporterId: input.reporterId,
    milestone: settledTarget,
    verifications: milestoneVerifications,
  });

  if (plan.milestoneFlip && settledTarget) {
    const flipped = await tx.treeMilestone.updateMany({
      where: { id: settledTarget.id, status: settledTarget.status },
      data: { status: plan.milestoneFlip.nextStatus, updatedAt: now },
    });
    if (flipped.count !== 1) {
      throw new Error("Milestone status changed during report resolution");
    }
  }

  const deltas = new Map<string, number>();
  const addDelta = (userId: string, delta: number) => {
    deltas.set(userId, (deltas.get(userId) ?? 0) + delta);
  };
  addDelta(input.reporterId, plan.reporterDelta);
  for (const update of plan.verifierUpdates) {
    addDelta(update.userId, update.delta);
  }
  const trustUpdates = [...deltas.entries()]
    .filter(([, delta]) => delta !== 0)
    .map(([userId, delta]) => ({ userId, delta }));
  if (trustUpdates.length > 0) {
    await applyUserTrustUpdates(tx, trustUpdates, null, now);
  }
}

function dedupeUrls(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const url of urls) {
    if (seen.has(url)) {
      continue;
    }
    seen.add(url);
    result.push(url);
  }
  return result;
}

export function createPolicingStore(
  runSerializable: SerializableRunner,
): TreePolicingStorePort {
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
            status: { in: ["ESTABLISHED", "MATURED"] },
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
          existing.status !== "MATURED"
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

        if (
          tree &&
          input.milestoneId !== undefined &&
          input.milestoneId.length > 0
        ) {
          const milestone = await tx.treeMilestone.findFirst({
            where: { id: input.milestoneId, treeId: tree.id },
            select: { id: true },
          });
          if (!milestone) {
            return failure("invalid_milestone", 400, "Invalid milestone");
          }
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
            ...(input.milestoneId ? { milestoneId: input.milestoneId } : {}),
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
          milestoneId: true,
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

      await applyReportResolutionTrustAdjustments(
        tx,
        {
          treeId: plan.treeId,
          reporterId: report.reporterId,
          resolution: input.resolution,
          milestoneId: report.milestoneId ?? null,
        },
        now,
      );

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

  async function isEligiblePanelist(
    tx: Prisma.TransactionClient,
    panelistId: string,
    now: Date,
  ): Promise<{ ok: true } | TreeFailure> {
    const user = await tx.user.findUnique({
      where: { id: panelistId },
      select: { id: true, trustTier: true, stewardSuspendedUntil: true },
    });
    if (!user) {
      return failure("not_found", 404, "User not found");
    }
    const tier = user.trustTier ?? "SEEDLING";
    const suspended =
      user.stewardSuspendedUntil !== null &&
      user.stewardSuspendedUntil.getTime() > now.getTime();
    if ((tier !== "STEWARD" && tier !== "GUARDIAN") || suspended) {
      return failure(
        "forbidden",
        403,
        "Only active Stewards and Guardians can serve on the dispute panel",
      );
    }
    return { ok: true };
  }

  async function claimNextDisputePanelAssignment(
    input: { panelistId: string },
    now: Date,
  ): Promise<TreeResult<DisputePanelAssignmentDto>> {
    return runSerializable<TreeResult<DisputePanelAssignmentDto>>(
      async (tx) => {
        const eligibility = await isEligiblePanelist(
          tx,
          input.panelistId,
          now,
        );
        if (!eligibility.ok) {
          return eligibility;
        }
        const milestoneTrees = await tx.milestoneVerification.findMany({
          where: { verifierId: input.panelistId },
          select: { milestone: { select: { treeId: true } } },
        });
        const involvedMilestoneTrees = new Set(
          milestoneTrees
            .map((row) => row.milestone?.treeId)
            .filter((treeId): treeId is string => typeof treeId === "string"),
        );
        const reports = await tx.treeReport.findMany({
          where: { status: "PENDING", escalatedToAdmin: false },
          orderBy: { createdAt: "asc" },
          take: 50,
          select: {
            id: true,
            reporterId: true,
            treeId: true,
            report: true,
            milestone: {
              select: {
                stage: true,
                media: {
                  where: { type: "IMAGE" },
                  select: { url: true },
                },
              },
            },
            panelVotes: { select: { panelistId: true } },
            tree: {
              select: {
                planterId: true,
                isAuthentic: true,
                latitude: true,
                longitude: true,
                mediaEvidence: {
                  where: { type: "IMAGE" },
                  select: { url: true },
                },
                verifications: { select: { verifierId: true } },
              },
            },
          },
        });
        const report = reports.find((candidate) => {
          if (!candidate.tree) {
            return false;
          }
          if (candidate.reporterId === input.panelistId) {
            return false;
          }
          if (candidate.tree.planterId === input.panelistId) {
            return false;
          }
          if (
            candidate.tree.verifications.some(
              (verification) => verification.verifierId === input.panelistId,
            )
          ) {
            return false;
          }
          if (involvedMilestoneTrees.has(candidate.treeId)) {
            return false;
          }
          if (
            candidate.panelVotes.some(
              (vote) => vote.panelistId === input.panelistId,
            )
          ) {
            return false;
          }
          return true;
        });
        if (!report || !report.tree) {
          return failure("not_found", 404, "No dispute panel cases available");
        }
        const expiresAt = new Date(
          now.getTime() +
            verificationV2Config.disputePanelTimeoutHours * 60 * 60 * 1000,
        );
        const milestoneMediaUrls =
          report.milestone?.media.map((item) => item.url) ?? [];
        const treeMediaUrls = report.tree.mediaEvidence.map(
          (item) => item.url,
        );
        const mediaUrls = dedupeUrls(
          milestoneMediaUrls.length > 0
            ? milestoneMediaUrls
            : treeMediaUrls,
        );
        return {
          ok: true,
          reportId: report.id,
          expiresAt,
          treeId: report.treeId,
          reportText: report.report,
          treeIsAuthentic: report.tree.isAuthentic,
          milestoneStage: report.milestone?.stage ?? null,
          latitude: report.tree.latitude,
          longitude: report.tree.longitude,
          mediaUrls,
        };
      },
    );
  }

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
      const eligibility = await isEligiblePanelist(tx, input.panelistId, now);
      if (!eligibility.ok) {
        return eligibility;
      }
      const report = await tx.treeReport.findUnique({
        where: { id: input.reportId },
        select: {
          id: true,
          status: true,
          reporterId: true,
          escalatedToAdmin: true,
          milestoneId: true,
          reporter: { select: { policingPoints: true } },
          panelVotes: {
            orderBy: { createdAt: "asc" },
            select: { panelistId: true, vote: true },
          },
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
      if (report.escalatedToAdmin) {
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
        return {
          ok: true as const,
          reportId: report.id,
          autoResolved: false,
          escalatedToAdmin: true,
          resolution: null,
        };
      }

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
      const panelistIds = [
        ...report.panelVotes.map((vote) => vote.panelistId),
        input.panelistId,
      ];
      await applyUserPoints(tx, [
        ...plan.userPoints,
        ...panelistIds.map((panelistId) => ({
          userId: panelistId,
          ecosystemDelta: 0,
          policingDelta: 1,
        })),
      ]);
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
      await applyReportResolutionTrustAdjustments(
        tx,
        {
          treeId: tree.id,
          reporterId: report.reporterId,
          resolution: verdict.resolution,
          milestoneId: report.milestoneId ?? null,
        },
        now,
      );
      return {
        ok: true as const,
        reportId: report.id,
        autoResolved: true,
        escalatedToAdmin: false,
        resolution: verdict.resolution,
      };
    });
  }

  return {
    createReport,
    resolveReport,
    claimNextDisputePanelAssignment,
    submitDisputePanelVote,
  };
}
