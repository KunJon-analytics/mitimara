import {
  MIN_POLICING_POINTS,
  epochShareWeights,
  verificationV2Config,
} from "@/config/rules";
import { resolveEpochWorkWeights } from "@/lib/epochs/rules";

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
  LocalBountyMode,
  MilestoneStage,
  ReportResolutionSnapshot,
  ReportableTree,
  Reporter,
  TreePolicingStorePort,
  TreeResult,
  TreeStatus,
} from "../types";
import {
  cloneDate,
  failure,
  type InMemoryTreeMilestone,
  type InMemoryTreeState,
  type InMemoryTreeUser,
} from "./state";
import {
  applyEpochShareRevocations,
  applyEpochShares,
  applyReportResolutionPlan,
  applyUserPoints,
  applyUserTrustUpdates,
  countVerifiedMilestonesForTree,
  findOpenEpoch,
  findPendingReportByTreeId,
  findReward,
  findTrancheReward,
  milestoneVerificationsFor,
  sweepAdoptionRewardsForTree,
  treeMilestones,
  treeVerifications,
  userTrustTier,
} from "./state-ops";

function settleStatus(
  status: string,
): status is "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE" {
  return status === "VERIFIED_AUTHENTIC" || status === "VERIFIED_FAKE";
}

function findSettledTarget(
  state: InMemoryTreeState,
  treeId: string,
  milestoneId: string | null,
): {
  id: string;
  status: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
  stage: string;
} | null {
  if (milestoneId !== null) {
    const milestone = state.milestones.get(milestoneId);
    if (
      milestone &&
      milestone.treeId === treeId &&
      settleStatus(milestone.status)
    ) {
      return {
        id: milestone.id,
        status: milestone.status,
        stage: milestone.stage,
      };
    }
    return null;
  }
  const candidates = treeMilestones(state, treeId)
    .filter((milestone) => settleStatus(milestone.status))
    .sort((a, b) => {
      const aTime = (a.verifiedAt ?? a.createdAt).getTime();
      const bTime = (b.verifiedAt ?? b.createdAt).getTime();
      if (aTime !== bTime) {
        return bTime - aTime;
      }
      return b.id.localeCompare(a.id);
    });
  const latest = candidates[0];
  return latest && settleStatus(latest.status)
    ? { id: latest.id, status: latest.status, stage: latest.stage }
    : null;
}

