import {
  MIN_POLICING_POINTS,
  verificationV2Config,
} from "@/config/rules";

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
} from "../types";
import {
  cloneDate,
  failure,
  type InMemoryTreeState,
  type InMemoryTreeUser,
} from "./state";
import {
  applyReportResolutionPlan,
  applyUserPoints,
  applyUserTrustUpdates,
  countVerifiedMilestonesForTree,
  findPendingReportByTreeId,
  findReward,
  treeMilestones,
  treeVerifications,
  userTrustTier,
} from "./state-ops";

function settleStatus(
  status: string,
): status is "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE" {
  return status === "VERIFIED_AUTHENTIC" || status === "VERIFIED_FAKE";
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
  let target: {
    id: string;
    status: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
  } | null = null;
  if (input.milestoneId !== null) {
    const milestone = state.milestones.get(input.milestoneId);
    if (
      milestone &&
      milestone.treeId === input.treeId &&
      settleStatus(milestone.status)
    ) {
      target = { id: milestone.id, status: milestone.status };
    }
  } else {
    const candidates = treeMilestones(state, input.treeId)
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
    if (latest && settleStatus(latest.status)) {
      target = { id: latest.id, status: latest.status };
    }
  }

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
        if (
          tree &&
          input.milestoneId !== undefined &&
          input.milestoneId.length > 0
        ) {
          const milestone = state.milestones.get(input.milestoneId);
          if (!milestone || milestone.treeId !== tree.id) {
            return failure("invalid_milestone", 400, "Invalid milestone");
          }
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
          milestoneId: input.milestoneId ?? null,
          escalatedToAdmin: false,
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
          treeWasAuthentic,
        };
      },
      (result) => result.ok,
    );
  }

  async function claimNextDisputePanelAssignment(
    input: { panelistId: string },
    now: Date,
  ): Promise<TreeResult<DisputePanelAssignmentDto>> {
    const user = state.users.get(input.panelistId);
    if (!user) {
      return failure("not_found", 404, "User not found");
    }
    if (!isEligiblePanelist(user, now)) {
      return failure(
        "forbidden",
        403,
        "Only active Stewards and Guardians can join the dispute panel",
      );
    }
    const candidates = [...state.reports.values()]
      .filter((report) => {
        if (report.status !== "PENDING" || report.escalatedToAdmin === true) {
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
        if (
          [...state.disputePanelVotes.values()].some(
            (vote) => vote.reportId === report.id && vote.panelistId === user.id,
          )
        ) {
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
    const expiresAt = new Date(
      now.getTime() +
        verificationV2Config.disputePanelTimeoutHours * 60 * 60 * 1000,
    );
    return {
      ok: true,
      reportId: report.id,
      expiresAt,
      treeId: tree.id,
      reportText: report.report,
      treeIsAuthentic: tree.isAuthentic,
      milestoneStage: milestone?.stage ?? null,
      latitude: tree.latitude,
      longitude: tree.longitude,
      mediaUrls,
    };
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
            },
          ),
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
        const panelistIds = [
          ...priorVotes.map((vote) => vote.panelistId),
          user.id,
        ];
        applyUserPoints(
          state,
          panelistIds.map((panelistId) => ({
            userId: panelistId,
            ecosystemDelta: 0,
            policingDelta: 1,
          })),
        );
        return {
          ok: true,
          reportId: report.id,
          autoResolved: true,
          escalatedToAdmin: false,
          resolution: verdict.resolution,
        };
      },
      (result) => result.ok,
    );
  }

  return {
    createReport,
    resolveReport,
    claimNextDisputePanelAssignment,
    submitDisputePanelVote,
  };
}
