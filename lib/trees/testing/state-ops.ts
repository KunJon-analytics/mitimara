import { treeLogicConfig, verificationV2Config } from "@/config/rules";
import { resolveEpochWorkWeights } from "@/lib/epochs/rules";
import {
  buildAdoptedTreeSurvivalNotification,
  buildAdoptionBonusAvailableNotification,
  type NotificationTriggerPayload,
} from "@/lib/notifications/triggers";
import { STROOP_SCALE, floorToStroops } from "@/lib/payments/rules/u2a";
import { TREE_REWARD_POT_NAME } from "@/lib/pots/constants";

import type {
  BountyRewardAdjustment,
  BountyTrancheRewardAdjustment,
  EpochShareMint,
  EvidenceAuthSnapshot,
  MilestoneSettlementPlan,
  MilestoneSettlementSnapshot,
  MilestoneStage,
  ReferralActivationGrant,
  ReferralActivationPlan,
  ReportResolutionPlan,
  TrustTier,
  UserPointAdjustment,
  VerifierClaimUpdate,
} from "../types";
import {
  clampTrustScore,
  computeEffectiveStake,
  computeTrustTier,
} from "../rules";
import {
  cloneDate,
  type InMemoryBountyTrancheReward,
  type InMemoryEpochShare,
  type InMemoryMedia,
  type InMemoryMilestoneVerification,
  type InMemoryParticipantReward,
  type InMemoryRewardEpoch,
  type InMemoryTree,
  type InMemoryTreeMilestone,
  type InMemoryTreeReport,
  type InMemoryTreeState,
  type InMemoryTreeUser,
  type InMemoryTreeVerification,
} from "./state";
export function countTreeMedia(
  state: InMemoryTreeState,
  treeId: string,
): number {
  let count = 0;
  for (const item of state.media.values()) {
    if (item.treeId === treeId) {
      count += 1;
    }
  }
  return count;
}

const HOUR_MS = 60 * 60 * 1000;

export function buildEvidenceSnapshot(
  state: InMemoryTreeState,
  tree: InMemoryTree,
  now: Date = new Date(),
): EvidenceAuthSnapshot {
  const hasUploadableMilestone =
    tree.status !== "FLAGGED" &&
    treeMilestones(state, tree.id).some((milestone) => {
      if (
        milestone.status !== "AWAITING_EVIDENCE" &&
        milestone.status !== "AI_REJECTED"
      ) {
        return false;
      }
      if (milestone.status === "AI_REJECTED") {
        if (milestone.aiReuploadUsed) {
          return false;
        }
        const graceAnchor = milestone.rejectedAt ?? milestone.updatedAt;
        if (
          now.getTime() - graceAnchor.getTime() >
          verificationV2Config.aiRejectGraceHours * HOUR_MS
        ) {
          return false;
        }
        if (
          milestone.windowClosesAt !== null &&
          now.getTime() > milestone.windowClosesAt.getTime()
        ) {
          return false;
        }
        return true;
      }
      const opensOk =
        milestone.windowOpensAt === null ||
        milestone.windowOpensAt.getTime() <= now.getTime();
      const closesOk =
        milestone.windowClosesAt === null ||
        milestone.windowClosesAt.getTime() >= now.getTime();
      if (!opensOk || !closesOk) {
        return false;
      }
      const imageCount = [...state.media.values()].filter(
        (item) =>
          item.milestoneId === milestone.id && item.type === "IMAGE",
      ).length;
      return imageCount < treeLogicConfig.maxNoOfTreeEvidences;
    });
  return {
    treeId: tree.id,
    planterId: tree.planterId,
    status: tree.status,
    archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
    mediaCount: countTreeMedia(state, tree.id),
    hasUploadableMilestone,
  };
}

