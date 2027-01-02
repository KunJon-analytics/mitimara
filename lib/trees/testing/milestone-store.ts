import { trustTierConfig, verificationV2Config } from "@/config/rules";
import { indexTreeLocation } from "@/lib/geo/h3";
import { isDuplicatePhash } from "@/lib/media/rules";
import {
  HIGH_RISK_JURY_WARNINGS,
  type CaptureWarningCode,
} from "@/lib/media/types";

import {
  SPOOF_WARNING_CODES,
  checkMilestoneQuorum,
  computeEffectiveStake,
  evaluateCollusionGuards,
  planMilestoneSettlement,
} from "../rules";
import type {
  ExifStatus,
  LocalVerificationContext,
  LocalVerificationSubmissionResult,
  MediaType,
  MilestoneEvidenceContext,
  MilestoneEvidenceSubmissionResult,
  MilestoneScreeningContext,
  MilestoneStage,
  PriorSubmission,
  TreeLifecycleStorePort,
  TreeResult,
} from "../types";
import {
  applyMilestoneSettlementPlan,
  buildMilestoneSettlementSnapshot,
  milestoneVerificationsFor,
  treeMilestones,
  userTrustTier,
} from "./state-ops";
import {
  cloneDate,
  failure,
  type InMemoryMedia,
  type InMemoryMilestoneVerification,
  type InMemoryTreeState,
} from "./state";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type AttachMilestoneEvidenceResult = MilestoneEvidenceSubmissionResult & {
  replacedMedia?: readonly Readonly<{
    id: string;
    url: string;
    type: MediaType;
    handle: string | null;
  }>[];
};

function priorStagesFor(stage: MilestoneStage): MilestoneStage[] {
  if (stage === "SURVIVAL_90D") {
    return ["PLANTING"];
  }
  if (stage === "SURVIVAL_365D") {
    return ["PLANTING", "SURVIVAL_90D"];
  }
  return [];
}

function latestSubmissionForUser(
  state: InMemoryTreeState,
  userId: string,
  now: Date,
): PriorSubmission | null {
  const cutoff = now.getTime() - DAY_MS;
  let latest: PriorSubmission | null = null;
  for (const item of state.media.values()) {
    if (
      item.capturedAt == null ||
      item.capturedLatitude == null ||
      item.capturedLongitude == null
    ) {
      continue;
    }
    const timestamp = item.capturedAt.getTime();
    if (timestamp < cutoff || timestamp > now.getTime()) {
      continue;
    }
    let belongsToUser = false;
    if (item.treeId) {
      const tree = state.trees.get(item.treeId);
      if (tree?.planterId === userId) {
        belongsToUser = true;
      }
    }
    if (!belongsToUser && item.milestoneVerificationId) {
      const verification = state.milestoneVerifications.get(
        item.milestoneVerificationId,
      );
      if (verification?.verifierId === userId) {
        belongsToUser = true;
      }
    }
    if (!belongsToUser) {
      continue;
    }
    if (
      latest === null ||
      timestamp > latest.capturedAt.getTime()
    ) {
      latest = {
        latitude: item.capturedLatitude,
        longitude: item.capturedLongitude,
        capturedAt: cloneDate(item.capturedAt),
      };
    }
  }
  return latest;
}

function imageUrlsForMilestone(
  state: InMemoryTreeState,
  milestoneId: string,
): string[] {
  return [...state.media.values()]
    .filter(
      (item) =>
        item.milestoneId === milestoneId && item.type === "IMAGE" && item.url,
    )
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((item) => item.url);
}

function priorImageUrlsFor(
  state: InMemoryTreeState,
  treeId: string,
  stage: MilestoneStage,
): string[] {
  const stages = priorStagesFor(stage);
  if (stages.length === 0) {
    return [];
  }
  const urls: string[] = [];
  const milestones = treeMilestones(state, treeId).filter(
    (milestone) =>
      milestone.status === "VERIFIED_AUTHENTIC" &&
      stages.includes(milestone.stage),
  );
  for (const milestone of milestones) {
    urls.push(...imageUrlsForMilestone(state, milestone.id));
  }
  return urls;
}