function applyReportResolutionTrustMirror(
  state: InMemoryTreeState,
  input: {
    treeId: string;
    reporterId: string;
    resolution: "AGREED" | "DECLINED";
    milestoneId: string | null;
  },
  now: Date,
): void {
  const target =
    input.resolution === "AGREED"
      ? findSettledTarget(state, input.treeId, input.milestoneId)
      : null;

  const verifications =
    input.resolution === "AGREED" && target
      ? [...state.milestoneVerifications.values()]
          .filter((verification) => verification.milestoneId === target.id)
          .map((verification) => ({
            verifierId: verification.verifierId,
            treeIsAuthentic: verification.treeIsAuthentic,
          }))
      : [];

  const plan = planReportResolutionTrust({
    resolution: input.resolution,
    reporterId: input.reporterId,
    milestone: target,
    verifications,
  });

  if (plan.milestoneFlip && target) {
    const milestone = state.milestones.get(target.id);
    if (milestone) {
      state.milestones.set(milestone.id, {
        ...milestone,
        status: plan.milestoneFlip.nextStatus,
        updatedAt: cloneDate(now),
      });
    }
    if (plan.milestoneFlip.nextStatus === "VERIFIED_FAKE") {
      const tree = state.trees.get(input.treeId);
      if (tree) {
        applyEpochShareRevocations(state, target.id, now, {
          planterId: tree.planterId,
          stage: (milestone?.stage ??
            target.stage) as InMemoryTreeMilestone["stage"],
          treeLocalBountyId: tree.localBountyId,
        });
      } else {
        applyEpochShareRevocations(state, target.id, now);
      }
      const downstreamStages: readonly MilestoneStage[] =
        target.stage === "PLANTING"
          ? ["SURVIVAL_90D", "SURVIVAL_365D"]
          : target.stage === "SURVIVAL_90D"
            ? ["SURVIVAL_365D"]
            : [];
      if (downstreamStages.length > 0) {
        const tree = state.trees.get(input.treeId);
        for (const downstream of treeMilestones(state, input.treeId)) {
          if (
            downstream.status === "VERIFIED_AUTHENTIC" &&
            downstreamStages.includes(downstream.stage)
          ) {
            applyEpochShareRevocations(
              state,
              downstream.id,
              now,
              downstream.stage === "SURVIVAL_90D" && tree
                ? {
                    planterId: tree.planterId,
                    stage: "SURVIVAL_90D",
                    treeLocalBountyId: tree.localBountyId,
                  }
                : undefined,
            );
          }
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
    applyUserTrustUpdates(state, trustUpdates, undefined, now);
  }
}

function loadAdditionalTrancheReversals(
  state: InMemoryTreeState,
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
): AdditionalTrancheReversalSnapshot[] {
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
  const localBountyId = input.localBountyId;
  const milestones = treeMilestones(state, input.treeId).filter(
    (milestone) =>
      milestone.status === "VERIFIED_AUTHENTIC" &&
      stages.includes(milestone.stage),
  );
  if (milestones.length === 0) {
    return [];
  }
  return milestones.map((milestone) => {
    const planterTranche = findTrancheReward(
      state,
      localBountyId,
      input.planterId,
      milestone.stage,
    );
    return {
      stage: milestone.stage,
      planterTrancheReward: planterTranche
        ? {
            isClaimed: planterTranche.isClaimed,
            treesPlanted: planterTranche.treesPlanted,
          }
        : null,
      verifications: milestoneVerificationsFor(state, milestone.id).map(
        (verification) => {
          const tranche = findTrancheReward(
            state,
            localBountyId,
            verification.verifierId,
            milestone.stage,
          );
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
        },
      ),
    };
  });
}

function buildMilestoneTrancheVerifications(
  state: InMemoryTreeState,
  tree: { localBountyId: string | null },
  milestoneId: string | null,
  stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D" | null,
) {
  if (milestoneId === null) {
    return [];
  }
  return milestoneVerificationsFor(state, milestoneId).map((verification) => {
    const tranche =
      tree.localBountyId !== null && stage !== null
        ? findTrancheReward(
            state,
            tree.localBountyId,
            verification.verifierId,
            stage,
          )
        : undefined;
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
  });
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

function isEligiblePanelist(user: InMemoryTreeUser, now: Date): boolean {
  const tier = userTrustTier(user);
  if (tier !== "STEWARD" && tier !== "GUARDIAN") {
    return false;
  }
  const suspended = user.stewardSuspendedUntil ?? null;
  return suspended === null || suspended.getTime() <= now.getTime();
}

const DAY_MS = 24 * 60 * 60 * 1000;

function pairwiseCount30d(
  state: InMemoryTreeState,
  panelistId: string,
  planterId: string,
  now: Date,
): number {
  const windowStart = now.getTime() - 30 * DAY_MS;
  let count = 0;
  for (const verification of state.milestoneVerifications.values()) {
    if (
      verification.verifierId !== panelistId ||
      verification.createdAt.getTime() < windowStart
    ) {
      continue;
    }
    const milestone = state.milestones.get(verification.milestoneId);
    if (!milestone) {
      continue;
    }
    const tree = state.trees.get(milestone.treeId);
    if (tree && tree.planterId === planterId) {
      count += 1;
    }
  }
  return count;
}

export function createInMemoryPolicingStore(
  state: InMemoryTreeState,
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
    return state.runSerializable<
      TreeResult<{
        reportId: string;
        reporterUsername: string;
        treeIsAuthentic: boolean;
      }>
    >(
      () => {
        const tree = state.trees.get(input.treeId);
        let targetMilestone: Readonly<{
          id: string;
          stage: MilestoneStage;
          status: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
          verifications: readonly Readonly<{ verifierId: string }>[];
        }> | null = null;
        if (
          tree &&
          input.milestoneId !== undefined &&
          input.milestoneId.length > 0
        ) {
          const milestone = state.milestones.get(input.milestoneId);
          if (!milestone || milestone.treeId !== tree.id) {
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
            verifications: milestoneVerificationsFor(
              state,
              milestone.id,
            ).map((verification) => ({
              verifierId: verification.verifierId,
            })),
          };
        }
        const reportRow = tree
          ? findPendingReportByTreeId(state, tree.id)
          : undefined;
        const user = state.users.get(input.callerId);
        if (
          tree &&
          input.milestoneId !== undefined &&
          input.milestoneId.length > 0 &&
          [...state.reports.values()].some(
            (report) =>
              report.milestoneId === input.milestoneId &&
              report.reporterId === input.callerId,
          )
        ) {
          return failure(
            "already_reported",
            409,
            "This tree has already been reported",
          );
        }
        const verifiedMilestoneCount = tree
          ? countVerifiedMilestonesForTree(state, tree.id) > 0 ||
            tree.status === "MATURED"
            ? Math.max(1, countVerifiedMilestonesForTree(state, tree.id))
            : 0
          : 0;
        const milestoneVerifierIds = tree
          ? treeMilestones(state, tree.id).flatMap((milestone) =>
              [...state.milestoneVerifications.values()]
                .filter(
                  (verification) => verification.milestoneId === milestone.id,
                )
                .map((verification) => ({
                  verifierId: verification.verifierId,
                })),
            )
          : [];
        const reportable: (ReportableTree & {
          status?: TreeStatus;
          archivedAt?: Date | null;
          verifiedMilestoneCount?: number;
        }) | null = tree
          ? {
              isAuthentic: tree.isAuthentic,
              planter: { id: tree.planterId },
              verifications: [
                ...treeVerifications(state, tree.id).map(
                  (verification) => ({
                    verifierId: verification.verifierId,
                  }),
                ),
                ...milestoneVerifierIds,
              ],
              report: reportRow ? { id: reportRow.id } : null,
              status: tree.status,
              archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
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

        let resolvedMilestoneId =
          input.milestoneId && input.milestoneId.length > 0
            ? input.milestoneId
            : null;
        if (resolvedMilestoneId === null) {
          const latest = treeMilestones(state, tree.id)
            .filter(
              (milestone) =>
                milestone.status === "VERIFIED_AUTHENTIC" ||
                milestone.status === "VERIFIED_FAKE",
            )
            .sort((a, b) => {
              const aTime = (a.verifiedAt ?? a.createdAt).getTime();
              const bTime = (b.verifiedAt ?? b.createdAt).getTime();
              if (aTime !== bTime) {
                return bTime - aTime;
              }
              if (a.createdAt.getTime() !== b.createdAt.getTime()) {
                return b.createdAt.getTime() - a.createdAt.getTime();
              }
              return b.id.localeCompare(a.id);
            })[0];
          resolvedMilestoneId = latest?.id ?? null;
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
          milestoneId: resolvedMilestoneId,
          escalatedToAdmin: false,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
        state.trees.set(tree.id, {
          ...tree,
          status: "FLAGGED",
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
      reporterId: string;
      planterId: string;
    }>
  > {
    return state.runSerializable<
      TreeResult<{
        reportId: string;
        treeId: string;
        resolution: "AGREED" | "DECLINED";
        resolver: string;
        treeWasAuthentic: boolean;
        reporterId: string;
        planterId: string;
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

        const reporterUser = state.users.get(report.reporterId);
        const planterUser = state.users.get(tree.planterId);
        const openEpoch = findOpenEpoch(state);
        const targetMilestone = findSettledTarget(
          state,
          tree.id,
          report.milestoneId ?? null,
        );
        const targetWasAuthentic =
          targetMilestone !== null
            ? targetMilestone.status === "VERIFIED_AUTHENTIC"
            : tree.isAuthentic;
        const targetStage = targetMilestone
          ? (targetMilestone.stage as
              | "PLANTING"
              | "SURVIVAL_90D"
              | "SURVIVAL_365D")
          : null;
        const planterReward =
          tree.localBountyId !== null
            ? findReward(state, tree.localBountyId, tree.planterId)
            : undefined;
        const planterTranche =
          tree.localBountyId !== null && targetStage !== null
            ? findTrancheReward(
                state,
                tree.localBountyId,
                tree.planterId,
                targetStage,
              )
            : undefined;
        const bounty =
          tree.localBountyId !== null
            ? state.localBounties.get(tree.localBountyId)
            : undefined;
        const openEpochWeights = openEpoch
          ? resolveEpochWorkWeights(openEpoch.workWeightsJson)
          : null;
        const snapshot: ReportResolutionSnapshot = {
          openEpochId: openEpoch?.id ?? null,
          openEpochWeights,
          report: {
            id: report.id,
            status: report.status,
            reporterId: report.reporterId,
            reporterPolicingPoints: reporterUser?.policingPoints ?? 0,
            milestoneId: report.milestoneId ?? targetMilestone?.id ?? null,
            milestoneStage: targetStage,
            milestoneStatus: targetMilestone?.status ?? null,
          },
          tree: {
            id: tree.id,
            status: tree.status,
            isAuthentic: tree.isAuthentic,
            archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
            planterId: tree.planterId,
            planterPoints: planterUser?.points ?? 0,
            localBountyId: tree.localBountyId,
            bountyMode: bounty?.mode ?? null,
            rewardClaimed: tree.rewardClaimed,
            planterBountyReward: planterReward
              ? {
                  isClaimed: planterReward.isClaimed,
                  treesPlanted: planterReward.treesPlanted,
                }
              : null,
            planterTrancheReward: planterTranche
              ? {
                  isClaimed: planterTranche.isClaimed,
                  treesPlanted: planterTranche.treesPlanted,
                }
              : null,
            milestones: treeMilestones(state, tree.id).map((milestone) => ({
              stage: milestone.stage,
              status: milestone.status,
              legacyGrandfathered: milestone.legacyGrandfathered,
            })),
          },
          verifications: treeVerifications(state, tree.id).map((verification) => {
            const reward =
              tree.localBountyId !== null
                ? findReward(state, tree.localBountyId, verification.verifierId)
                : undefined;
            const tranche =
              tree.localBountyId !== null && targetStage !== null
                ? findTrancheReward(
                    state,
                    tree.localBountyId,
                    verification.verifierId,
                    targetStage,
                  )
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
              trancheReward: tranche
                ? {
                    isClaimed: tranche.isClaimed,
                    treesVerified: tranche.treesVerified,
                  }
                : null,
            };
          }),
          milestoneVerifications: buildMilestoneTrancheVerifications(
            state,
            tree,
            targetMilestone?.id ?? null,
            targetStage,
          ),
          additionalTrancheReversals: loadAdditionalTrancheReversals(state, {
            treeId: tree.id,
            planterId: tree.planterId,
            localBountyId: tree.localBountyId,
            bountyMode: bounty?.mode ?? null,
            targetWasAuthentic,
            resolution: input.resolution,
            reportMilestoneId: report.milestoneId ?? null,
            targetStage,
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
        const treeFailed =
          plan.treePatch.isAuthentic === false ||
          (plan.treePatch.archivedAt !== undefined &&
            plan.treePatch.archivedAt !== null) ||
          (input.resolution === "AGREED" && targetWasAuthentic);
        if (treeFailed) {
          sweepAdoptionRewardsForTree(state, plan.treeId, now);
        }
        for (const assignment of [...state.disputePanelAssignments.values()]) {
          if (
            assignment.reportId === report.id &&
            assignment.status === "ASSIGNED"
          ) {
            state.disputePanelAssignments.set(assignment.id, {
              ...assignment,
              status: "EXPIRED",
              updatedAt: cloneDate(now),
            });
          }
        }
        const alignedPanelistIds = [...state.disputePanelVotes.values()]
          .filter(
            (vote) =>
              vote.reportId === report.id && vote.vote === plan.resolution,
          )
          .map((vote) => vote.panelistId);
        if (openEpoch) {
          const alignedShares: EpochShareMint[] = alignedPanelistIds.map(
            (panelistId) => ({
              epochId: openEpoch.id,
              userId: panelistId,
              pool: "POLICING" as const,
              sourceType: "DISPUTE_PANEL" as const,
              sourceId: report.id,
              shares:
                openEpochWeights?.disputePanel ??
                epochShareWeights.disputePanel,
            }),
          );
          applyEpochShares(state, alignedShares, now);
        } else if (alignedPanelistIds.length > 0) {
          applyUserPoints(
            state,
            alignedPanelistIds.map((panelistId) => ({
              userId: panelistId,
              ecosystemDelta: 0,
              policingDelta: 1,
            })),
          );
        }
        applyReportResolutionTrustMirror(
          state,
          {
            treeId: tree.id,
            reporterId: report.reporterId,
            resolution: input.resolution,
            milestoneId: report.milestoneId ?? null,
          },
          now,
        );

        return {
          ok: true,
          reportId: report.id,
          treeId: plan.treeId,
          resolution: plan.resolution,
          resolver: plan.reportPatch.resolver,
          treeWasAuthentic: targetWasAuthentic,
          reporterId: report.reporterId,
          planterId: tree.planterId,
        };
      },
      (result) => result.ok,
    );
  }

  async function claimNextDisputePanelAssignment(
    input: { panelistId: string },
    now: Date,
  ): Promise<TreeResult<DisputePanelAssignmentDto>> {
    return state.runSerializable<TreeResult<DisputePanelAssignmentDto>>(
      () => {
        const user = state.users.get(input.panelistId);
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        if (!isEligiblePanelist(user, now)) {
          return failure(
            "forbidden",
            403,
            "Only active Stewards and Guardians can serve on the dispute panel",
          );
        }
        const existingAssignments = [
          ...state.disputePanelAssignments.values(),
        ].filter((assignment) => assignment.panelistId === user.id);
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
        const candidates = [...state.reports.values()]
          .filter((report) => {
            if (
              report.status !== "PENDING" ||
              report.escalatedToAdmin === true
            ) {
              return false;
            }
            if (
              report.createdAt.getTime() + timeoutMs <=
              now.getTime()
            ) {
              return false;
            }
            if (previouslyAssignedReportIds.has(report.id)) {
              return false;
            }
            if (report.reporterId === user.id) {
              return false;
            }
            const tree = state.trees.get(report.treeId);
            if (!tree || tree.planterId === user.id) {
              return false;
            }
            if (
              treeVerifications(state, tree.id).some(
                (verification) => verification.verifierId === user.id,
              )
            ) {
              return false;
            }
            if (
              [...state.milestoneVerifications.values()].some(
                (verification) =>
                  verification.verifierId === user.id &&
                  state.milestones.get(verification.milestoneId)?.treeId ===
                    tree.id,
              )
            ) {
              return false;
            }
            const votes = [...state.disputePanelVotes.values()].filter(
              (vote) => vote.reportId === report.id,
            );
            if (
              votes.some((vote) => vote.panelistId === user.id)
            ) {
              return false;
            }
            const activeAssigned = [
              ...state.disputePanelAssignments.values(),
            ].filter(
              (assignment) =>
                assignment.reportId === report.id &&
                assignment.status === "ASSIGNED" &&
                assignment.expiresAt.getTime() > now.getTime(),
            ).length;
            if (
              votes.length + activeAssigned >=
              verificationV2Config.disputePanelSize
            ) {
              return false;
            }
            const planter = state.users.get(tree.planterId);
            const reporter = state.users.get(report.reporterId);
            const bounty =
              tree.localBountyId !== null
                ? state.localBounties.get(tree.localBountyId)
                : undefined;
            const collusion = evaluatePanelistCollusion({
              panelistId: user.id,
              panelistUsername: user.username,
              panelistReferrer: user.referrer ?? null,
              tree: {
                planterId: tree.planterId,
                planterUsername: planter?.username ?? "",
                planterReferrer: planter?.referrer ?? null,
                localBounty:
                  bounty?.creatorId !== undefined
                    ? { creatorId: bounty.creatorId }
                    : null,
              },
              reporter: {
                id: report.reporterId,
                username: reporter?.username ?? "",
                referrer: reporter?.referrer ?? null,
              },
              pairwiseCount30d: pairwiseCount30d(
                state,
                user.id,
                tree.planterId,
                now,
              ),
            });
            if (!collusion.ok) {
              return false;
            }
            return true;
          })
          .sort(
            (a, b) =>
              a.createdAt.getTime() - b.createdAt.getTime() ||
              a.id.localeCompare(b.id),
          );
        const report = candidates[0];
        if (!report) {
          return failure("not_found", 404, "No dispute panel cases available");
        }
        const tree = state.trees.get(report.treeId);
        if (!tree) {
          return failure("not_found", 404, "No dispute panel cases available");
        }
        const milestone = report.milestoneId
          ? state.milestones.get(report.milestoneId)
          : undefined;
        const media = [...state.media.values()];
        const milestoneMediaUrls = milestone
          ? media
              .filter(
                (item) =>
                  item.type === "IMAGE" && item.milestoneId === milestone.id,
              )
              .map((item) => item.url)
          : [];
        const treeMediaUrls = media
          .filter((item) => item.type === "IMAGE" && item.treeId === tree.id)
          .map((item) => item.url);
        const mediaUrls = dedupeUrls(
          milestoneMediaUrls.length > 0 ? milestoneMediaUrls : treeMediaUrls,
        );
        const reportDueAt = new Date(report.createdAt.getTime() + timeoutMs);
        const expiresAt = new Date(
          Math.min(
            now.getTime() +
              verificationV2Config.juryAssignmentTtlMinutes * 60 * 1000,
            reportDueAt.getTime(),
          ),
        );
        const assignmentId = state.nextId("panel-assignment", (candidate) =>
          state.disputePanelAssignments.has(candidate),
        );
        state.disputePanelAssignments.set(assignmentId, {
          id: assignmentId,
          reportId: report.id,
          panelistId: user.id,
          status: "ASSIGNED",
          assignedAt: cloneDate(now),
          expiresAt: cloneDate(expiresAt),
          submittedAt: null,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
        return {
          ok: true,
          reportId: report.id,
          expiresAt,
          reportDueAt,
          treeId: tree.id,
          reportText: report.report,
          milestoneStage: milestone?.stage ?? null,
          latitude: tree.latitude,
          longitude: tree.longitude,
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
    return state.runSerializable<TreeResult<DisputePanelVoteResult>>(
      () => {
        const user = state.users.get(input.panelistId);
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        if (!isEligiblePanelist(user, now)) {
          return failure(
            "forbidden",
            403,
            "Only active Stewards and Guardians can vote on the dispute panel",
          );
        }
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
        if (report.escalatedToAdmin === true) {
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
        const tree = state.trees.get(report.treeId);
        if (!tree) {
          return failure("not_found", 404, "Tree not found");
        }
        if (
          report.reporterId === user.id ||
          tree.planterId === user.id ||
          treeVerifications(state, tree.id).some(
            (verification) => verification.verifierId === user.id,
          ) ||
          [...state.milestoneVerifications.values()].some(
            (verification) =>
              verification.verifierId === user.id &&
              state.milestones.get(verification.milestoneId)?.treeId ===
                tree.id,
          )
        ) {
          return failure(
            "forbidden",
            403,
            "You cannot judge a dispute you are involved in",
          );
        }
        const planter = state.users.get(tree.planterId);
        const reporter = state.users.get(report.reporterId);
        const bountyForCollusion =
          tree.localBountyId !== null
            ? state.localBounties.get(tree.localBountyId)
            : undefined;
        const collusion = evaluatePanelistCollusion({
          panelistId: user.id,
          panelistUsername: user.username,
          panelistReferrer: user.referrer ?? null,
          tree: {
            planterId: tree.planterId,
            planterUsername: planter?.username ?? "",
            planterReferrer: planter?.referrer ?? null,
            localBounty:
              bountyForCollusion?.creatorId !== undefined
                ? { creatorId: bountyForCollusion.creatorId }
                : null,
          },
          reporter: {
            id: report.reporterId,
            username: reporter?.username ?? "",
            referrer: reporter?.referrer ?? null,
          },
          pairwiseCount30d: pairwiseCount30d(
            state,
            user.id,
            tree.planterId,
            now,
          ),
        });
        if (!collusion.ok) {
          return collusion;
        }
        const priorVotes = [...state.disputePanelVotes.values()].filter(
          (vote) => vote.reportId === report.id,
        );
        if (priorVotes.some((vote) => vote.panelistId === user.id)) {
          return failure(
            "already_voted",
            409,
            "You have already voted on this dispute",
          );
        }
        const assignment = [
          ...state.disputePanelAssignments.values(),
        ].find(
          (candidate) =>
            candidate.reportId === report.id &&
            candidate.panelistId === user.id,
        );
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
        state.disputePanelAssignments.set(assignment.id, {
          ...assignment,
          status: "SUBMITTED",
          submittedAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
        const voteId = state.nextId("panel-vote", (candidate) =>
          state.disputePanelVotes.has(candidate),
        );
        state.disputePanelVotes.set(voteId, {
          id: voteId,
          reportId: report.id,
          panelistId: user.id,
          vote: input.vote,
          notes: input.notes,
          createdAt: cloneDate(now),
        });

        const bounty =
          tree.localBountyId !== null
            ? state.localBounties.get(tree.localBountyId)
            : undefined;
        const verdict = evaluateDisputePanelVote({
          votes: priorVotes.map((vote) => vote.vote),
          newVote: input.vote,
          localBountyTotalPi: bounty?.totalBounty ?? null,
        });

        if (verdict.action === "pending") {
          return {
            ok: true,
            reportId: report.id,
            autoResolved: false,
            escalatedToAdmin: false,
            resolution: null,
          };
        }
        if (verdict.action === "escalate_admin") {
          state.reports.set(report.id, {
            ...report,
            escalatedToAdmin: true,
            updatedAt: cloneDate(now),
          });
          for (const other of [...state.disputePanelAssignments.values()]) {
            if (
              other.reportId === report.id &&
              other.status === "ASSIGNED"
            ) {
              state.disputePanelAssignments.set(other.id, {
                ...other,
                status: "EXPIRED",
                updatedAt: cloneDate(now),
              });
            }
          }
          return {
            ok: true,
            reportId: report.id,
            autoResolved: false,
            escalatedToAdmin: true,
            resolution: null,
          };
        }

        const reporterUser = state.users.get(report.reporterId);
        const planterUser = state.users.get(tree.planterId);
        const openEpoch = findOpenEpoch(state);
        const targetMilestone = findSettledTarget(
          state,
          tree.id,
          report.milestoneId ?? null,
        );
        const targetWasAuthentic =
          targetMilestone !== null
            ? targetMilestone.status === "VERIFIED_AUTHENTIC"
            : tree.isAuthentic;
        const targetStage = targetMilestone
          ? (targetMilestone.stage as
              | "PLANTING"
              | "SURVIVAL_90D"
              | "SURVIVAL_365D")
          : null;
        const planterReward =
          tree.localBountyId !== null
            ? findReward(state, tree.localBountyId, tree.planterId)
            : undefined;
        const planterTranche =
          tree.localBountyId !== null && targetStage !== null
            ? findTrancheReward(
                state,
                tree.localBountyId,
                tree.planterId,
                targetStage,
              )
            : undefined;
        const localBountyRecord =
          tree.localBountyId !== null
            ? state.localBounties.get(tree.localBountyId)
            : undefined;
        const openEpochWeights = openEpoch
          ? resolveEpochWorkWeights(openEpoch.workWeightsJson)
          : null;
        const snapshot: ReportResolutionSnapshot = {
          openEpochId: openEpoch?.id ?? null,
          openEpochWeights,
          report: {
            id: report.id,
            status: report.status,
            reporterId: report.reporterId,
            reporterPolicingPoints: reporterUser?.policingPoints ?? 0,
            milestoneId: report.milestoneId ?? targetMilestone?.id ?? null,
            milestoneStage: targetStage,
            milestoneStatus: targetMilestone?.status ?? null,
          },
          tree: {
            id: tree.id,
            status: tree.status,
            isAuthentic: tree.isAuthentic,
            archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
            planterId: tree.planterId,
            planterPoints: planterUser?.points ?? 0,
            localBountyId: tree.localBountyId,
            bountyMode: localBountyRecord?.mode ?? null,
            rewardClaimed: tree.rewardClaimed,
            planterBountyReward: planterReward
              ? {
                  isClaimed: planterReward.isClaimed,
                  treesPlanted: planterReward.treesPlanted,
                }
              : null,
            planterTrancheReward: planterTranche
              ? {
                  isClaimed: planterTranche.isClaimed,
                  treesPlanted: planterTranche.treesPlanted,
                }
              : null,
            milestones: treeMilestones(state, tree.id).map((milestone) => ({
              stage: milestone.stage,
              status: milestone.status,
              legacyGrandfathered: milestone.legacyGrandfathered,
            })),
          },
          verifications: treeVerifications(state, tree.id).map(
            (verification) => {
              const reward =
                tree.localBountyId !== null
                  ? findReward(
                      state,
                      tree.localBountyId,
                      verification.verifierId,
                    )
                  : undefined;
              const tranche =
                tree.localBountyId !== null && targetStage !== null
                  ? findTrancheReward(
                      state,
                      tree.localBountyId,
                      verification.verifierId,
                      targetStage,
                    )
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
                trancheReward: tranche
                  ? {
                      isClaimed: tranche.isClaimed,
                      treesVerified: tranche.treesVerified,
                    }
                  : null,
              };
            },
          ),
          milestoneVerifications: buildMilestoneTrancheVerifications(
            state,
            tree,
            targetMilestone?.id ?? null,
            targetStage,
          ),
          additionalTrancheReversals: loadAdditionalTrancheReversals(state, {
            treeId: tree.id,
            planterId: tree.planterId,
            localBountyId: tree.localBountyId,
            bountyMode: localBountyRecord?.mode ?? null,
            targetWasAuthentic,
            resolution: verdict.resolution,
            reportMilestoneId: report.milestoneId ?? null,
            targetStage,
          }),
        };
        const plan = planReportResolution(
          snapshot,
          verdict.resolution,
          "DISPUTE_PANEL",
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
        const treeFailed =
          plan.treePatch.isAuthentic === false ||
          (plan.treePatch.archivedAt !== undefined &&
            plan.treePatch.archivedAt !== null) ||
          (verdict.resolution === "AGREED" && targetWasAuthentic);
        if (treeFailed) {
          sweepAdoptionRewardsForTree(state, plan.treeId, now);
        }
        for (const other of [...state.disputePanelAssignments.values()]) {
          if (other.reportId === report.id && other.status === "ASSIGNED") {
            state.disputePanelAssignments.set(other.id, {
              ...other,
              status: "EXPIRED",
              updatedAt: cloneDate(now),
            });
          }
        }
        const panelistVotes = [
          ...priorVotes,
          { panelistId: user.id, vote: input.vote },
        ];
        const alignedPanelistIds = panelistVotes
          .filter((vote) => vote.vote === verdict.resolution)
          .map((vote) => vote.panelistId);
        if (openEpoch) {
          applyEpochShares(
            state,
            alignedPanelistIds.map((panelistId) => ({
              epochId: openEpoch.id,
              userId: panelistId,
              pool: "POLICING" as const,
              sourceType: "DISPUTE_PANEL" as const,
              sourceId: report.id,
              shares:
                openEpochWeights?.disputePanel ??
                epochShareWeights.disputePanel,
            })),
            now,
          );
        } else {
          applyUserPoints(
            state,
            alignedPanelistIds.map((panelistId) => ({
              userId: panelistId,
              ecosystemDelta: 0,
              policingDelta: 1,
            })),
          );
        }
        applyReportResolutionTrustMirror(
          state,
          {
            treeId: tree.id,
            reporterId: report.reporterId,
            resolution: verdict.resolution,
            milestoneId: report.milestoneId ?? null,
          },
          now,
        );
        return {
          ok: true,
          reportId: report.id,
          autoResolved: true,
          escalatedToAdmin: false,
          resolution: verdict.resolution,
          treeWasAuthentic: targetWasAuthentic,
        };
      },
      (result) => result.ok,
    );
  }

  async function releaseDisputePanelAssignment(
    input: { panelistId: string; reportId: string },
    now: Date,
  ): Promise<TreeResult<{ reportId: string }>> {
    return state.runSerializable<TreeResult<{ reportId: string }>>(() => {
      const assignment = [
        ...state.disputePanelAssignments.values(),
      ].find(
        (candidate) =>
          candidate.reportId === input.reportId &&
          candidate.panelistId === input.panelistId,
      );
      if (!assignment) {
        return failure(
          "not_found",
          404,
          "Dispute panel assignment not found",
        );
      }
      if (assignment.status === "EXPIRED") {
        return { ok: true, reportId: input.reportId };
      }
      if (assignment.status !== "ASSIGNED") {
        return failure(
          "assignment_not_active",
          409,
          "This dispute panel assignment is no longer active",
        );
      }
      state.disputePanelAssignments.set(assignment.id, {
        ...assignment,
        status: "EXPIRED",
        updatedAt: cloneDate(now),
      });
      return { ok: true, reportId: input.reportId };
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