export function findReportByTreeId(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryTreeReport | undefined {
  for (const report of state.reports.values()) {
    if (report.treeId === treeId) {
      return report;
    }
  }
  return undefined;
}

export function findPendingReportByTreeId(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryTreeReport | undefined {
  for (const report of state.reports.values()) {
    if (report.treeId === treeId && report.status === "PENDING") {
      return report;
    }
  }
  return undefined;
}

export function treeMilestones(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryTreeMilestone[] {
  return [...state.milestones.values()]
    .filter((milestone) => milestone.treeId === treeId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function milestoneVerificationsFor(
  state: InMemoryTreeState,
  milestoneId: string,
): InMemoryMilestoneVerification[] {
  return [...state.milestoneVerifications.values()]
    .filter((verification) => verification.milestoneId === milestoneId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function treeMilestoneVerifications(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryMilestoneVerification[] {
  const milestoneIds = new Set(
    treeMilestones(state, treeId).map((milestone) => milestone.id),
  );
  return [...state.milestoneVerifications.values()]
    .filter((verification) => milestoneIds.has(verification.milestoneId))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function countVerifiedMilestonesForTree(
  state: InMemoryTreeState,
  treeId: string,
): number {
  let count = 0;
  for (const milestone of state.milestones.values()) {
    if (
      milestone.treeId === treeId &&
      (milestone.status === "VERIFIED_AUTHENTIC" ||
        milestone.status === "VERIFIED_FAKE")
    ) {
      count += 1;
    }
  }
  return count;
}

export function userTrustTier(user: InMemoryTreeUser): TrustTier {
  return user.trustTier ?? "SEEDLING";
}

export function userEffectiveStake(
  user: InMemoryTreeUser,
  baseStake: number,
): number {
  return computeEffectiveStake(baseStake, userTrustTier(user));
}

export function countVerifiedTreesForUser(
  state: InMemoryTreeState,
  userId: string,
): number {
  let count = 0;
  for (const tree of state.trees.values()) {
    if (
      tree.planterId === userId &&
      tree.isAuthentic &&
      (tree.status === "ESTABLISHED" || tree.status === "MATURED")
    ) {
      count += 1;
    }
  }
  return count;
}

export function applyUserTrustUpdates(
  state: InMemoryTreeState,
  updates: readonly Readonly<{ userId: string; delta: number }>[],
  verificationIncrements:
    | ReadonlyMap<string, Readonly<{ accurate: number; total: number }>>
    | undefined,
  now: Date,
): void {
  for (const update of updates) {
    const user = state.users.get(update.userId);
    if (!user) {
      continue;
    }
    const increment = verificationIncrements?.get(update.userId);
    const nextScore = clampTrustScore((user.trustScore ?? 40) + update.delta);
    const accurate = (user.accurateVerifications ?? 0) + (increment?.accurate ?? 0);
    const total = (user.totalVerifications ?? 0) + (increment?.total ?? 0);
    const trustTier = computeTrustTier({
      trustScore: nextScore,
      accurateVerifications: accurate,
      totalVerifications: total,
      verifiedTrees: countVerifiedTreesForUser(state, user.id),
      accountCreatedAt: user.createdAt ?? new Date(0),
      stewardSuspendedUntil: user.stewardSuspendedUntil ?? null,
      now,
    });
    state.users.set(user.id, {
      ...user,
      trustScore: nextScore,
      trustTier,
      accurateVerifications: accurate,
      totalVerifications: total,
    });
  }
}

export function findOpenEpoch(
  state: InMemoryTreeState,
): InMemoryRewardEpoch | undefined {
  let latest: InMemoryRewardEpoch | undefined;
  for (const epoch of state.rewardEpochs.values()) {
    if (epoch.status !== "OPEN") {
      continue;
    }
    if (!latest || epoch.epochNumber > latest.epochNumber) {
      latest = epoch;
    }
  }
  return latest;
}

export function applyEpochShares(
  state: InMemoryTreeState,
  shares: readonly EpochShareMint[],
  now: Date,
): void {
  for (const share of shares) {
    let existing: InMemoryEpochShare | undefined;
    for (const candidate of state.epochShares.values()) {
      if (
        candidate.pool === share.pool &&
        candidate.sourceType === share.sourceType &&
        candidate.sourceId === share.sourceId &&
        candidate.userId === share.userId
      ) {
        existing = candidate;
        break;
      }
    }
    if (existing) {
      if (existing.status === "REVOKED") {
        state.epochShares.set(existing.id, {
          ...existing,
          status: "ACTIVE",
          epochId: share.epochId,
          shares: share.shares,
          updatedAt: cloneDate(now),
        });
      }
      continue;
    }
    const id = state.nextId("epoch-share", (candidate) =>
      state.epochShares.has(candidate),
    );
    state.epochShares.set(id, {
      id,
      epochId: share.epochId,
      userId: share.userId,
      pool: share.pool,
      sourceType: share.sourceType,
      sourceId: share.sourceId,
      shares: share.shares,
      status: "ACTIVE",
      createdAt: cloneDate(now),
      updatedAt: cloneDate(now),
    });
  }
}

export function applyReferralActivation(
  state: InMemoryTreeState,
  activation: ReferralActivationPlan | null,
  now: Date,
): ReferralActivationGrant | null {
  if (activation === null) {
    return null;
  }
  const planter = state.users.get(activation.planterId);
  if (!planter) {
    return null;
  }
  const existingFlag =
    activation.field === "referralActivatedAt"
      ? planter.referralActivatedAt
      : planter.referralSurvivalBonusAt;
  if (existingFlag !== null && existingFlag !== undefined) {
    return null;
  }
  let referrer: InMemoryTreeUser | undefined;
  for (const user of state.users.values()) {
    if (user.username === activation.referrerUsername) {
      referrer = user;
      break;
    }
  }
  if (!referrer || referrer.id === planter.id) {
    return null;
  }
  state.users.set(planter.id, {
    ...planter,
    [activation.field]: cloneDate(now),
  });
  applyEpochShares(
    state,
    [
      {
        epochId: activation.epochId,
        userId: referrer.id,
        pool: activation.pool,
        sourceType: activation.sourceType,
        sourceId: activation.sourceId,
        shares: activation.shares,
      },
    ],
    now,
  );
  return {
    referrerUserId: referrer.id,
    referredUserId: planter.id,
    sourceType: activation.sourceType,
    shares: activation.shares,
  };
}

export function applyEpochShareRevocations(
  state: InMemoryTreeState,
  milestoneId: string,
  now: Date,
  referralScope?: Readonly<{
    planterId: string;
    stage: InMemoryTreeMilestone["stage"];
    treeLocalBountyId: string | null;
  }>,
): void {
  const revocableTypes = new Set([
    "MILESTONE_PLANTING",
    "MILESTONE_90D",
    "MILESTONE_365D",
    "LOCAL_VERIFY",
    "JURY_VERIFY",
  ]);
  for (const share of [...state.epochShares.values()]) {
    if (
      share.sourceId !== milestoneId ||
      share.status !== "ACTIVE" ||
      !revocableTypes.has(share.sourceType)
    ) {
      continue;
    }
    const epoch = state.rewardEpochs.get(share.epochId);
    if (!epoch || epoch.status !== "OPEN") {
      continue;
    }
    state.epochShares.set(share.id, {
      ...share,
      status: "REVOKED",
      updatedAt: cloneDate(now),
    });
  }

  if (
    !referralScope ||
    referralScope.treeLocalBountyId !== null ||
    (referralScope.stage !== "PLANTING" &&
      referralScope.stage !== "SURVIVAL_90D")
  ) {
    return;
  }

  const hasOtherAuthentic = [...state.milestones.values()].some(
    (milestone) => {
      if (
        milestone.id === milestoneId ||
        milestone.stage !== referralScope.stage ||
        milestone.status !== "VERIFIED_AUTHENTIC"
      ) {
        return false;
      }
      const tree = state.trees.get(milestone.treeId);
      return (
        tree !== undefined &&
        tree.planterId === referralScope.planterId &&
        tree.localBountyId === null &&
        tree.archivedAt === null
      );
    },
  );
  if (hasOtherAuthentic) {
    return;
  }

  const sourceType =
    referralScope.stage === "PLANTING"
      ? "REFERRAL_ACTIVATE"
      : "REFERRAL_90D";
  let referralRevokedCount = 0;
  for (const share of [...state.epochShares.values()]) {
    if (
      share.pool !== "REFERRAL" ||
      share.sourceType !== sourceType ||
      share.sourceId !== referralScope.planterId ||
      share.status !== "ACTIVE"
    ) {
      continue;
    }
    const epoch = state.rewardEpochs.get(share.epochId);
    if (!epoch || epoch.status !== "OPEN") {
      continue;
    }
    state.epochShares.set(share.id, {
      ...share,
      status: "REVOKED",
      updatedAt: cloneDate(now),
    });
    referralRevokedCount += 1;
  }
  if (referralRevokedCount > 0) {
    const planter = state.users.get(referralScope.planterId);
    if (planter) {
      state.users.set(planter.id, {
        ...planter,
        ...(referralScope.stage === "PLANTING"
          ? { referralActivatedAt: null }
          : { referralSurvivalBonusAt: null }),
      });
    }
  }
}

export function findTrancheReward(
  state: InMemoryTreeState,
  localBountyId: string,
  userId: string,
  stage: InMemoryTreeMilestone["stage"],
): InMemoryBountyTrancheReward | undefined {
  for (const reward of state.bountyTrancheRewards.values()) {
    if (
      reward.localBountyId === localBountyId &&
      reward.userId === userId &&
      reward.stage === stage
    ) {
      return reward;
    }
  }
  return undefined;
}

export function applyTrancheRewards(
  state: InMemoryTreeState,
  adjustments: readonly BountyTrancheRewardAdjustment[],
  now: Date,
): void {
  for (const adjustment of adjustments) {
    const existing = findTrancheReward(
      state,
      adjustment.localBountyId,
      adjustment.userId,
      adjustment.stage,
    );
    if (adjustment.delta > 0) {
      if (existing) {
        if (existing.isClaimed) {
          continue;
        }
        state.bountyTrancheRewards.set(existing.id, {
          ...existing,
          [adjustment.field]: Math.max(
            0,
            existing[adjustment.field] + adjustment.delta,
          ),
          updatedAt: cloneDate(now),
        });
      } else if (adjustment.createIfMissing) {
        const id = state.nextId("tranche", (candidate) =>
          state.bountyTrancheRewards.has(candidate),
        );
        state.bountyTrancheRewards.set(id, {
          id,
          localBountyId: adjustment.localBountyId,
          userId: adjustment.userId,
          stage: adjustment.stage,
          treesPlanted:
            adjustment.field === "treesPlanted" ? adjustment.delta : 0,
          treesVerified:
            adjustment.field === "treesVerified" ? adjustment.delta : 0,
          isClaimed: false,
          claimedAmount: null,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
      }
      continue;
    }
    if (adjustment.delta < 0) {
      if (!existing || existing.isClaimed) {
        continue;
      }
      state.bountyTrancheRewards.set(existing.id, {
        ...existing,
        [adjustment.field]: Math.max(
          0,
          existing[adjustment.field] + adjustment.delta,
        ),
        updatedAt: cloneDate(now),
      });
    }
  }
}

export type InMemoryMilestoneSettlementApplication = Readonly<{
  referralActivation: ReferralActivationGrant | null;
  adoptionNotifications: NotificationTriggerPayload[];
}>;

function toStroopInteger(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  return Math.round(floorToStroops(amount) * STROOP_SCALE);
}

export function sweepAdoptionRewardsForTree(
  state: InMemoryTreeState,
  treeId: string,
  now: Date,
): number {
  const locked = [...state.adoptionRewards.values()].filter(
    (reward) => reward.treeId === treeId && reward.status === "LOCKED",
  );
  if (locked.length === 0) {
    return 0;
  }
  let totalStroops = 0;
  for (const reward of locked) {
    totalStroops += toStroopInteger(reward.amountPi);
    state.adoptionRewards.set(reward.id, {
      ...reward,
      status: "SWEPT_TO_POTS",
      sweptAt: cloneDate(now),
    });
  }
  const sweptPi = totalStroops / STROOP_SCALE;
  if (sweptPi > 0) {
    const pot = state.pots.get(TREE_REWARD_POT_NAME);
    state.pots.set(TREE_REWARD_POT_NAME, {
      name: TREE_REWARD_POT_NAME,
      balance: (pot?.balance ?? 0) + sweptPi,
    });
  }
  return sweptPi;
}

export function applyAdoptionMilestoneHooks(
  state: InMemoryTreeState,
  input: Readonly<{
    treeId: string;
    stage: MilestoneStage;
    outcome: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE";
    now: Date;
  }>,
): NotificationTriggerPayload[] {
  if (input.outcome === "VERIFIED_FAKE") {
    sweepAdoptionRewardsForTree(state, input.treeId, input.now);
    return [];
  }
  if (input.stage !== "SURVIVAL_90D" && input.stage !== "SURVIVAL_365D") {
    return [];
  }
  const locked = [...state.adoptionRewards.values()]
    .filter(
      (reward) =>
        reward.treeId === input.treeId &&
        reward.stage === input.stage &&
        reward.status === "LOCKED",
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  if (locked.length === 0) {
    return [];
  }
  const tree = state.trees.get(input.treeId);
  const treeName =
    tree?.speciesName?.trim() || tree?.code || input.treeId;
  const notifications: NotificationTriggerPayload[] = [];
  let totalStroops = 0;
  let planterUserId = locked[0].planterUserId;

  for (const reward of locked) {
    state.adoptionRewards.set(reward.id, {
      ...reward,
      status: "CLAIMABLE",
      unlockedAt: cloneDate(input.now),
    });
    const adoption = state.treeAdoptions.get(reward.adoptionId);
    if (adoption) {
      notifications.push(
        buildAdoptedTreeSurvivalNotification({
          userId: adoption.adopterUserId,
          adoptionId: reward.adoptionId,
          treeId: input.treeId,
          treeName,
          stage: input.stage,
        }),
      );
    }
    totalStroops += toStroopInteger(reward.amountPi);
    planterUserId = reward.planterUserId;
  }

  notifications.push(
    buildAdoptionBonusAvailableNotification({
      userId: planterUserId,
      treeId: input.treeId,
      treeName,
      stage: input.stage,
      totalBonusPi: totalStroops / STROOP_SCALE,
    }),
  );

  return notifications;
}

export function applyMilestoneSettlementPlan(
  state: InMemoryTreeState,
  plan: MilestoneSettlementPlan,
  snapshot: MilestoneSettlementSnapshot,
  now: Date,
): InMemoryMilestoneSettlementApplication {
  const milestone = state.milestones.get(plan.milestoneId);
  if (milestone) {
    state.milestones.set(milestone.id, {
      ...milestone,
      status: plan.milestonePatch.status,
      verifiedAt: cloneDate(plan.milestonePatch.verifiedAt),
      updatedAt: cloneDate(now),
    });
  }

  const tree = state.trees.get(plan.treeId);
  const treePatch = plan.treePatch;
  const hasTreePatch =
    treePatch.status !== undefined ||
    treePatch.isAuthentic !== undefined ||
    treePatch.dateVerified !== undefined;
  if (tree && hasTreePatch) {
    state.trees.set(tree.id, {
      ...tree,
      ...(treePatch.status !== undefined ? { status: treePatch.status } : {}),
      ...(treePatch.isAuthentic !== undefined
        ? { isAuthentic: treePatch.isAuthentic }
        : {}),
      ...(treePatch.dateVerified !== undefined
        ? {
            dateVerified:
              treePatch.dateVerified === null
                ? null
                : cloneDate(treePatch.dateVerified),
          }
        : {}),
      updatedAt: cloneDate(now),
    });
  }

  applyUserPoints(state, plan.userPoints);
  for (const reward of plan.verifierRewards) {
    const verification = state.milestoneVerifications.get(
      reward.verificationId,
    );
    if (!verification || verification.verifierId !== reward.verifierId) {
      continue;
    }
    state.milestoneVerifications.set(verification.id, {
      ...verification,
      rewardSettled: reward.rewardSettled,
      updatedAt: cloneDate(now),
    });
  }
  applyBountyRewards(state, plan.bountyRewards, now);
  applyTrancheRewards(state, plan.trancheRewards, now);
  applyEpochShares(state, plan.epochShares, now);
  const referralActivation = applyReferralActivation(
    state,
    plan.referralActivation,
    now,
  );

  const authentic = snapshot.milestone.status === "VERIFIED_AUTHENTIC";
  const increments = new Map<string, { accurate: number; total: number }>();
  for (const verification of snapshot.verifications) {
    if (verification.rewardSettled) {
      continue;
    }
    const current = increments.get(verification.verifierId) ?? {
      accurate: 0,
      total: 0,
    };
    current.total += 1;
    if (verification.treeIsAuthentic === authentic) {
      current.accurate += 1;
    }
    increments.set(verification.verifierId, current);
  }
  applyUserTrustUpdates(state, plan.trustUpdates, increments, now);
  const adoptionNotifications = applyAdoptionMilestoneHooks(state, {
    treeId: plan.treeId,
    stage: snapshot.milestone.stage,
    outcome: snapshot.milestone.status,
    now,
  });
  return { referralActivation, adoptionNotifications };
}

export function buildMilestoneSettlementSnapshot(
  state: InMemoryTreeState,
  milestone: InMemoryTreeMilestone,
  tree: InMemoryTree,
  outcome: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE",
): MilestoneSettlementSnapshot {
  const planter = state.users.get(tree.planterId);
  const planterReward =
    tree.localBountyId !== null
      ? findReward(state, tree.localBountyId, tree.planterId)
      : undefined;
  const planterTranche =
    tree.localBountyId !== null
      ? findTrancheReward(
          state,
          tree.localBountyId,
          tree.planterId,
          milestone.stage,
        )
      : undefined;
  const bounty = tree.localBountyId
    ? state.localBounties.get(tree.localBountyId)
    : undefined;
  const openEpoch = findOpenEpoch(state);
  return {
    openEpochId: openEpoch?.id ?? null,
    openEpochWeights: openEpoch
      ? resolveEpochWorkWeights(openEpoch.workWeightsJson)
      : null,
    milestone: {
      id: milestone.id,
      treeId: milestone.treeId,
      stage: milestone.stage,
      status: outcome,
      stakeDebited: milestone.stakeDebited ?? null,
    },
    tree: {
      id: tree.id,
      planterId: tree.planterId,
      status: tree.status,
      isAuthentic: tree.isAuthentic,
      dateVerified: tree.dateVerified ? cloneDate(tree.dateVerified) : null,
      localBountyId: tree.localBountyId,
      bountyMode: bounty?.mode ?? null,
      planterPoints: planter?.points ?? 0,
      planterTrustTier: planter ? userTrustTier(planter) : "SEEDLING",
      planterReferrer: planter?.referrer ?? null,
      planterReferralActivatedAt: planter?.referralActivatedAt ?? null,
      planterReferralSurvivalBonusAt:
        planter?.referralSurvivalBonusAt ?? null,
      planterBountyReward: planterReward
        ? { isClaimed: planterReward.isClaimed }
        : null,
      planterTrancheReward: planterTranche
        ? { isClaimed: planterTranche.isClaimed }
        : null,
    },
    verifications: milestoneVerificationsFor(state, milestone.id).map(
      (verification) => {
        const reward =
          tree.localBountyId !== null
            ? findReward(state, tree.localBountyId, verification.verifierId)
            : undefined;
        const tranche =
          tree.localBountyId !== null
            ? findTrancheReward(
                state,
                tree.localBountyId,
                verification.verifierId,
                milestone.stage,
              )
            : undefined;
        const verifier = state.users.get(verification.verifierId);
        return {
          id: verification.id,
          verifierId: verification.verifierId,
          treeIsAuthentic: verification.treeIsAuthentic,
          channel: verification.channel,
          rewardSettled: verification.rewardSettled,
          stakeDebited: verification.stakeDebited,
          verifierPoints: verifier?.points ?? 0,
          bountyReward: reward ? { isClaimed: reward.isClaimed } : null,
          trancheReward: tranche
            ? { isClaimed: tranche.isClaimed }
            : null,
        };
      },
    ),
  };
}

export function findReward(
  state: InMemoryTreeState,
  localBountyId: string,
  userId: string,
): InMemoryParticipantReward | undefined {
  for (const reward of state.participantRewards.values()) {
    if (
      reward.localBountyId === localBountyId &&
      reward.userId === userId
    ) {
      return reward;
    }
  }
  return undefined;
}

export function treeVerifications(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryTreeVerification[] {
  return [...state.verifications.values()]
    .filter((verification) => verification.treeId === treeId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function treeMediaEvidence(
  state: InMemoryTreeState,
  treeId: string,
): InMemoryMedia[] {
  return [...state.media.values()]
    .filter((item) => item.treeId === treeId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function applyUserPoints(
  state: InMemoryTreeState,
  adjustments: readonly UserPointAdjustment[],
): void {
  for (const adjustment of adjustments) {
    const user = state.users.get(adjustment.userId);
    if (!user) {
      continue;
    }
    state.users.set(user.id, {
      ...user,
      points: Math.max(0, user.points + adjustment.ecosystemDelta),
      policingPoints: Math.max(
        0,
        user.policingPoints + adjustment.policingDelta,
      ),
    });
  }
}

export function applyVerifierRewards(
  state: InMemoryTreeState,
  rewards: readonly VerifierClaimUpdate[],
  now: Date,
): void {
  for (const reward of rewards) {
    const verification = state.verifications.get(reward.verificationId);
    if (!verification || verification.verifierId !== reward.verifierId) {
      continue;
    }
    state.verifications.set(verification.id, {
      ...verification,
      rewardClaimed: reward.rewardClaimed,
      updatedAt: cloneDate(now),
    });
  }
}

export function applyBountyRewards(
  state: InMemoryTreeState,
  adjustments: readonly BountyRewardAdjustment[],
  now: Date,
): void {
  for (const adjustment of adjustments) {
    const existing = findReward(state, 
      adjustment.localBountyId,
      adjustment.userId,
    );

    if (adjustment.delta > 0) {
      if (existing) {
        if (existing.isClaimed) {
          continue;
        }
        state.participantRewards.set(existing.id, {
          ...existing,
          [adjustment.field]: Math.max(
            0,
            existing[adjustment.field] + adjustment.delta,
          ),
          updatedAt: cloneDate(now),
        });
      } else if (adjustment.createIfMissing) {
        const id = state.nextId("reward", (candidate) =>
          state.participantRewards.has(candidate),
        );
        state.participantRewards.set(id, {
          id,
          localBountyId: adjustment.localBountyId,
          userId: adjustment.userId,
          treesPlanted:
            adjustment.field === "treesPlanted" ? adjustment.delta : 0,
          treesVerified:
            adjustment.field === "treesVerified" ? adjustment.delta : 0,
          isClaimed: false,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
      }
      continue;
    }

    if (adjustment.delta < 0) {
      if (!existing || existing.isClaimed) {
        continue;
      }
      state.participantRewards.set(existing.id, {
        ...existing,
        [adjustment.field]: Math.max(
          0,
          existing[adjustment.field] + adjustment.delta,
        ),
        updatedAt: cloneDate(now),
      });
    }
  }
}

export function applyReportResolutionPlan(
  state: InMemoryTreeState,
  plan: ReportResolutionPlan,
  tree: InMemoryTree,
  now: Date,
): void {
  const hasTreePatch =
    plan.treePatch.status !== undefined ||
    plan.treePatch.isAuthentic !== undefined ||
    plan.treePatch.archivedAt !== undefined ||
    plan.treePatch.rewardClaimed !== undefined;

  if (hasTreePatch) {
    const updated: InMemoryTree = {
      ...tree,
      updatedAt: cloneDate(now),
    };
    if (plan.treePatch.status !== undefined) {
      updated.status = plan.treePatch.status;
    }
    if (plan.treePatch.isAuthentic !== undefined) {
      updated.isAuthentic = plan.treePatch.isAuthentic;
    }
    if (plan.treePatch.archivedAt !== undefined) {
      updated.archivedAt =
        plan.treePatch.archivedAt === null
          ? null
          : cloneDate(plan.treePatch.archivedAt);
    }
    if (plan.treePatch.rewardClaimed !== undefined) {
      updated.rewardClaimed = plan.treePatch.rewardClaimed;
    }
    state.trees.set(updated.id, updated);
  }

  applyUserPoints(state, plan.userPoints);
  applyVerifierRewards(state, plan.verifierRewards, now);
  applyBountyRewards(state, plan.bountyRewards, now);
  applyTrancheRewards(state, plan.trancheRewards, now);
  applyEpochShares(state, plan.epochShares, now);

  const logId = state.nextId("admin-log", (candidate) => state.adminLogs.has(candidate));
  state.adminLogs.set(logId, {
    id: logId,
    action: plan.adminLog.action,
    reason: plan.adminLog.reason,
    admin: plan.adminLog.admin,
    createdAt: cloneDate(now),
    updatedAt: cloneDate(now),
  });
}