export function createInMemoryMilestoneStore(
  state: InMemoryTreeState,
): Pick<
  TreeLifecycleStorePort,
  | "getVerificationUploadAuthSnapshot"
  | "getMilestoneEvidenceContext"
  | "getMilestoneScreeningContext"
  | "attachMilestoneEvidence"
  | "contestAiRejection"
  | "getLocalVerificationContext"
  | "submitLocalVerification"
> {
  async function getVerificationUploadAuthSnapshot(
    treeId: string,
    callerId: string,
  ) {
    const tree = state.trees.get(treeId);
    if (!tree) {
      return null;
    }
    const caller = state.users.get(callerId);
    const openMilestones = treeMilestones(state, tree.id).filter(
      (milestone) => milestone.status === "OPEN_LOCAL",
    );
    const alreadyVerifiedByCaller = openMilestones.some((milestone) =>
      milestoneVerificationsFor(state, milestone.id).some(
        (verification) => verification.verifierId === callerId,
      ),
    );
    const bounty = tree.localBountyId
      ? state.localBounties.get(tree.localBountyId)
      : undefined;
    return {
      treeId: tree.id,
      planterId: tree.planterId,
      archivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
      callerId,
      callerTrustTier: caller ? userTrustTier(caller) : "RESTRICTED",
      hasOpenLocalMilestone: openMilestones.length > 0,
      alreadyVerifiedByCaller,
      bountyCreatorId: bounty?.creatorId ?? null,
      treeStatus: tree.status,
    };
  }

  async function getMilestoneEvidenceContext(
    milestoneId: string,
    now: Date = new Date(),
  ): Promise<MilestoneEvidenceContext | null> {
    const milestone = state.milestones.get(milestoneId);
    if (!milestone) {
      return null;
    }
    const tree = state.trees.get(milestone.treeId);
    if (!tree) {
      return null;
    }
    return {
      milestoneId: milestone.id,
      treeId: tree.id,
      planterId: tree.planterId,
      stage: milestone.stage,
      status: milestone.status,
      treeLatitude: tree.latitude,
      treeLongitude: tree.longitude,
      treeArchivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
      treeStatus: tree.status,
      treeCountryCode: tree.countryCode ?? null,
      previousSubmission: latestSubmissionForUser(
        state,
        tree.planterId,
        now,
      ),
      aiReuploadUsed: milestone.aiReuploadUsed,
      rejectedAt:
        milestone.status === "AI_REJECTED"
          ? cloneDate(milestone.rejectedAt ?? milestone.updatedAt)
          : null,
      windowOpensAt: milestone.windowOpensAt
        ? cloneDate(milestone.windowOpensAt)
        : null,
      windowClosesAt: milestone.windowClosesAt
        ? cloneDate(milestone.windowClosesAt)
        : null,
      requiresLandmarkPhoto: milestone.requiresLandmarkPhoto === true,
      imageCount: [...state.media.values()].filter(
        (item) =>
          item.milestoneId === milestone.id && item.type === "IMAGE",
      ).length,
    };
  }

  async function getMilestoneScreeningContext(
    milestoneId: string,
    mediaId?: string,
  ): Promise<MilestoneScreeningContext | null> {
    const milestone = state.milestones.get(milestoneId);
    if (!milestone) {
      return null;
    }
    const tree = state.trees.get(milestone.treeId);
    if (!tree) {
      return null;
    }
    const images = [...state.media.values()]
      .filter(
        (item) =>
          item.milestoneId === milestone.id &&
          item.type === "IMAGE" &&
          item.url &&
          (mediaId === undefined || item.id === mediaId),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const exifStatus: ExifStatus = images[0]?.exifStatus ?? "UNKNOWN";
    const captureWarnings = new Set<string>();
    for (const item of images) {
      for (const warning of item.captureWarnings ?? []) {
        captureWarnings.add(warning);
      }
      if (item.phash == null) {
        captureWarnings.add("PHASH_MISSING");
      }
    }
    return {
      milestoneId: milestone.id,
      treeId: tree.id,
      stage: milestone.stage,
      status: milestone.status,
      code: tree.code,
      latitude: tree.latitude,
      longitude: tree.longitude,
      exifStatus,
      imageUrls: images.map((item) => item.url),
      priorImageUrls: priorImageUrlsFor(state, tree.id, milestone.stage),
      captureWarnings: [...captureWarnings] as MilestoneScreeningContext["captureWarnings"],
      aiSummary: milestone.aiSummary,
    };
  }

  async function attachMilestoneEvidence(
    input: {
      callerId: string;
      milestoneId: string;
      url: string;
      type: MediaType;
      handle?: string;
      capturedLat: number;
      capturedLng: number;
      capturedAt: Date;
      phash: string | null;
      exifStatus: ExifStatus;
      exifTakenAt: Date | null;
      exifLat: number | null;
      exifLng: number | null;
      captureWarnings?: readonly CaptureWarningCode[];
      gpsAccuracyMeters?: number | null;
      gpsAltitudeMeters?: number | null;
      gpsSpeedMps?: number | null;
      isLandmarkPhoto?: boolean;
    },
    now: Date,
  ): Promise<TreeResult<AttachMilestoneEvidenceResult>> {
    return state.runSerializable<TreeResult<AttachMilestoneEvidenceResult>>(
      () => {
        const milestone = state.milestones.get(input.milestoneId);
        if (!milestone) {
          return failure("not_found", 404, "Milestone not found");
        }
        const tree = state.trees.get(milestone.treeId);
        if (!tree || tree.archivedAt !== null) {
          return failure("not_found", 404, "Milestone not found");
        }
        if (tree.status === "FLAGGED") {
          return failure(
            "tree_not_editable",
            409,
            "This tree is flagged under dispute review",
          );
        }
        if (tree.planterId !== input.callerId) {
          return failure(
            "forbidden",
            403,
            "You can only submit evidence for trees you planted",
          );
        }
        let aiReuploadUsed = milestone.aiReuploadUsed;
        const wasAiRejected = milestone.status === "AI_REJECTED";
        const isLandmarkPhoto =
          milestone.requiresLandmarkPhoto === true &&
          input.isLandmarkPhoto === true;
        const existingImageCount = [...state.media.values()].filter(
          (item) =>
            item.milestoneId === milestone.id && item.type === "IMAGE",
        ).length;
        const landmarkAttachment =
          isLandmarkPhoto &&
          existingImageCount === 1 &&
          (milestone.status === "AI_SCREENING" ||
            milestone.status === "AI_PENDING_RETRY" ||
            milestone.status === "OPEN_LOCAL" ||
            milestone.status === "OPEN_JURY");
        if (milestone.status === "AI_REJECTED") {
          if (milestone.aiReuploadUsed) {
            return failure(
              "milestone_not_editable",
              409,
              "Free re-upload has already been used",
            );
          }
          const rejectedAt = milestone.rejectedAt ?? milestone.updatedAt;
          if (
            now.getTime() - rejectedAt.getTime() >
            verificationV2Config.aiRejectGraceHours * HOUR_MS
          ) {
            return failure(
              "milestone_not_editable",
              409,
              "Evidence re-upload window has expired",
            );
          }
          if (
            milestone.windowClosesAt != null &&
            now.getTime() > milestone.windowClosesAt.getTime()
          ) {
            return failure(
              "milestone_not_editable",
              409,
              "Evidence re-upload window has expired",
            );
          }
          aiReuploadUsed = true;
        } else if (landmarkAttachment) {
          // Dedicated wide-angle landmark uploads may be attached while
          // screening, local verification, or jury review is in progress.
        } else if (milestone.status !== "AWAITING_EVIDENCE") {
          return failure(
            "milestone_not_editable",
            409,
            "Milestone is not awaiting evidence",
          );
        } else if (
          (milestone.windowOpensAt != null &&
            now.getTime() < milestone.windowOpensAt.getTime()) ||
          (milestone.windowClosesAt != null &&
            now.getTime() > milestone.windowClosesAt.getTime())
        ) {
          return failure(
            "milestone_not_editable",
            409,
            "Evidence submission window is closed",
          );
        }

        for (const item of state.media.values()) {
          if (item.url === input.url) {
            return failure(
              "duplicate_evidence",
              409,
              "Media with this URL already exists",
            );
          }
        }
        if (input.phash) {
          const existingPhashes: string[] = [];
          for (const item of state.media.values()) {
            if (typeof item.phash === "string" && item.phash.length > 0) {
              existingPhashes.push(item.phash);
            }
          }
          if (isDuplicatePhash(input.phash, existingPhashes)) {
            return failure(
              "duplicate_evidence",
              409,
              "Photo matches existing evidence",
            );
          }
        }

        let replacedMedia:
          | Readonly<{
              id: string;
              url: string;
              type: MediaType;
              handle: string | null;
            }>[]
          | undefined;
        if (wasAiRejected) {
          replacedMedia = [];
          for (const item of [...state.media.values()]) {
            if (item.milestoneId === milestone.id && item.type === "IMAGE") {
              replacedMedia.push({
                id: item.id,
                url: item.url,
                type: item.type,
                handle: item.handle,
              });
              state.media.delete(item.id);
            }
          }
        }

        const captureWarnings = input.captureWarnings
          ? [...input.captureWarnings]
          : [];
        const newMediaId = state.nextId("media", (candidate) =>
          state.media.has(candidate),
        );
        const mediaRecord: InMemoryMedia = {
          id: newMediaId,
          url: input.url,
          type: input.type,
          handle: input.handle ?? null,
          treeId: tree.id,
          treeVerificationId: null,
          milestoneId: milestone.id,
          milestoneVerificationId: null,
          phash: input.phash,
          exifStatus: input.exifStatus,
          exifTakenAt: input.exifTakenAt ? cloneDate(input.exifTakenAt) : null,
          exifLatitude: input.exifLat,
          exifLongitude: input.exifLng,
          capturedLatitude: input.capturedLat,
          capturedLongitude: input.capturedLng,
          capturedAt: cloneDate(input.capturedAt),
          captureWarnings,
          gpsAccuracyMeters: input.gpsAccuracyMeters ?? null,
          gpsAltitudeMeters: input.gpsAltitudeMeters ?? null,
          gpsSpeedMps: input.gpsSpeedMps ?? null,
          isLandmarkPhoto,
        };
        state.media.set(newMediaId, mediaRecord);

        const hasSpoofWarning = captureWarnings.some((warning) =>
          SPOOF_WARNING_CODES.has(warning),
        );
        if (!landmarkAttachment) {
          state.milestones.set(milestone.id, {
            ...milestone,
            status: hasSpoofWarning ? "OPEN_JURY" : "AI_SCREENING",
            ...(hasSpoofWarning
              ? { escalatedJuryAt: cloneDate(now) }
              : {}),
            aiVerdict: null,
            aiConfidence: null,
            aiSummary: null,
            contestReason: null,
            rejectedAt: null,
            aiRawSignals: null,
            aiReuploadUsed,
            aiAttempts: 0,
            aiUnverifiedFlag: false,
            aiNextRetryAt: null,
            updatedAt: cloneDate(now),
          });
        }

        if (tree.status === "PLANTED" || tree.status === "LISTED") {
          state.trees.set(tree.id, {
            ...tree,
            status: "LISTED",
            updatedAt: cloneDate(now),
          });
        } else {
          state.trees.set(tree.id, { ...tree, updatedAt: cloneDate(now) });
        }

        return {
          ok: true,
          milestoneId: milestone.id,
          treeId: tree.id,
          mediaId: newMediaId,
          ...(replacedMedia && replacedMedia.length > 0
            ? { replacedMedia }
            : {}),
        };
      },
      (result) => result.ok,
    );
  }

  async function contestAiRejection(
    input: { callerId: string; milestoneId: string; reason: string },
    now: Date,
  ): Promise<TreeResult<{ milestoneId: string; treeId: string }>> {
    return state.runSerializable<TreeResult<{ milestoneId: string; treeId: string }>>(
      () => {
        const milestone = state.milestones.get(input.milestoneId);
        if (!milestone) {
          return failure("not_found", 404, "Milestone not found");
        }
        const tree = state.trees.get(milestone.treeId);
        if (!tree || tree.archivedAt !== null) {
          return failure("not_found", 404, "Milestone not found");
        }
        if (tree.status === "FLAGGED") {
          return failure(
            "tree_not_editable",
            409,
            "This tree is flagged under dispute review",
          );
        }
        if (tree.planterId !== input.callerId) {
          return failure(
            "forbidden",
            403,
            "Only the planter can contest an AI rejection",
          );
        }
        if (milestone.status !== "AI_REJECTED") {
          return failure(
            "ai_not_rejected",
            409,
            "This milestone is not awaiting an AI rejection contest",
          );
        }
        if (
          now.getTime() -
            (milestone.rejectedAt ?? milestone.updatedAt).getTime() >
            verificationV2Config.aiRejectGraceHours * HOUR_MS ||
          (milestone.windowClosesAt != null &&
            now.getTime() > milestone.windowClosesAt.getTime())
        ) {
          return failure(
            "milestone_not_editable",
            409,
            "Evidence re-upload window has expired",
          );
        }
        const hasPhoto = [...state.media.values()].some(
          (item) => item.milestoneId === milestone.id && item.type === "IMAGE",
        );
        if (!hasPhoto) {
          return failure(
            "milestone_not_editable",
            409,
            "Photo evidence is required to contest an AI rejection",
          );
        }
        const user = state.users.get(input.callerId);
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        if (user.policingPoints < 1) {
          return failure(
            "insufficient_policing_points",
            400,
            "You don't have enough policing points (minimum 1 required)",
          );
        }
        state.users.set(user.id, {
          ...user,
          policingPoints: user.policingPoints - 1,
        });
        state.milestones.set(milestone.id, {
          ...milestone,
          status: "OPEN_JURY",
          contestReason: input.reason.trim(),
          escalatedJuryAt: cloneDate(now),
          updatedAt: cloneDate(now),
        });
        if (tree.status === "PLANTED") {
          state.trees.set(tree.id, {
            ...tree,
            status: "LISTED",
            updatedAt: cloneDate(now),
          });
        }
        return { ok: true, milestoneId: milestone.id, treeId: tree.id };
      },
      (result) => result.ok,
    );
  }

  async function getLocalVerificationContext(
    milestoneId: string,
    callerId: string,
    now: Date,
  ): Promise<LocalVerificationContext | null> {
    const milestone = state.milestones.get(milestoneId);
    if (!milestone) {
      return null;
    }
    const tree = state.trees.get(milestone.treeId);
    if (!tree) {
      return null;
    }
    const planter = state.users.get(tree.planterId);
    const caller = state.users.get(callerId);
    const existing = milestoneVerificationsFor(state, milestone.id);
    const alreadyVerified = existing.some(
      (verification) => verification.verifierId === callerId,
    );
    const windowStart = new Date(now.getTime() - 30 * DAY_MS);
    let pairwiseCount30d = 0;
    for (const verification of state.milestoneVerifications.values()) {
      if (
        verification.verifierId !== callerId ||
        verification.createdAt.getTime() < windowStart.getTime()
      ) {
        continue;
      }
      const otherMilestone = state.milestones.get(verification.milestoneId);
      if (!otherMilestone) {
        continue;
      }
      const otherTree = state.trees.get(otherMilestone.treeId);
      if (otherTree && otherTree.planterId === tree.planterId) {
        pairwiseCount30d += 1;
      }
    }
    const planterPhashes: string[] = [];
    const planterImageUrls: string[] = [];
    for (const item of [...state.media.values()].sort((a, b) =>
      a.id.localeCompare(b.id),
    )) {
      if (item.treeId !== tree.id) {
        continue;
      }
      if (typeof item.phash === "string" && item.phash.length > 0) {
        planterPhashes.push(item.phash);
      }
      if (item.type === "IMAGE" && item.url.length > 0) {
        planterImageUrls.push(item.url);
      }
    }
    const bounty = tree.localBountyId
      ? state.localBounties.get(tree.localBountyId)
      : undefined;
    return {
      milestoneId: milestone.id,
      treeId: tree.id,
      planterId: tree.planterId,
      stage: milestone.stage,
      status: milestone.status,
      treeLatitude: tree.latitude,
      treeLongitude: tree.longitude,
      treeStatus: tree.status,
      treeArchivedAt: tree.archivedAt ? cloneDate(tree.archivedAt) : null,
      planterUsername: planter?.username ?? "",
      planterReferrer: planter?.referrer ?? null,
      callerUsername: caller?.username ?? "",
      callerReferrer: caller?.referrer ?? null,
      callerTrustTier: caller ? userTrustTier(caller) : "RESTRICTED",
      alreadyVerified,
      pairwiseCount30d,
      planterPhashes,
      planterImageUrls,
      bountyCreatorId: bounty?.creatorId ?? null,
      treeCountryCode: tree.countryCode ?? null,
      previousSubmission: latestSubmissionForUser(state, callerId, now),
    };
  }

  async function submitLocalVerification(
    input: {
      callerId: string;
      milestoneId: string;
      latitude: number;
      longitude: number;
      isAuthentic: boolean;
      mediaUrl: string;
      mediaHandle: string;
      capturedLat: number;
      capturedLng: number;
      capturedAt: Date;
      additionalInfo?: string;
      videoUrl?: string;
      phash: string | null;
      exifStatus: ExifStatus;
      exifTakenAt: Date | null;
      exifLat: number | null;
      exifLng: number | null;
      distanceMeters: number;
      captureWarnings?: readonly CaptureWarningCode[];
      aiContinuityMatched?: boolean | null;
      aiContinuityCheckedAt?: Date | null;
      gpsAccuracyMeters?: number | null;
      gpsAltitudeMeters?: number | null;
      gpsSpeedMps?: number | null;
      appliedMaxDistanceMeters?: number | null;
    },
    now: Date,
  ): Promise<TreeResult<LocalVerificationSubmissionResult>> {
    return state.runSerializable<TreeResult<LocalVerificationSubmissionResult>>(
      () => {
        const milestone = state.milestones.get(input.milestoneId);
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
        if (milestone.status !== "OPEN_LOCAL") {
          return failure(
            "verification_closed",
            409,
            "This milestone is not open for local verification",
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
        const existing = milestoneVerificationsFor(state, milestone.id);
        if (
          existing.some(
            (verification) => verification.verifierId === input.callerId,
          )
        ) {
          return failure(
            "already_verified",
            409,
            "You have already verified this milestone",
          );
        }
        const user = state.users.get(input.callerId);
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        if (userTrustTier(user) === "RESTRICTED") {
          return failure(
            "forbidden",
            403,
            "Restricted accounts cannot verify trees",
          );
        }
        const planter = state.users.get(tree.planterId);
        const pairwiseWindowStart = now.getTime() - 30 * DAY_MS;
        let pairwiseCount30d = 0;
        for (const verification of state.milestoneVerifications.values()) {
          if (
            verification.verifierId !== input.callerId ||
            verification.createdAt.getTime() < pairwiseWindowStart
          ) {
            continue;
          }
          const otherMilestone = state.milestones.get(
            verification.milestoneId,
          );
          if (!otherMilestone) {
            continue;
          }
          const otherTree = state.trees.get(otherMilestone.treeId);
          if (otherTree && otherTree.planterId === tree.planterId) {
            pairwiseCount30d += 1;
          }
        }
        const collusion = evaluateCollusionGuards({
          planterId: tree.planterId,
          planterUsername: planter?.username ?? "",
          planterReferrer: planter?.referrer ?? null,
          verifierId: input.callerId,
          verifierUsername: user.username,
          verifierReferrer: user.referrer ?? null,
          pairwiseCount30d,
        });
        if (!collusion.ok) {
          return collusion;
        }
        if (input.phash) {
          const existingPhashes: string[] = [];
          for (const item of state.media.values()) {
            if (typeof item.phash === "string" && item.phash.length > 0) {
              existingPhashes.push(item.phash);
            }
          }
          if (isDuplicatePhash(input.phash, existingPhashes)) {
            return failure(
              "duplicate_evidence",
              409,
              "Photo matches existing evidence",
            );
          }
        }
        const stake = computeEffectiveStake(
          trustTierConfig.baseStakes.LOCAL_VERIFY,
          userTrustTier(user),
        );
        if (user.points < stake) {
          return failure("insufficient_points", 400, "Insufficient points");
        }
        state.users.set(user.id, { ...user, points: user.points - stake });

        for (const item of state.media.values()) {
          if (item.url === input.mediaUrl) {
            return failure(
              "duplicate_evidence",
              409,
              "Media with this URL already exists",
            );
          }
        }

        const aiContinuityMatched = input.aiContinuityMatched ?? null;
        const warningSet = new Set<string>(input.captureWarnings ?? []);
        if (aiContinuityMatched === false) {
          warningSet.add("AI_CONTINUITY_MISMATCH");
        }
        if (aiContinuityMatched === null) {
          warningSet.add("AI_CONTINUITY_UNVERIFIED");
        }
        const captureWarnings = [...warningSet];
        const requiresJuryEscalation = captureWarnings.some((warning) =>
          HIGH_RISK_JURY_WARNINGS.has(warning as CaptureWarningCode),
        );
        const continuityUnverified =
          aiContinuityMatched === false || aiContinuityMatched === null;

        const verificationId = state.nextId("mver", (candidate) =>
          state.milestoneVerifications.has(candidate),
        );
        const verifierH3Res7 = indexTreeLocation(
          input.latitude,
          input.longitude,
        ).h3Res7;
        const verificationRecord: InMemoryMilestoneVerification = {
          id: verificationId,
          milestoneId: milestone.id,
          verifierId: user.id,
          channel: "LOCAL_PHYSICAL",
          treeIsAuthentic: input.isAuthentic,
          verifierLatitude: input.latitude,
          verifierLongitude: input.longitude,
          verifierH3Res7,
          distanceMeters: input.distanceMeters,
          stakeDebited: stake,
          additionalInfo: input.additionalInfo ?? null,
          rewardSettled: false,
          captureWarnings: captureWarnings as CaptureWarningCode[],
          aiContinuityMatched,
          aiContinuityCheckedAt: input.aiContinuityCheckedAt
            ? cloneDate(input.aiContinuityCheckedAt)
            : null,
          gpsAccuracyMeters: input.gpsAccuracyMeters ?? null,
          gpsAltitudeMeters: input.gpsAltitudeMeters ?? null,
          gpsSpeedMps: input.gpsSpeedMps ?? null,
          appliedMaxDistanceMeters: input.appliedMaxDistanceMeters ?? null,
          createdAt: cloneDate(now),
          updatedAt: cloneDate(now),
        };
        state.milestoneVerifications.set(verificationId, verificationRecord);

        const verificationMediaId = state.nextId("media", (candidate) =>
          state.media.has(candidate),
        );
        state.media.set(verificationMediaId, {
          id: verificationMediaId,
          url: input.mediaUrl,
          type: "IMAGE",
          handle: input.mediaHandle,
          treeId: null,
          treeVerificationId: null,
          milestoneId: null,
          milestoneVerificationId: verificationId,
          phash: input.phash,
          exifStatus: input.exifStatus,
          exifTakenAt: input.exifTakenAt
            ? cloneDate(input.exifTakenAt)
            : null,
          exifLatitude: input.exifLat,
          exifLongitude: input.exifLng,
          capturedLatitude: input.capturedLat,
          capturedLongitude: input.capturedLng,
          capturedAt: cloneDate(input.capturedAt),
          captureWarnings: captureWarnings as CaptureWarningCode[],
          gpsAccuracyMeters: input.gpsAccuracyMeters ?? null,
          gpsAltitudeMeters: input.gpsAltitudeMeters ?? null,
          gpsSpeedMps: input.gpsSpeedMps ?? null,
          isLandmarkPhoto: false,
        });
        if (input.videoUrl && input.videoUrl.length > 0) {
          const videoId = state.nextId("media", (candidate) =>
            state.media.has(candidate),
          );
          state.media.set(videoId, {
            id: videoId,
            url: input.videoUrl,
            type: "VIDEO",
            handle: null,
            treeId: null,
            treeVerificationId: null,
            milestoneId: null,
            milestoneVerificationId: verificationId,
          });
        }

        if (requiresJuryEscalation) {
          state.milestones.set(milestone.id, {
            ...milestone,
            status: "OPEN_JURY",
            escalatedJuryAt: cloneDate(now),
            aiUnverifiedFlag: continuityUnverified,
            updatedAt: cloneDate(now),
          });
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
            verificationId,
            milestoneId: milestone.id,
            treeId: tree.id,
            planterId: tree.planterId,
            settled: false,
            milestoneStatus: "OPEN_JURY",
          };
        }

        const quorum = checkMilestoneQuorum(
          existing.map((verification) => verification.treeIsAuthentic),
          input.isAuthentic,
          "OPEN_LOCAL",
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
            verificationId,
            milestoneId: milestone.id,
            treeId: tree.id,
            planterId: tree.planterId,
            settled: false,
            milestoneStatus: "OPEN_LOCAL",
          };
        }

        const outcome: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE" = quorum.result
          ? "VERIFIED_AUTHENTIC"
          : "VERIFIED_FAKE";
        const snapshot = buildMilestoneSettlementSnapshot(
          state,
          milestone,
          tree,
          outcome,
        );
        const plan = planMilestoneSettlement(snapshot, now);

        if (milestone.status !== "OPEN_LOCAL") {
          return failure(
            "verification_closed",
            409,
            "This milestone is not open for local verification",
          );
        }
        state.milestones.set(milestone.id, {
          ...milestone,
          status: outcome,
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
          verificationId,
          milestoneId: milestone.id,
          treeId: tree.id,
          planterId: tree.planterId,
          settled: true,
          milestoneStatus: outcome,
          referralActivation: applied.referralActivation,
          adoptionNotifications: applied.adoptionNotifications,
        };
      },
      (result) => result.ok,
    );
  }

  return {
    getVerificationUploadAuthSnapshot,
    getMilestoneEvidenceContext,
    getMilestoneScreeningContext,
    attachMilestoneEvidence,
    contestAiRejection,
    getLocalVerificationContext,
    submitLocalVerification,
  };
}
