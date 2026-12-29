import type { Prisma } from "@/generated/prisma/client";
import type {
  LocalBountyMode,
  MilestoneStage,
} from "@/generated/prisma/enums";
import {
  MIN_POLICING_POINTS,
  epochShareWeights,
  verificationV2Config,
} from "@/config/rules";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import {
  evaluateDisputePanelVote,
  evaluatePanelistCollusion,
  evaluateTreeReportEligibility,
  getAdditionalReversalStages,
  planReportResolution,
  planReportResolutionTrust,
} from "../rules";
import type {
  AdditionalTrancheReversalSnapshot,
  DisputePanelAssignmentDto,
  DisputePanelVoteResult,
  EpochShareMint,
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
  applyEpochShareRevocations,
  applyEpochShares,
  applyTrancheRewards,
  applyTreePatch,
  applyUserPoints,
  applyVerifierRewards,
  failure,
  getOpenEpochId,
  loadBountyRewards,
  loadBountyTrancheRewards,
  type BountyTrancheRewardSnapshot,
  type SerializableRunner,
} from "./shared";
import { applyUserTrustUpdates } from "./milestone-settlement";

const DAY_MS = 24 * 60 * 60 * 1000;

type SettledTargetMilestone = Readonly<{
  id: string;
  status: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
  stage: MilestoneStage;
}>;

async function loadSettledTargetMilestone(
  tx: Prisma.TransactionClient,
  treeId: string,
  milestoneId: string | null,
): Promise<SettledTargetMilestone | null> {
  const target =
    milestoneId !== null
      ? await tx.treeMilestone.findFirst({
          where: { id: milestoneId, treeId },
          select: { id: true, status: true, stage: true },
        })
      : await tx.treeMilestone.findFirst({
          where: {
            treeId,
            status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
          },
          orderBy: [{ verifiedAt: "desc" }, { createdAt: "desc" }],
          select: { id: true, status: true, stage: true },
        });
  if (!target) {
    return null;
  }
  if (
    target.status !== "VERIFIED_AUTHENTIC" &&
    target.status !== "VERIFIED_FAKE"
  ) {
    return null;
  }
  return {
    id: target.id,
    status: target.status,
    stage: target.stage,
  };
}

async function loadAdditionalTrancheReversals(
  tx: Prisma.TransactionClient,
  input: {
    treeId: string;
    planterId: string;
    localBountyId: string | null;
    bountyMode: LocalBountyMode | null;
    targetWasAuthentic: boolean;
    resolution: "AGREED" | "DECLINED";
    reportMilestoneId: string | null;
    targetStage: MilestoneStage | null;
  },
): Promise<AdditionalTrancheReversalSnapshot[]> {
  if (
    input.resolution !== "AGREED" ||
    !input.targetWasAuthentic ||
    input.localBountyId === null ||
    input.bountyMode !== "SURVIVAL_ESCROW" ||
    input.targetStage === null
  ) {
    return [];
  }
  const stages = getAdditionalReversalStages(
    input.reportMilestoneId,
    input.targetStage,
  );
  if (stages.length === 0) {
    return [];
  }
  const milestones = await tx.treeMilestone.findMany({
    where: {
      treeId: input.treeId,
      status: "VERIFIED_AUTHENTIC",
      stage: { in: stages },
    },
    select: {
      id: true,
      stage: true,
      verifications: {
        select: {
          verifierId: true,
          treeIsAuthentic: true,
        },
      },
    },
  });
  if (milestones.length === 0) {
    return [];
  }
  const matchedStages = [...new Set(milestones.map((m) => m.stage))];
  const rewardRows = await tx.bountyTrancheReward.findMany({
    where: {
      localBountyId: input.localBountyId,
      stage: { in: matchedStages },
    },
    select: {
      stage: true,
      userId: true,
      isClaimed: true,
      treesPlanted: true,
      treesVerified: true,
    },
  });
  const rewardsByStage = new Map<
    MilestoneStage,
    Map<string, BountyTrancheRewardSnapshot>
  >();
  for (const row of rewardRows) {
    let stageMap = rewardsByStage.get(row.stage);
    if (!stageMap) {
      stageMap = new Map();
      rewardsByStage.set(row.stage, stageMap);
    }
    stageMap.set(row.userId, {
      isClaimed: row.isClaimed,
      treesPlanted: row.treesPlanted,
      treesVerified: row.treesVerified,
    });
  }
  const entries: AdditionalTrancheReversalSnapshot[] = [];
  for (const milestone of milestones) {
    const tranches =
      rewardsByStage.get(milestone.stage) ??
      new Map<string, BountyTrancheRewardSnapshot>();
    const planterTranche = tranches.get(input.planterId) ?? null;
    entries.push({
      stage: milestone.stage,
      planterTrancheReward: planterTranche
        ? {
            isClaimed: planterTranche.isClaimed,
            treesPlanted: planterTranche.treesPlanted,
          }
        : null,
      verifications: milestone.verifications.map((verification) => {
        const tranche = tranches.get(verification.verifierId) ?? null;
        return {
          verifierId: verification.verifierId,
          treeIsAuthentic: verification.treeIsAuthentic,
          trancheReward: tranche
            ? {
                isClaimed: tranche.isClaimed,
                treesVerified: tranche.treesVerified,
              }
            : null,
        };
      }),
    });
  }
  return entries;
}

