import {
  operationalPointsConfig,
  treeLogicConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import {
  DISCOVERY_RADIUS_2KM_RING_K,
  getDiscoveryCells,
  getDistanceMeters,
  indexTreeLocation,
} from "@/lib/geo/h3";
import { isPointWithinBountyBoundary } from "@/lib/geo/boundary";
import { calculateDistance } from "@/lib/utils";
import {
  createPrismaCodeError,
  isP2002Error,
} from "@/lib/shared/prisma-errors";

import {
  checkVerificationComplete,
  computeEffectiveStake,
  getDailyPlantCap,
  getTreeEvidenceAuthorization,
  matchesTreeCode,
} from "../rules";
import type {
  EvidenceAuthSnapshot,
  MediaType,
  SkipNearbyTreeReason,
  TreeLifecycleStorePort,
  TreeResult,
} from "../types";
import {
  cloneDate,
  failure,
  isEditableStatus,
  isVerifiableStatus,
  type InMemoryTree,
  type InMemoryTreeState,
  type InMemoryVerifierTreeSkip,
} from "./state";
import {
  buildEvidenceSnapshot,
  countTreeMedia,
  milestoneVerificationsFor,
  treeMilestones,
  treeVerifications,
  userTrustTier,
} from "./state-ops";

const DAY_MS = 24 * 60 * 60 * 1000;

const MILESTONE_EDITABLE_STATUSES = [
  "AWAITING_EVIDENCE",
  "AI_SCREENING",
  "OPEN_LOCAL",
] as const;

function isEditableMilestoneStatus(status: string): boolean {
  return (MILESTONE_EDITABLE_STATUSES as readonly string[]).includes(status);
}

export function createInMemoryLifecycleStore(
  state: InMemoryTreeState,
): Pick<
  TreeLifecycleStorePort,
  | "createTree"
  | "updateLocationPrivacy"
  | "editTreeInfo"
  | "skipNearbyTree"
  | "getEvidenceAuthSnapshot"
  | "addEvidence"
  | "deleteEvidence"
  | "submitVerification"
  | "claimOperationalRefill"
> {
  async function createTree(
    input: {
      callerId: string;
      latitude: number;
      longitude: number;
      speciesName?: string;
      localBountyId?: string;
      countryCode?: string | null;
      isPublicExactPin?: boolean;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string }>> {
    return state.runSerializable<TreeResult<{ treeId: string }>>(
      () => {
        const user = state.users.get(input.callerId);
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        const tier = userTrustTier(user);
        const dayStart = new Date(
          Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate(),
          ),
        );
        let plantedToday = 0;
        for (const tree of state.trees.values()) {
          if (
            tree.planterId === user.id &&
            tree.createdAt.getTime() >= dayStart.getTime()
          ) {
            plantedToday += 1;
          }
        }
        if (plantedToday >= getDailyPlantCap(tier)) {
          return failure(
            "daily_plant_limit",
            429,
            "Daily planting limit reached for your Trust Tier",
          );
        }
        const stake = computeEffectiveStake(
          trustTierConfig.baseStakes.PLANTING,
          tier,
        );
        if (user.points < stake) {
          return failure("insufficient_points", 400, "Insufficient points");
        }

        const bountyId =
          input.localBountyId && input.localBountyId.length > 0
            ? input.localBountyId
            : undefined;
        if (bountyId !== undefined) {
          const bounty = state.localBounties.get(bountyId);
          if (!bounty || bounty.paymentId === null) {
            return failure(
              "bounty_not_eligible",
              400,
              "Local bounty has not been funded yet",
            );
          }
          if (bounty.creatorId === input.callerId) {
            return failure(
              "bounty_not_eligible",
              403,
              "Local bounty creators cannot plant trees in their own bounty",
            );
          }
          if (
            bounty.startDate.getTime() > now.getTime() ||
            bounty.endDate.getTime() < now.getTime()
          ) {
            return failure(
              "bounty_not_eligible",
              400,
              "Local bounty is not currently active",
            );
          }
          const geometry = isPointWithinBountyBoundary({
            lat: input.latitude,
            lng: input.longitude,
            centerLatitude: bounty.centerLatitude,
            centerLongitude: bounty.centerLongitude,
            radius: bounty.radius,
            boundaryGeoJson: bounty.boundaryGeoJson,
          });
          if (!geometry.withinBoundary) {
            return failure(
              "bounty_not_eligible",
              400,
              "You are outside this local bounty's boundary",
            );
          }
        }

        const minSpacingMeters = verificationV2Config.minTreeSpacingMeters;
        const tooClose = [...state.trees.values()].some((candidate) => {
          if (candidate.archivedAt !== null) {
            return false;
          }
          if (candidate.status === "MATURED" && !candidate.isAuthentic) {
            return false;
          }
          if (
            treeMilestones(state, candidate.id).some(
              (milestone) => milestone.status === "VERIFIED_FAKE",
            )
          ) {
            return false;
          }
          const distanceMeters =
            calculateDistance(
              input.latitude,
              input.longitude,
              candidate.latitude,
              candidate.longitude,
            ) * 1000;
          return distanceMeters <= minSpacingMeters;
        });
        if (tooClose) {
          return failure(
            "tree_too_close",
            409,
            `Another tree is already registered within ${minSpacingMeters} m of this spot.`,
          );
        }

        const discoveryCells = getDiscoveryCells(
          input.latitude,
          input.longitude,
          DISCOVERY_RADIUS_2KM_RING_K,
        );
        const verifierCutoff = now.getTime() - 90 * DAY_MS;
        const hasActiveVerifier = [...state.milestoneVerifications.values()].some(
          (verification) => {
            if (verification.verifierId === input.callerId) {
              return false;
            }
            if (verification.createdAt.getTime() < verifierCutoff) {
              return false;
            }
            if (verification.verifierH3Res7 != null) {
              if (!discoveryCells.includes(verification.verifierH3Res7)) {
                return false;
              }
            }
            if (
              verification.verifierLatitude == null ||
              verification.verifierLongitude == null
            ) {
              return false;
            }
            const distanceMeters = getDistanceMeters(
              { lat: input.latitude, lng: input.longitude },
              {
                lat: verification.verifierLatitude,
                lng: verification.verifierLongitude,
              },
            );
            return (
              distanceMeters <=
              verificationV2Config.sparseAreaVerifierRadiusMeters
            );
          },
        );
        const requiresLandmarkPhoto = !hasActiveVerifier;

        state.users.set(user.id, {
          ...user,
          points: user.points - stake,
        });

        const treeId = state.nextId("tree", (candidate) => state.trees.has(candidate));
        const timestamp = cloneDate(now);
        const h3 = indexTreeLocation(input.latitude, input.longitude);
        state.trees.set(treeId, {
          id: treeId,
          planterId: user.id,
          code: state.nextTreeCode(),
          latitude: input.latitude,
          longitude: input.longitude,
          countryCode: input.countryCode ?? null,
          h3Res6: h3.h3Res6,
          h3Res7: h3.h3Res7,
          h3Res8: h3.h3Res8,
          h3Res9: h3.h3Res9,
          h3Res10: h3.h3Res10,
          isPublicExactPin: input.isPublicExactPin ?? false,
          status: "PLANTED",
          additionalInfo: null,
          speciesName: input.speciesName ?? null,
          isAuthentic: false,
          rewardClaimed: false,
          dateVerified: null,
          localBountyId: bountyId ?? null,
          createdAt: cloneDate(timestamp),
          updatedAt: cloneDate(timestamp),
          archivedAt: null,
        });
        const milestoneId = state.nextId("milestone", (candidate) =>
          state.milestones.has(candidate),
        );
        state.milestones.set(milestoneId, {
          id: milestoneId,
          treeId,
          stage: "PLANTING",
          status: "AWAITING_EVIDENCE",
          windowOpensAt: null,
          windowClosesAt: null,
          openedLocalAt: null,
          escalatedJuryAt: null,
          verifiedAt: null,
          aiVerdict: null,
          aiConfidence: null,
          aiSummary: null,
          contestReason: null,
          rejectedAt: null,
          aiRawSignals: null,
          aiReuploadUsed: false,
          legacyGrandfathered: false,
          requiresLandmarkPhoto,
          stakeDebited: stake,
          createdAt: cloneDate(timestamp),
          updatedAt: cloneDate(timestamp),
        });
        return { ok: true, treeId };
      },
      (result) => result.ok,
    );
  }

  async function updateLocationPrivacy(
    input: {
      callerId: string;
      treeId: string;
      isPublicExactPin: boolean;
      isAdmin?: boolean;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; isPublicExactPin: boolean }>> {
    return state.runSerializable<
      TreeResult<{ treeId: string; isPublicExactPin: boolean }>
    >(
      () => {
        const tree = state.trees.get(input.treeId);
        if (!tree || tree.archivedAt !== null) {
          return failure("not_found", 404, "Tree not found");
        }
        if (tree.planterId !== input.callerId && input.isAdmin !== true) {
          return failure(
            "forbidden",
            403,
            "You can only change location privacy for trees you planted",
          );
        }
        state.trees.set(tree.id, {
          ...tree,
          isPublicExactPin: input.isPublicExactPin,
          updatedAt: cloneDate(now),
        });
        return {
          ok: true as const,
          treeId: tree.id,
          isPublicExactPin: input.isPublicExactPin,
        };
      },
      (result) => result.ok,
    );
  }

  async function skipNearbyTree(
    input: {
      callerId: string;
      treeId: string;
      reason?: SkipNearbyTreeReason;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string }>> {
    return state.runSerializable<TreeResult<{ treeId: string }>>(
      () => {
        const tree = state.trees.get(input.treeId);
        if (!tree || tree.archivedAt !== null) {
          return failure("not_found", 404, "Tree not found");
        }
        let existing: InMemoryVerifierTreeSkip | undefined;
        for (const skip of state.verifierSkips.values()) {
          if (
            skip.treeId === tree.id &&
            skip.verifierId === input.callerId
          ) {
            existing = skip;
            break;
          }
        }
        if (existing) {
          state.verifierSkips.set(existing.id, {
            ...existing,
            ...(input.reason === undefined
              ? {}
              : { reason: input.reason }),
          });
        } else {
          const skipId = state.nextId("skip", (candidate) =>
            state.verifierSkips.has(candidate),
          );
          state.verifierSkips.set(skipId, {
            id: skipId,
            treeId: tree.id,
            verifierId: input.callerId,
            reason: input.reason ?? null,
            createdAt: cloneDate(now),
          });
        }
        return { ok: true as const, treeId: tree.id };
      },
      (result) => result.ok,
    );
  }

  async function editTreeInfo(
    input: {
      callerId: string;
      treeId: string;
      additionalInfo?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; updatedAt: Date }>> {
    return state.runSerializable<TreeResult<{ treeId: string; updatedAt: Date }>>(
      () => {
        const tree = state.trees.get(input.treeId);
        if (!tree) {
          return failure("not_found", 404, "Tree not found");
        }
        if (tree.planterId !== input.callerId) {
          return failure(
            "forbidden",
            403,
            "You can only edit state.trees you planted",
          );
        }
        if (tree.archivedAt !== null || !isEditableStatus(tree.status)) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }
        const milestones = treeMilestones(state, tree.id);
        if (milestones.some((milestone) => milestone.status === "OPEN_JURY")) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }
        const plantingMilestone = milestones.find(
          (milestone) => milestone.stage === "PLANTING",
        );
        if (
          plantingMilestone &&
          milestoneVerificationsFor(state, plantingMilestone.id).length > 0
        ) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }

        const updatedAt = cloneDate(now);
        state.trees.set(tree.id, {
          ...tree,
          additionalInfo:
            input.additionalInfo === undefined
              ? tree.additionalInfo
              : input.additionalInfo,
          updatedAt: cloneDate(updatedAt),
        });
        return { ok: true, treeId: tree.id, updatedAt };
      },
      (result) => result.ok,
    );
  }

  async function getEvidenceAuthSnapshot(
    treeId: string,
    now: Date = new Date(),
  ): Promise<EvidenceAuthSnapshot | null> {
    const tree = state.trees.get(treeId);
    return tree ? buildEvidenceSnapshot(state, tree, now) : null;
  }

  async function addEvidence(
    input: {
      callerId: string;
      treeId: string;
      url: string;
      type: MediaType;
      handle?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; evidenceId: string }>> {
    try {
      return await state.runSerializable<
        TreeResult<{ treeId: string; evidenceId: string }>
      >(
        () => {
          const tree = state.trees.get(input.treeId);
          if (!tree) {
            return failure("not_found", 404, "Tree not found");
          }
          const snapshot = buildEvidenceSnapshot(state, tree, now);
          const authorization = getTreeEvidenceAuthorization(
            {
              treeId: snapshot.treeId,
              planterId: snapshot.planterId,
              status: snapshot.status,
              archivedAt: snapshot.archivedAt,
              mediaCount: snapshot.mediaCount,
              hasUploadableMilestone: false,
            },
            input.callerId,
          );
          if (!authorization.ok) {
            return authorization;
          }

          const milestones = treeMilestones(state, tree.id);
          if (milestones.length > 0) {
            if (input.type === "IMAGE") {
              return failure(
                "verification_v2_required",
                409,
                "Upload photo evidence through the active milestone",
              );
            }
            const planting = milestones.find(
              (milestone) => milestone.stage === "PLANTING",
            );
            if (
              !planting ||
              planting.status !== "AWAITING_EVIDENCE" ||
              milestoneVerificationsFor(state, planting.id).length > 0
            ) {
              return failure("tree_not_editable", 409, "Tree is not editable");
            }
          }

          for (const item of state.media.values()) {
            if (item.url === input.url) {
              throw createPrismaCodeError(
                "P2002",
                "Unique constraint failed on the fields: (`url`)",
              );
            }
          }

          const evidenceId = state.nextId("media", (candidate) =>
            state.media.has(candidate),
          );
          state.media.set(evidenceId, {
            id: evidenceId,
            url: input.url,
            type: input.type,
            handle: input.handle ?? null,
            treeId: tree.id,
            treeVerificationId: null,
          });
          state.trees.set(tree.id, {
            ...tree,
            ...(milestones.length > 0 ? {} : { status: "LISTED" as const }),
            updatedAt: cloneDate(now),
          });

          return { ok: true, treeId: tree.id, evidenceId };
        },
        (result) => result.ok,
      );
    } catch (error) {
      if (isP2002Error(error)) {
        return failure(
          "duplicate_evidence",
          409,
          "Media with this URL already exists",
        );
      }
      throw error;
    }
  }

  async function deleteEvidence(
    input: { callerId: string; evidenceId: string },
    now: Date,
  ): Promise<
    TreeResult<{
      evidenceId: string;
      url: string;
      type: MediaType;
      handle: string | null;
    }>
  > {
    return state.runSerializable<
      TreeResult<{
        evidenceId: string;
        url: string;
        type: MediaType;
        handle: string | null;
      }>
    >(
      () => {
        const item = state.media.get(input.evidenceId);
        if (!item || item.treeId === null) {
          return failure("not_found", 404, "Evidence not found");
        }
        const tree = state.trees.get(item.treeId);
        if (!tree) {
          return failure("not_found", 404, "Evidence not found");
        }
        if (tree.planterId !== input.callerId) {
          return failure(
            "forbidden",
            403,
            "You can only manage evidence for state.trees you planted",
          );
        }
        const milestones = treeMilestones(state, tree.id);
        if (milestones.length === 0) {
          if (tree.archivedAt !== null || !isEditableStatus(tree.status)) {
            return failure("tree_not_editable", 409, "Tree is not editable");
          }

          state.media.delete(item.id);
          if (countTreeMedia(state, tree.id) === 0 && tree.status === "LISTED") {
            state.trees.set(tree.id, {
              ...tree,
              status: "PLANTED",
              updatedAt: cloneDate(now),
            });
          }

          return {
            ok: true,
            evidenceId: item.id,
            url: item.url,
            type: item.type,
            handle: item.handle,
          };
        }

        if (tree.archivedAt !== null || tree.status === "FLAGGED") {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }

        if (item.milestoneId !== null && item.milestoneId !== undefined) {
          const milestone = state.milestones.get(item.milestoneId);
          if (
            !milestone ||
            !isEditableMilestoneStatus(milestone.status) ||
            (milestone.windowClosesAt !== null &&
              now.getTime() > milestone.windowClosesAt.getTime())
          ) {
            return failure(
              "milestone_not_editable",
              409,
              "Milestone is not editable",
            );
          }
          const hasVerifications =
            milestoneVerificationsFor(state, milestone.id).length > 0;
          const hasActiveJuryAssignment = [
            ...state.juryAssignments.values(),
          ].some(
            (assignment) =>
              assignment.milestoneId === milestone.id &&
              assignment.status === "ASSIGNED" &&
              assignment.expiresAt.getTime() > now.getTime(),
          );
          if (hasVerifications || hasActiveJuryAssignment) {
            return failure(
              "milestone_not_editable",
              409,
              "Milestone is not editable",
            );
          }

          state.media.delete(item.id);
          if (item.type === "IMAGE") {
            const remainingImages = [...state.media.values()].filter(
              (media) =>
                media.milestoneId === milestone.id && media.type === "IMAGE",
            ).length;
            if (remainingImages === 0) {
              if (isEditableMilestoneStatus(milestone.status)) {
                state.milestones.set(milestone.id, {
                  ...milestone,
                  status: "AWAITING_EVIDENCE",
                  openedLocalAt: null,
                  aiVerdict: null,
                  aiConfidence: null,
                  aiSummary: null,
                  aiRawSignals: null,
                  updatedAt: cloneDate(now),
                });
              }
              if (milestone.stage === "PLANTING" && tree.status === "LISTED") {
                state.trees.set(tree.id, {
                  ...tree,
                  status: "PLANTED",
                  updatedAt: cloneDate(now),
                });
              }
            }
          }
        } else {
          if (!isEditableStatus(tree.status)) {
            return failure("tree_not_editable", 409, "Tree is not editable");
          }
          const planting = milestones.find(
            (milestone) => milestone.stage === "PLANTING",
          );
          if (planting) {
            const hasVerification =
              milestoneVerificationsFor(state, planting.id).length > 0;
            if (planting.status === "OPEN_JURY" || hasVerification) {
              return failure("tree_not_editable", 409, "Tree is not editable");
            }
          }
          state.media.delete(item.id);
        }

        return {
          ok: true,
          evidenceId: item.id,
          url: item.url,
          type: item.type,
          handle: item.handle,
        };
      },
      (result) => result.ok,
    );
  }

  async function submitVerification(
    input: {
      callerId: string;
      treeId: string;
      code: string;
      isAuthentic: boolean;
      additionalInfo?: string;
      type?: MediaType;
      url?: string;
    },
    now: Date,
  ): Promise<
    TreeResult<{
      verificationId: string;
      treeId: string;
      treeStatus: "VERIFYING" | "VERIFIED";
    }>
  > {
    try {
      return await state.runSerializable<
        TreeResult<{
          verificationId: string;
          treeId: string;
          treeStatus: "VERIFYING" | "VERIFIED";
        }>
      >(
        () => {
          const user = state.users.get(input.callerId);
          if (!user) {
            return failure("not_found", 404, "User not found");
          }
          const tree = state.trees.get(input.treeId);
          if (!tree || tree.archivedAt !== null) {
            return failure("not_found", 404, "Tree not found");
          }
          if (
            [...state.milestones.values()].some(
              (milestone) => milestone.treeId === tree.id,
            )
          ) {
            return failure(
              "verification_v2_required",
              409,
              "Use v2 local or jury verification for this tree",
            );
          }
          if (!isVerifiableStatus(tree.status)) {
            return failure(
              "verification_closed",
              409,
              "Tree verification is closed",
            );
          }
          if (tree.planterId === input.callerId) {
            return failure(
              "self_verification",
              403,
              "You cannot verify your own tree",
            );
          }
          const bounty = tree.localBountyId
            ? state.localBounties.get(tree.localBountyId)
            : undefined;
          if (bounty?.creatorId === input.callerId) {
            return failure(
              "forbidden",
              403,
              "Local bounty creators cannot verify trees in their own bounty",
            );
          }
          const alreadyVerified = [...state.verifications.values()].some(
            (verification) =>
              verification.treeId === tree.id &&
              verification.verifierId === input.callerId,
          );
          if (alreadyVerified) {
            return failure(
              "already_verified",
              409,
              "You have already verified this tree",
            );
          }
          if (!matchesTreeCode(tree.code, input.code)) {
            return failure("wrong_tree_code", 400, "Wrong Tree Code");
          }
          if (user.points < treeLogicConfig.minVerifierPoints) {
            return failure("insufficient_points", 400, "Insufficient points");
          }

          state.users.set(user.id, {
            ...user,
            points: user.points - treeLogicConfig.minVerifierPoints,
          });

          const submissions = treeVerifications(state, tree.id).map(
            (verification) => verification.treeIsAuthentic,
          );
          const completion = checkVerificationComplete(
            submissions,
            input.isAuthentic,
          );
          const treeStatus: "VERIFYING" | "VERIFIED" =
            completion.status === "complete" ? "VERIFIED" : "VERIFYING";
          const updatedTree: InMemoryTree = {
            ...tree,
            status: treeStatus,
            updatedAt: cloneDate(now),
          };
          if (completion.status === "complete") {
            updatedTree.isAuthentic = completion.result;
            updatedTree.dateVerified = cloneDate(now);
          }
          state.trees.set(tree.id, updatedTree);

          const verificationId = state.nextId("verification", (candidate) =>
            state.verifications.has(candidate),
          );
          state.verifications.set(verificationId, {
            id: verificationId,
            treeId: tree.id,
            verifierId: user.id,
            treeIsAuthentic: input.isAuthentic,
            additionalInfo: input.additionalInfo ?? null,
            rewardClaimed: false,
            createdAt: cloneDate(now),
            updatedAt: cloneDate(now),
          });

          if (input.type && input.url) {
            for (const item of state.media.values()) {
              if (item.url === input.url) {
                throw createPrismaCodeError(
                  "P2002",
                  "Unique constraint failed on the fields: (`url`)",
                );
              }
            }
            const mediaId = state.nextId("media", (candidate) =>
              state.media.has(candidate),
            );
            state.media.set(mediaId, {
              id: mediaId,
              url: input.url,
              type: input.type,
              handle: null,
              treeId: null,
              treeVerificationId: verificationId,
            });
          }

          return {
            ok: true,
            verificationId,
            treeId: tree.id,
            treeStatus,
          };
        },
        (result) => result.ok,
      );
    } catch (error) {
      if (isP2002Error(error)) {
        return failure(
          "duplicate_evidence",
          409,
          "Media with this URL already exists",
        );
      }
      throw error;
    }
  }

  async function claimOperationalRefill(
    input: { callerId: string },
    now: Date,
  ): Promise<TreeResult<{ points: number }>> {
    return state.runSerializable<TreeResult<{ points: number }>>(
      () => {
        const user = state.users.get(input.callerId);
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        if (userTrustTier(user) === "RESTRICTED") {
          return failure(
            "forbidden",
            403,
            "Restricted accounts cannot claim operational refills",
          );
        }
        const amount = operationalPointsConfig.rescueRefillAmount;
        if (user.points >= amount) {
          return failure(
            "refill_not_eligible",
            409,
            `Operational refill is only available below ${amount} points`,
          );
        }
        let pendingTrees = 0;
        for (const tree of state.trees.values()) {
          if (
            tree.planterId === user.id &&
            tree.archivedAt === null &&
            (tree.status === "PLANTED" ||
              tree.status === "LISTED" ||
              tree.status === "VERIFYING")
          ) {
            pendingTrees += 1;
          }
        }
        if (pendingTrees > 0) {
          return failure(
            "refill_not_eligible",
            409,
            "Finish or archive pending trees before claiming an operational refill",
          );
        }
        const cooldownMs =
          operationalPointsConfig.rescueRefillCooldownDays * DAY_MS;
        if (
          user.lastOperationalRefillAt !== null &&
          user.lastOperationalRefillAt !== undefined &&
          now.getTime() - user.lastOperationalRefillAt.getTime() < cooldownMs
        ) {
          return failure(
            "refill_not_eligible",
            409,
            "Operational refill cooldown is still active",
          );
        }
        state.users.set(user.id, {
          ...user,
          points: user.points + amount,
          lastOperationalRefillAt: cloneDate(now),
        });
        return { ok: true as const, points: user.points + amount };
      },
      (result) => result.ok,
    );
  }

  return {
    createTree,
    updateLocationPrivacy,
    editTreeInfo,
    skipNearbyTree,
    getEvidenceAuthSnapshot,
    addEvidence,
    deleteEvidence,
    submitVerification,
    claimOperationalRefill,
  };
}
