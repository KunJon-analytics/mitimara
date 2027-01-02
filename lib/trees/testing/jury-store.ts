import {
  operationalPointsConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import { resolveEpochWorkWeights } from "@/lib/epochs/rules";

import {
  checkMilestoneQuorum,
  computeEffectiveStake,
  computeSoftCappedRefill,
  computeTrustTier,
  evaluateCollusionGuards,
  evaluateHoneypotOutcome,
  planMilestoneSettlement,
  readMatchesPriorLandmark,
} from "../rules";
import type {
  ExifStatus,
  JuryAssignmentDto,
  JuryVoteResult,
  MilestoneStage,
  TreeLifecycleStorePort,
  TreeResult,
} from "../types";
import {
  applyEpochShares,
  applyMilestoneSettlementPlan,
  buildMilestoneSettlementSnapshot,
  countVerifiedTreesForUser,
  findOpenEpoch,
  milestoneVerificationsFor,
  treeMilestones,
  userTrustTier,
} from "./state-ops";
import {
  cloneDate,
  failure,
  type InMemoryJuryAssignment,
  type InMemoryMilestoneVerification,
  type InMemoryTreeMilestone,
  type InMemoryTreeState,
  type InMemoryTreeUser,
} from "./state";

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function isEligibleJuror(user: InMemoryTreeUser, now: Date): boolean {
  const tier = userTrustTier(user);
  if (tier !== "STEWARD" && tier !== "GUARDIAN") {
    return false;
  }
  const suspendedUntil = user.stewardSuspendedUntil ?? null;
  return suspendedUntil === null || suspendedUntil.getTime() <= now.getTime();
}

function isCollusionFlagActive(
  user: InMemoryTreeUser | undefined,
  now: Date,
): boolean {
  const flaggedUntil = user?.collusionFlaggedUntil ?? null;
  return flaggedUntil !== null && flaggedUntil.getTime() > now.getTime();
}

function sharesActiveCollusionClusterKey(
  steward: InMemoryTreeUser,
  planter: InMemoryTreeUser | undefined,
  now: Date,
): boolean {
  if (!isCollusionFlagActive(steward, now) || !isCollusionFlagActive(planter, now)) {
    return false;
  }
  const stewardClusterKey = steward.collusionClusterKey ?? null;
  return (
    stewardClusterKey !== null &&
    (planter?.collusionClusterKey ?? null) === stewardClusterKey
  );
}

function imagesForMilestone(state: InMemoryTreeState, milestoneId: string) {
  return [...state.media.values()]
    .filter(
      (item) =>
        item.milestoneId === milestoneId &&
        item.type === "IMAGE" &&
        item.url,
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

function priorStages(stage: MilestoneStage): MilestoneStage[] {
  if (stage === "SURVIVAL_90D") {
    return ["PLANTING"];
  }
  if (stage === "SURVIVAL_365D") {
    return ["PLANTING", "SURVIVAL_90D"];
  }
  return [];
}

function buildJuryDto(
  state: InMemoryTreeState,
  assignmentId: string,
  target: InMemoryTreeMilestone,
  expiresAt: Date,
): JuryAssignmentDto {
  const tree = state.trees.get(target.treeId);
  const images = imagesForMilestone(state, target.id);
  const stages = priorStages(target.stage);
  const priorMediaUrls: string[] = [];
  if (tree && stages.length > 0) {
    for (const milestone of treeMilestones(state, tree.id)) {
      if (
        milestone.status === "VERIFIED_AUTHENTIC" &&
        stages.includes(milestone.stage)
      ) {
        priorMediaUrls.push(
          ...imagesForMilestone(state, milestone.id).map((item) => item.url),
        );
      }
    }
  }
  const exifStatus: ExifStatus = images[0]?.exifStatus ?? "UNKNOWN";
  const captureWarnings = Array.from(
    new Set(images.flatMap((item) => item.captureWarnings ?? [])),
  );
  return {
    assignmentId,
    stage: target.stage,
    expiresAt: cloneDate(expiresAt),
    mediaUrls: images.map((item) => item.url),
    priorMediaUrls,
    latitude: tree?.latitude ?? 0,
    longitude: tree?.longitude ?? 0,
    exifStatus,
    contestReason: target.contestReason ?? null,
    aiUnverifiedFlag: target.aiUnverifiedFlag === true,
    captureWarnings,
    gpsAccuracyMeters: images[0]?.gpsAccuracyMeters ?? null,
    matchesPriorLandmark: readMatchesPriorLandmark(target.aiRawSignals),
    hasLandmarkPhoto: images.some((item) => item.isLandmarkPhoto === true),
  };
}

function pairwiseCount30d(
  state: InMemoryTreeState,
  verifierId: string,
  planterId: string,
  now: Date,
): number {
  const windowStart = now.getTime() - 30 * DAY_MS;
  let count = 0;
  for (const verification of state.milestoneVerifications.values()) {
    if (
      verification.verifierId !== verifierId ||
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

export function createInMemoryJuryStore(
  state: InMemoryTreeState,
): Pick<
  TreeLifecycleStorePort,
  "claimNextJuryAssignment" | "submitJuryVote" | "releaseJuryAssignment"
> {
  async function claimNextJuryAssignment(
    input: { stewardId: string; random: () => number },
    now: Date,
  ): Promise<TreeResult<JuryAssignmentDto>> {
    return state.runSerializable<TreeResult<JuryAssignmentDto>>(
      () => {
        const user = state.users.get(input.stewardId);
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        if (!isEligibleJuror(user, now)) {
          return failure(
            "forbidden",
            403,
            "Only active Stewards and Guardians can claim jury assignments",
          );
        }

        const hasActiveAssignment = [...state.juryAssignments.values()].some(
          (assignment) =>
            assignment.stewardId === user.id &&
            assignment.status === "ASSIGNED" &&
            assignment.expiresAt.getTime() > now.getTime(),
        );
        if (hasActiveAssignment) {
          return failure(
            "active_assignment_exists",
            409,
            "You already have an active jury assignment",
          );
        }

        const assignedMilestoneIds = new Set<string>();
        const usedHoneypotIds = new Set<string>();
        for (const assignment of state.juryAssignments.values()) {
          if (assignment.stewardId !== user.id) {
            continue;
          }
          if (assignment.isHoneypot && assignment.honeypotMilestoneId !== null) {
            usedHoneypotIds.add(assignment.honeypotMilestoneId);
          }
          if (
            assignment.status !== "ASSIGNED" &&
            assignment.status !== "SUBMITTED"
          ) {
            continue;
          }
          if (assignment.milestoneId !== null) {
            assignedMilestoneIds.add(assignment.milestoneId);
          }
          if (assignment.honeypotMilestoneId !== null) {
            assignedMilestoneIds.add(assignment.honeypotMilestoneId);
          }
        }

        const resolvedMilestones = [...state.milestones.values()]
          .filter((milestone) => {
            if (
              milestone.status !== "VERIFIED_AUTHENTIC" &&
              milestone.status !== "VERIFIED_FAKE"
            ) {
              return false;
            }
            if (
              assignedMilestoneIds.has(milestone.id) ||
              usedHoneypotIds.has(milestone.id)
            ) {
              return false;
            }
            const tree = state.trees.get(milestone.treeId);
            if (
              !tree ||
              tree.archivedAt !== null ||
              tree.status === "FLAGGED" ||
              tree.planterId === input.stewardId
            ) {
              return false;
            }
            const bounty = tree.localBountyId
              ? state.localBounties.get(tree.localBountyId)
              : undefined;
            if (bounty?.creatorId === input.stewardId) {
              return false;
            }
            if (imagesForMilestone(state, milestone.id).length === 0) {
              return false;
            }
            if (
              milestoneVerificationsFor(state, milestone.id).some(
                (verification) => verification.verifierId === user.id,
              )
            ) {
              return false;
            }
            const planter = state.users.get(tree.planterId);
            if (sharesActiveCollusionClusterKey(user, planter, now)) {
              return false;
            }
            const collusion = evaluateCollusionGuards({
              planterId: tree.planterId,
              planterUsername: planter?.username ?? "",
              planterReferrer: planter?.referrer ?? null,
              verifierId: user.id,
              verifierUsername: user.username,
              verifierReferrer: user.referrer ?? null,
              pairwiseCount30d: pairwiseCount30d(
                state,
                user.id,
                tree.planterId,
                now,
              ),
            });
            return collusion.ok;
          })
          .sort((a, b) => a.id.localeCompare(b.id));

        let selected: InMemoryTreeMilestone | null = null;
        let isHoneypot = false;
        const honeypotRate = isCollusionFlagActive(user, now)
          ? verificationV2Config.collusionFlaggedHoneypotRate
          : verificationV2Config.honeypotRate;
        if (
          input.random() < honeypotRate &&
          resolvedMilestones.length > 0
        ) {
          const index = Math.min(
            resolvedMilestones.length - 1,
            Math.floor(input.random() * resolvedMilestones.length),
          );
          selected = resolvedMilestones[index] ?? null;
          isHoneypot = selected !== null;
        }

        if (!selected) {
          const openMilestones = [...state.milestones.values()]
            .filter((milestone) => {
              if (milestone.status !== "OPEN_JURY") {
                return false;
              }
              if (assignedMilestoneIds.has(milestone.id)) {
                return false;
              }
              const tree = state.trees.get(milestone.treeId);
              if (
                !tree ||
                tree.archivedAt !== null ||
                tree.status === "FLAGGED"
              ) {
                return false;
              }
              if (tree.planterId === input.stewardId) {
                return false;
              }
              const bounty = tree.localBountyId
                ? state.localBounties.get(tree.localBountyId)
                : undefined;
              if (bounty?.creatorId === input.stewardId) {
                return false;
              }
              const submitted = milestoneVerificationsFor(
                state,
                milestone.id,
              );
              if (
                submitted.some(
                  (verification) => verification.verifierId === user.id,
                )
              ) {
                return false;
              }
              const activeAssignedCount = [
                ...state.juryAssignments.values(),
              ].filter(
                (assignment) =>
                  assignment.milestoneId === milestone.id &&
                  assignment.status === "ASSIGNED" &&
                  assignment.expiresAt.getTime() > now.getTime(),
              ).length;
              if (
                submitted.length + activeAssignedCount >=
                verificationV2Config.juryQuorumMaxVerifications
              ) {
                return false;
              }
              const planter = state.users.get(tree.planterId);
              if (sharesActiveCollusionClusterKey(user, planter, now)) {
                return false;
              }
              const collusion = evaluateCollusionGuards({
                planterId: tree.planterId,
                planterUsername: planter?.username ?? "",
                planterReferrer: planter?.referrer ?? null,
                verifierId: user.id,
                verifierUsername: user.username,
                verifierReferrer: user.referrer ?? null,
                pairwiseCount30d: pairwiseCount30d(
                  state,
                  user.id,
                  tree.planterId,
                  now,
                ),
              });
              return collusion.ok;
            })
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
          selected = openMilestones[0] ?? null;
        }

        if (!selected) {
          return failure("not_found", 404, "No jury assignments available");
        }

        const stake = computeEffectiveStake(
          trustTierConfig.baseStakes.JURY_VERIFY,
          userTrustTier(user),
        );
        if (user.points < stake) {
          return failure("insufficient_points", 400, "Insufficient points");
        }

        const assignmentId = state.nextId("jury", (candidate) =>
          state.juryAssignments.has(candidate),
        );
        const expiresAt = new Date(
          now.getTime() +
            verificationV2Config.juryAssignmentTtlMinutes * MINUTE_MS,
        );
        const assignment: InMemoryJuryAssignment = {
          id: assignmentId,
          stewardId: user.id,
          milestoneId: isHoneypot ? null : selected.id,
          honeypotMilestoneId: isHoneypot ? selected.id : null,
          isHoneypot,
          status: "ASSIGNED",
          assignedAt: cloneDate(now),
          expiresAt: cloneDate(expiresAt),
          submittedAt: null,
          passedHoneypot: null,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        };
        state.juryAssignments.set(assignmentId, assignment);

        const dto = buildJuryDto(state, assignmentId, selected, expiresAt);
        return { ok: true, ...dto };
      },
      (result) => result.ok,
    );
  }

  async function submitJuryVote(
    input: {
      stewardId: string;
      assignmentId: string;
      isAuthentic: boolean;
      notes?: string;
    },
    now: Date,
  ): Promise<TreeResult<JuryVoteResult>> {
    return state.runSerializable<TreeResult<JuryVoteResult>>(
      () => {
        const assignment = state.juryAssignments.get(input.assignmentId);
        if (!assignment) {
          return failure("not_found", 404, "Jury assignment not found");
        }
        if (assignment.stewardId !== input.stewardId) {
          return failure(
            "forbidden",
            403,
            "This jury assignment belongs to another steward",
          );
        }
        if (assignment.status !== "ASSIGNED") {
          return failure(
            "assignment_not_active",
            409,
            "This jury assignment is no longer active",
          );
        }
        if (assignment.expiresAt.getTime() <= now.getTime()) {
          return failure(
            "assignment_not_active",
            409,
            "This jury assignment has expired",
          );
        }
        const user = state.users.get(input.stewardId);
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        if (!isEligibleJuror(user, now)) {
          return failure(
            "forbidden",
            403,
            "Only active Stewards and Guardians can vote on jury assignments",
          );
        }

        if (assignment.isHoneypot) {
          const target = assignment.honeypotMilestoneId
            ? state.milestones.get(assignment.honeypotMilestoneId)
            : undefined;
          if (
            !target ||
            (target.status !== "VERIFIED_AUTHENTIC" &&
              target.status !== "VERIFIED_FAKE")
          ) {
            return failure(
              "assignment_not_active",
              409,
              "Honeypot milestone is no longer available",
            );
          }
          const tree = state.trees.get(target.treeId);
          const bounty = tree?.localBountyId
            ? state.localBounties.get(tree.localBountyId)
            : undefined;
          if (bounty?.creatorId === input.stewardId) {
            return failure(
              "forbidden",
              403,
              "Local bounty creators cannot verify trees in their own bounty",
            );
          }
          const expected = target.status === "VERIFIED_AUTHENTIC";
          const passed = input.isAuthentic === expected;
          const thirtyDaysAgo = now.getTime() - 30 * DAY_MS;
          let recentFails30d = 0;
          for (const other of state.juryAssignments.values()) {
            if (
              other.stewardId === user.id &&
              other.isHoneypot &&
              other.status === "SUBMITTED" &&
              other.passedHoneypot === false &&
              other.submittedAt !== null &&
              other.submittedAt.getTime() >= thirtyDaysAgo
            ) {
              recentFails30d += 1;
            }
          }
          const outcome = evaluateHoneypotOutcome({
            passed,
            currentScore: user.trustScore ?? 40,
            recentFails30d,
            now,
          });
          const stake = computeEffectiveStake(
            trustTierConfig.baseStakes.JURY_VERIFY,
            userTrustTier(user),
          );
          if (user.points < stake) {
            return failure("insufficient_points", 400, "Insufficient points");
          }
          const nextSuspendedUntil =
            outcome.suspendUntil ?? user.stewardSuspendedUntil ?? null;
          const remainingAfterStake = user.points - stake;
          const refund = passed ? stake : 0;
          const refill = passed
            ? computeSoftCappedRefill({
                postDebitPoints: remainingAfterStake,
                stakeRefund: stake,
                activityRefill: operationalPointsConfig.verifyRefill,
              })
            : 0;
          const nextPoints = remainingAfterStake + refund + refill;
          const nextTier = computeTrustTier({
            trustScore: outcome.nextScore,
            accurateVerifications: user.accurateVerifications ?? 0,
            totalVerifications: user.totalVerifications ?? 0,
            verifiedTrees: countVerifiedTreesForUser(state, user.id),
            accountCreatedAt: user.createdAt ?? new Date(0),
            stewardSuspendedUntil: nextSuspendedUntil,
            now,
          });
          state.users.set(user.id, {
            ...user,
            points: nextPoints,
            trustScore: outcome.nextScore,
            trustTier: nextTier,
            stewardSuspendedUntil: nextSuspendedUntil,
          });
          state.juryAssignments.set(assignment.id, {
            ...assignment,
            status: "SUBMITTED",
            submittedAt: cloneDate(now),
            passedHoneypot: passed,
            updatedAt: cloneDate(now),
          });
          if (passed) {
            const openEpoch = findOpenEpoch(state);
            if (openEpoch) {
              const openEpochWeights = resolveEpochWorkWeights(
                openEpoch.workWeightsJson,
              );
              applyEpochShares(
                state,
                [
                  {
                    epochId: openEpoch.id,
                    userId: user.id,
                    pool: "WORK",
                    sourceType: "HONEYPOT_PASS",
                    sourceId: assignment.id,
                    shares: openEpochWeights.honeypotPass,
                  },
                ],
                now,
              );
            }
          }
          return {
            ok: true,
            assignmentId: assignment.id,
            outcome: "honeypot_scored",
            passedHoneypot: passed,
            suspendedUntil: outcome.suspendUntil,
            settled: false,
          };
        }

        const milestone = assignment.milestoneId
          ? state.milestones.get(assignment.milestoneId)
          : undefined;
        if (!milestone) {
          return failure("not_found", 404, "Milestone not found");
        }
        const tree = state.trees.get(milestone.treeId);
        if (!tree || tree.archivedAt !== null) {
          return failure("not_found", 404, "Milestone not found");
        }
        if (tree.status === "FLAGGED") {
          return failure(
            "verification_closed",
            409,
            "This tree is flagged under dispute review",
          );
        }
        if (milestone.status !== "OPEN_JURY") {
          return failure(
            "verification_closed",
            409,
            "This milestone is not open for jury review",
          );
        }
        const bounty = tree.localBountyId
          ? state.localBounties.get(tree.localBountyId)
          : undefined;
        if (bounty?.creatorId === input.stewardId) {
          return failure(
            "forbidden",
            403,
            "Local bounty creators cannot verify trees in their own bounty",
          );
        }
        const existing = milestoneVerificationsFor(state, milestone.id);
        if (
          existing.some(
            (verification) => verification.verifierId === input.stewardId,
          )
        ) {
          return failure(
            "already_verified",
            409,
            "You have already verified this milestone",
          );
        }

        const stake = computeEffectiveStake(
          trustTierConfig.baseStakes.JURY_VERIFY,
          userTrustTier(user),
        );
        if (user.points < stake) {
          return failure("insufficient_points", 400, "Insufficient points");
        }
        state.users.set(user.id, { ...user, points: user.points - stake });
        const verificationId = state.nextId("mver", (candidate) =>
          state.milestoneVerifications.has(candidate),
        );
        const verification: InMemoryMilestoneVerification = {
          id: verificationId,
          milestoneId: milestone.id,
          verifierId: user.id,
          channel: "STEWARD_JURY",
          treeIsAuthentic: input.isAuthentic,
          verifierLatitude: null,
          verifierLongitude: null,
          distanceMeters: null,
          stakeDebited: stake,
          additionalInfo: input.notes ?? null,
          rewardSettled: false,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        };
        state.milestoneVerifications.set(verificationId, verification);
        state.juryAssignments.set(assignment.id, {
          ...assignment,
          status: "SUBMITTED",
          submittedAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });

        const quorum = checkMilestoneQuorum(
          existing.map((item) => item.treeIsAuthentic),
          input.isAuthentic,
          "OPEN_JURY",
        );
        if (quorum.status !== "complete") {
          if (
            milestone.stage === "PLANTING" &&
            (tree.status === "PLANTED" || tree.status === "LISTED")
          ) {
            state.trees.set(tree.id, {
              ...tree,
              status: "VERIFYING",
              updatedAt: cloneDate(now),
            });
          }
          return {
            ok: true,
            assignmentId: assignment.id,
            outcome: "submitted",
            settled: false,
            milestoneStatus: "OPEN_JURY",
            treeId: tree.id,
          };
        }

        const outcomeStatus: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE" =
          quorum.result ? "VERIFIED_AUTHENTIC" : "VERIFIED_FAKE";
        const snapshot = buildMilestoneSettlementSnapshot(
          state,
          milestone,
          tree,
          outcomeStatus,
        );
        const plan = planMilestoneSettlement(snapshot, now);
        state.milestones.set(milestone.id, {
          ...milestone,
          status: outcomeStatus,
          verifiedAt: cloneDate(plan.milestonePatch.verifiedAt),
          updatedAt: cloneDate(now),
        });
        const applied = applyMilestoneSettlementPlan(
          state,
          plan,
          snapshot,
          now,
        );

        return {
          ok: true,
          assignmentId: assignment.id,
          outcome: "submitted",
          settled: true,
          milestoneStatus: outcomeStatus,
          treeId: tree.id,
          milestoneId: milestone.id,
          planterId: tree.planterId,
          referralActivation: applied.referralActivation,
          adoptionNotifications: applied.adoptionNotifications,
        };
      },
      (result) => result.ok,
    );
  }

  async function releaseJuryAssignment(
    input: { stewardId: string; assignmentId: string },
    now: Date,
  ): Promise<TreeResult<{ assignmentId: string }>> {
    return state.runSerializable<TreeResult<{ assignmentId: string }>>(
      () => {
        const assignment = state.juryAssignments.get(input.assignmentId);
        if (!assignment) {
          return failure("not_found", 404, "Jury assignment not found");
        }
        if (assignment.stewardId !== input.stewardId) {
          return failure(
            "forbidden",
            403,
            "This jury assignment belongs to another steward",
          );
        }
        if (assignment.status !== "ASSIGNED") {
          return failure(
            "assignment_not_active",
            409,
            "This jury assignment is no longer active",
          );
        }
        state.juryAssignments.set(assignment.id, {
          ...assignment,
          status: "EXPIRED",
          expiresAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
        return { ok: true as const, assignmentId: assignment.id };
      },
      (result) => result.ok,
    );
  }

  return { claimNextJuryAssignment, submitJuryVote, releaseJuryAssignment };
}