async function applyReportResolutionTrustAdjustments(
  tx: Prisma.TransactionClient,
  input: {
    treeId: string;
    treePlanterId: string;
    treeLocalBountyId: string | null;
    reporterId: string;
    resolution: "AGREED" | "DECLINED";
    milestoneId: string | null;
    targetMilestone: SettledTargetMilestone | null;
  },
  now: Date,
): Promise<void> {
  const settledTarget = input.targetMilestone;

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
    if (plan.milestoneFlip.nextStatus === "VERIFIED_FAKE") {
      await applyEpochShareRevocations(tx, settledTarget.id, now, {
        planterId: input.treePlanterId,
        stage: settledTarget.stage,
        treeLocalBountyId: input.treeLocalBountyId,
      });
      const downstreamStages: readonly MilestoneStage[] =
        settledTarget.stage === "PLANTING"
          ? ["SURVIVAL_90D", "SURVIVAL_365D"]
          : settledTarget.stage === "SURVIVAL_90D"
            ? ["SURVIVAL_365D"]
            : [];
      if (downstreamStages.length > 0) {
        const downstreamMilestones = await tx.treeMilestone.findMany({
          where: {
            treeId: input.treeId,
            status: "VERIFIED_AUTHENTIC",
            stage: { in: [...downstreamStages] },
          },
          select: { id: true, stage: true },
        });
        for (const milestone of downstreamMilestones) {
          await applyEpochShareRevocations(
            tx,
            milestone.id,
            now,
            milestone.stage === "SURVIVAL_90D"
              ? {
                  planterId: input.treePlanterId,
                  stage: "SURVIVAL_90D",
                  treeLocalBountyId: input.treeLocalBountyId,
                }
              : undefined,
          );
        }
      }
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
      const openEpochId = await getOpenEpochId(tx);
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
              shares: epochShareWeights.disputePanel,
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
      };
    });
  }

  type PanelistUser = Readonly<{
    id: string;
    username: string;
    referrer: string | null;
    trustTier: "STEWARD" | "GUARDIAN";
  }>;

  async function loadEligiblePanelist(
    tx: Prisma.TransactionClient,
    panelistId: string,
    now: Date,
  ): Promise<{ ok: true; user: PanelistUser } | TreeFailure> {
    const user = await tx.user.findUnique({
      where: { id: panelistId },
      select: {
        id: true,
        username: true,
        referrer: true,
        trustTier: true,
        stewardSuspendedUntil: true,
      },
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
    return {
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        referrer: user.referrer ?? null,
        trustTier: tier,
      },
    };
  }

  async function claimNextDisputePanelAssignment(
    input: { panelistId: string },
    now: Date,
  ): Promise<TreeResult<DisputePanelAssignmentDto>> {
    try {
      return await runSerializable<TreeResult<DisputePanelAssignmentDto>>(
        async (tx) => {
          const eligibility = await loadEligiblePanelist(
            tx,
            input.panelistId,
            now,
          );
          if (!eligibility.ok) {
            return eligibility;
          }
          const user = eligibility.user;
          const existingAssignments = await tx.disputePanelAssignment.findMany({
            where: { panelistId: user.id },
            select: { reportId: true, status: true, expiresAt: true },
          });
          if (
            existingAssignments.some(
              (assignment) =>
                assignment.status === "ASSIGNED" &&
                assignment.expiresAt.getTime() > now.getTime(),
            )
          ) {
            return failure(
              "active_assignment_exists",
              409,
              "You already have an active dispute panel assignment",
            );
          }
          const previouslyAssignedReportIds = new Set(
            existingAssignments.map((assignment) => assignment.reportId),
          );
          const timeoutMs =
            verificationV2Config.disputePanelTimeoutHours * 60 * 60 * 1000;
          const cutoff = new Date(now.getTime() - timeoutMs);
          const reports = await tx.treeReport.findMany({
            where: {
              status: "PENDING",
              escalatedToAdmin: false,
              createdAt: { gt: cutoff },
            },
            orderBy: { createdAt: "asc" },
            take: 50,
            select: {
              id: true,
              reporterId: true,
              treeId: true,
              report: true,
              createdAt: true,
              reporter: {
                select: { username: true, referrer: true },
              },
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
              panelAssignments: {
                where: { status: "ASSIGNED", expiresAt: { gt: now } },
                select: { id: true },
              },
              tree: {
                select: {
                  planterId: true,
                  latitude: true,
                  longitude: true,
                  localBounty: { select: { creatorId: true } },
                  planter: { select: { username: true, referrer: true } },
                  mediaEvidence: {
                    where: { type: "IMAGE" },
                    select: { url: true },
                  },
                  verifications: { select: { verifierId: true } },
                },
              },
            },
          });
          const candidateTreeIds = [
            ...new Set(reports.map((report) => report.treeId)),
          ];
          const milestoneRows =
            candidateTreeIds.length === 0
              ? []
              : await tx.milestoneVerification.findMany({
                  where: {
                    verifierId: input.panelistId,
                    milestone: { treeId: { in: candidateTreeIds } },
                  },
                  select: { milestone: { select: { treeId: true } } },
                });
          const involvedMilestoneTrees = new Set(
            milestoneRows
              .map((row) => row.milestone?.treeId)
              .filter(
                (treeId): treeId is string => typeof treeId === "string",
              ),
          );
          const windowStart = new Date(now.getTime() - 30 * DAY_MS);
          const recentVerifications = await tx.milestoneVerification.findMany({
            where: {
              verifierId: input.panelistId,
              createdAt: { gte: windowStart },
            },
            select: {
              milestone: {
                select: { tree: { select: { planterId: true } } },
              },
            },
          });
          const pairwiseByPlanter = new Map<string, number>();
          for (const row of recentVerifications) {
            const planterId = row.milestone?.tree?.planterId;
            if (typeof planterId !== "string") {
              continue;
            }
            pairwiseByPlanter.set(
              planterId,
              (pairwiseByPlanter.get(planterId) ?? 0) + 1,
            );
          }
          const report = reports.find((candidate) => {
            if (!candidate.tree) {
              return false;
            }
            if (previouslyAssignedReportIds.has(candidate.id)) {
              return false;
            }
            if (
              candidate.createdAt.getTime() + timeoutMs <=
              now.getTime()
            ) {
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
                (verification) =>
                  verification.verifierId === input.panelistId,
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
            if (
              candidate.panelVotes.length +
                (candidate.panelAssignments ?? []).length >=
              verificationV2Config.disputePanelSize
            ) {
              return false;
            }
            const collusion = evaluatePanelistCollusion({
              panelistId: user.id,
              panelistUsername: user.username,
              panelistReferrer: user.referrer,
              tree: {
                planterId: candidate.tree.planterId,
                planterUsername: candidate.tree.planter.username,
                planterReferrer: candidate.tree.planter.referrer,
                localBounty: candidate.tree.localBounty
                  ? { creatorId: candidate.tree.localBounty.creatorId }
                  : null,
              },
              reporter: {
                id: candidate.reporterId,
                username: candidate.reporter.username,
                referrer: candidate.reporter.referrer,
              },
              pairwiseCount30d:
                pairwiseByPlanter.get(candidate.tree.planterId) ?? 0,
            });
            return collusion.ok;
          });
          if (!report || !report.tree) {
            return failure(
              "not_found",
              404,
              "No dispute panel cases available",
            );
          }
          const reportDueAt = new Date(report.createdAt.getTime() + timeoutMs);
          const expiresAt = new Date(
            Math.min(
              now.getTime() +
                verificationV2Config.juryAssignmentTtlMinutes * 60 * 1000,
              reportDueAt.getTime(),
            ),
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
          await tx.disputePanelAssignment.create({
            data: {
              reportId: report.id,
              panelistId: user.id,
              status: "ASSIGNED",
              assignedAt: now,
              expiresAt,
              createdAt: now,
              updatedAt: now,
            },
            select: { id: true },
          });
          return {
            ok: true as const,
            reportId: report.id,
            expiresAt,
            reportDueAt,
            treeId: report.treeId,
            reportText: report.report,
            milestoneStage: report.milestone?.stage ?? null,
            latitude: report.tree.latitude,
            longitude: report.tree.longitude,
            mediaUrls,
          };
        },
      );
    } catch (error) {
      if (isP2002Error(error)) {
        // disputePanelAssignment.create (@@unique([reportId, panelistId])) is the only unique-constrained write in this transaction.
        return failure(
          "active_assignment_exists",
          409,
          "You already have an active dispute panel assignment",
        );
      }
      throw error;
    }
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
      const openEpochId = await getOpenEpochId(tx);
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
              shares: epochShareWeights.disputePanel,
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

  async function releaseDisputePanelAssignment(
    input: { panelistId: string; reportId: string },
    now: Date,
  ): Promise<TreeResult<{ reportId: string }>> {
    return runSerializable<TreeResult<{ reportId: string }>>(async (tx) => {
      const assignment = await tx.disputePanelAssignment.findUnique({
        where: {
          reportId_panelistId: {
            reportId: input.reportId,
            panelistId: input.panelistId,
          },
        },
        select: { id: true, status: true },
      });
      if (!assignment) {
        return failure(
          "not_found",
          404,
          "Dispute panel assignment not found",
        );
      }
      if (assignment.status === "EXPIRED") {
        return { ok: true as const, reportId: input.reportId };
      }
      if (assignment.status !== "ASSIGNED") {
        return failure(
          "assignment_not_active",
          409,
          "This dispute panel assignment is no longer active",
        );
      }
      const released = await tx.disputePanelAssignment.updateMany({
        where: { id: assignment.id, status: "ASSIGNED" },
        data: { status: "EXPIRED", updatedAt: now },
      });
      if (released.count !== 1) {
        return failure(
          "assignment_not_active",
          409,
          "This dispute panel assignment is no longer active",
        );
      }
      return { ok: true as const, reportId: input.reportId };
    });
  }

  return {
    createReport,
    resolveReport,
    claimNextDisputePanelAssignment,
    submitDisputePanelVote,
    releaseDisputePanelAssignment,
  };
}
