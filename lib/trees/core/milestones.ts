import { verificationV2Config } from "@/config/rules";
import type { CaptureWarningCode } from "@/lib/media/types";
import {
  buildTreeEvidenceAssetFolder,
  buildTreeVerificationAssetFolder,
} from "@/lib/media/rules";
import {
  buildReferralActivatedNotice,
  buildUserNotifyEventId,
  buildVerificationVerdictNotice,
  type NotificationTriggerPayload,
} from "@/lib/notifications/triggers";

import {
  buildTreeEventId,
  checkPhysicalProximity,
  evaluateCollusionGuards,
  evaluateGpsSpoofFlags,
} from "../rules";
import type {
  JuryAssignmentDto,
  JuryVoteResult,
  LocalVerificationSubmissionResult,
  MediaType,
  MilestoneEvidenceSubmissionResult,
  TreeCaller,
  TreeDeps,
  TreeLifecycle,
  TreeResult,
} from "../types";
import { emitSafely, revalidateSafely, storeUnavailable } from "./shared";

const HOUR_MS = 60 * 60 * 1000;
const MILESTONE_CAPTURE_CLEANUP_FAILURES: ReadonlySet<string> = new Set([
  "stale_photo",
  "exif_location_mismatch",
  "capture_timestamp_invalid",
  "duplicate_evidence",
]);
const VERIFICATION_CAPTURE_CLEANUP_FAILURES: ReadonlySet<string> = new Set([
  "stale_photo",
  "exif_location_mismatch",
  "capture_timestamp_invalid",
  "duplicate_evidence",
  "verifier_photo_not_distinct",
]);

function toDate(value: Date | string): Date {
  return value instanceof Date
    ? new Date(value.getTime())
    : new Date(value);
}

function mergeWarnings(
  ...groups: readonly (readonly CaptureWarningCode[])[]
): CaptureWarningCode[] {
  const warnings = new Set<CaptureWarningCode>();
  for (const group of groups) {
    for (const warning of group) {
      warnings.add(warning);
    }
  }
  return [...warnings];
}

type TreeMilestoneOperations = Pick<
  TreeLifecycle,
  | "submitMilestoneEvidence"
  | "contestAiRejection"
  | "submitLocalVerification"
  | "claimNextJuryAssignment"
  | "submitJuryVote"
  | "releaseJuryAssignment"
>;

export function createTreeMilestoneOperations(
  deps: TreeDeps,
): TreeMilestoneOperations {
  const { stores, now = () => new Date() } = deps;

  async function emitRejectedUploadCleanup(input: {
    type: MediaType;
    url: string;
    handle?: string;
    dedupeKey: string;
  }): Promise<void> {
    try {
      const plan = deps.media.planEvidenceDeletion({
        type: input.type,
        url: input.url,
        handle: input.handle,
        dedupeKey: input.dedupeKey,
      });
      if (plan.action === "delete") {
        await emitSafely(deps, plan.event);
      }
    } catch {
      // Orphan cleanup is best-effort and must not mask the domain failure.
    }
  }

  async function submitMilestoneEvidence(
    caller: TreeCaller,
    input: {
      milestoneId: string;
      url: string;
      type: MediaType;
      handle?: string;
      capturedLat: number;
      capturedLng: number;
      capturedAt: Date | string;
      gpsAccuracyMeters?: number | null;
      gpsAltitudeMeters?: number | null;
      gpsSpeedMps?: number | null;
      ipCountryCode?: string | null;
      isLandmarkPhoto?: boolean;
    },
  ): Promise<TreeResult<MilestoneEvidenceSubmissionResult>> {
    try {
      const nowDate = now();
      const context = await stores.lifecycle.getMilestoneEvidenceContext(
        input.milestoneId,
        nowDate,
      );
      if (!context || context.treeArchivedAt !== null) {
        return {
          ok: false,
          failure: "not_found",
          status: 404,
          message: "Milestone not found",
        };
      }
      if (context.treeStatus === "FLAGGED") {
        return {
          ok: false,
          failure: "tree_not_editable",
          status: 409,
          message: "This tree is flagged under dispute review",
        };
      }
      if (context.planterId !== caller.id) {
        return {
          ok: false,
          failure: "forbidden",
          status: 403,
          message: "You can only submit evidence for trees you planted",
        };
      }
      if (input.type !== "IMAGE") {
        return {
          ok: false,
          failure: "invalid_media",
          status: 400,
          message: "Milestone evidence must be an image",
        };
      }
      if (!input.handle || input.handle.trim().length === 0) {
        return {
          ok: false,
          failure: "invalid_media",
          status: 400,
          message: "A media handle is required",
        };
      }
      const imageCount = context.imageCount ?? 0;
      const landmarkRequested =
        context.requiresLandmarkPhoto === true && input.isLandmarkPhoto === true;
      const landmarkAttachment =
        landmarkRequested &&
        imageCount === 1 &&
        (context.status === "AI_SCREENING" ||
          context.status === "AI_PENDING_RETRY" ||
          context.status === "OPEN_LOCAL" ||
          context.status === "OPEN_JURY");
      if (context.status === "AI_REJECTED") {
        if (context.aiReuploadUsed) {
          return {
            ok: false,
            failure: "milestone_not_editable",
            status: 409,
            message: "Free re-upload has already been used",
          };
        }
        if (
          context.rejectedAt !== null &&
          nowDate.getTime() - context.rejectedAt.getTime() >
            verificationV2Config.aiRejectGraceHours * HOUR_MS
        ) {
          return {
            ok: false,
            failure: "milestone_not_editable",
            status: 409,
            message: "Evidence re-upload window has expired",
          };
        }
        if (
          context.windowClosesAt !== null &&
          context.windowClosesAt !== undefined &&
          nowDate.getTime() > context.windowClosesAt.getTime()
        ) {
          return {
            ok: false,
            failure: "milestone_not_editable",
            status: 409,
            message: "Evidence re-upload window has expired",
          };
        }
      } else if (landmarkAttachment) {
        // Dedicated wide-angle landmark uploads may be attached while
        // screening, local verification, or jury review is in progress.
      } else if (context.status !== "AWAITING_EVIDENCE") {
        return {
          ok: false,
          failure: "milestone_not_editable",
          status: 409,
          message: "Milestone is not awaiting evidence",
        };
      } else if (
        (context.windowOpensAt !== null &&
          context.windowOpensAt !== undefined &&
          nowDate.getTime() < context.windowOpensAt.getTime()) ||
        (context.windowClosesAt !== null &&
          context.windowClosesAt !== undefined &&
          nowDate.getTime() > context.windowClosesAt.getTime())
      ) {
        return {
          ok: false,
          failure: "milestone_not_editable",
          status: 409,
          message: "Evidence submission window is closed",
        };
      }

      if (
        context.stage === "SURVIVAL_90D" ||
        context.stage === "SURVIVAL_365D"
      ) {
        const proximity = checkPhysicalProximity(
          {
            latitude: context.treeLatitude,
            longitude: context.treeLongitude,
          },
          { latitude: input.capturedLat, longitude: input.capturedLng },
          { gpsAccuracyMeters: input.gpsAccuracyMeters ?? null },
        );
        if (!proximity.ok) {
          return {
            ok: false,
            failure: "outside_physical_radius",
            status: 403,
            message: `You must be within ${proximity.appliedMaxDistanceMeters} m of the tree`,
          };
        }
      }

      const capturedAt = toDate(input.capturedAt);
      let capture;
      try {
        capture = await deps.media.inspectAndValidateUpload({
          handle: input.handle,
          purpose: "evidence",
          treeLatitude: context.treeLatitude,
          treeLongitude: context.treeLongitude,
          capturedLat: input.capturedLat,
          capturedLng: input.capturedLng,
          capturedAt,
          expectedFolder: buildTreeEvidenceAssetFolder(context.treeId),
          submittedUrl: input.url,
        });
      } catch (error) {
        return storeUnavailable(error);
      }
      if (!capture.ok) {
        if (MILESTONE_CAPTURE_CLEANUP_FAILURES.has(capture.failure)) {
          await emitRejectedUploadCleanup({
            type: "IMAGE",
            url: input.url,
            handle: input.handle,
            dedupeKey: `rejected-milestone:${input.milestoneId}:${input.handle}`,
          });
        }
        return {
          ok: false,
          failure: capture.failure,
          status: capture.status,
          message: capture.message,
        };
      }

      const spoofWarnings = evaluateGpsSpoofFlags({
        latitude: input.capturedLat,
        longitude: input.capturedLng,
        gpsAccuracyMeters: input.gpsAccuracyMeters ?? null,
        gpsAltitudeMeters: input.gpsAltitudeMeters ?? null,
        gpsSpeedMps: input.gpsSpeedMps ?? null,
        capturedAt,
        ipCountryCode: input.ipCountryCode ?? null,
        treeCountryCode: context.treeCountryCode ?? null,
        previousSubmission: context.previousSubmission ?? null,
      });
      const captureWarnings = mergeWarnings(
        capture.captureWarnings,
        spoofWarnings,
      );

      const attached = await stores.lifecycle.attachMilestoneEvidence(
        {
          callerId: caller.id,
          milestoneId: input.milestoneId,
          url: capture.secureUrl ?? input.url,
          type: input.type,
          handle: input.handle,
          capturedLat: input.capturedLat,
          capturedLng: input.capturedLng,
          capturedAt,
          phash: capture.phash,
          exifStatus: capture.exifStatus,
          exifTakenAt: capture.exifTakenAt,
          exifLat: capture.exifLat,
          exifLng: capture.exifLng,
          captureWarnings,
          gpsAccuracyMeters: input.gpsAccuracyMeters ?? null,
          gpsAltitudeMeters: input.gpsAltitudeMeters ?? null,
          gpsSpeedMps: input.gpsSpeedMps ?? null,
          isLandmarkPhoto: landmarkRequested,
        },
        nowDate,
      );
      if (!attached.ok) {
        if (
          attached.failure === "duplicate_evidence" ||
          attached.failure === "milestone_not_editable"
        ) {
          await emitRejectedUploadCleanup({
            type: "IMAGE",
            url: capture.secureUrl ?? input.url,
            handle: input.handle,
            dedupeKey: `rejected-milestone:${input.milestoneId}:${input.handle}`,
          });
        }
        return attached;
      }

      for (const item of attached.replacedMedia ?? []) {
        await emitRejectedUploadCleanup({
          type: item.type,
          url: item.url,
          handle: item.handle ?? undefined,
          dedupeKey: `replaced-ai-rejected:${item.id}`,
        });
      }

      if (!landmarkAttachment) {
        await emitSafely(deps, {
          id: buildTreeEventId.milestoneScreen(
            attached.milestoneId,
            attached.mediaId,
          ),
          name: "tree/milestone.screen",
          data: {
            milestoneId: attached.milestoneId,
            mediaId: attached.mediaId,
          },
        });
      }
      await revalidateSafely(deps, "tree/milestone.screen");
      await emitSafely(deps, {
        id: buildTreeEventId.h3CellStatsRefreshTree(
          attached.treeId,
          `milestone-evidence:${attached.milestoneId}:${attached.mediaId}`,
        ),
        name: "h3/cell-stats.refresh",
        data: { treeId: attached.treeId },
      });

      return {
        ok: true,
        milestoneId: attached.milestoneId,
        treeId: attached.treeId,
        mediaId: attached.mediaId,
      };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function contestAiRejection(
    caller: TreeCaller,
    input: { milestoneId: string; reason: string },
  ): Promise<TreeResult<{ milestoneId: string }>> {
    try {
      const result = await stores.lifecycle.contestAiRejection(
        {
          callerId: caller.id,
          milestoneId: input.milestoneId,
          reason: input.reason,
        },
        now(),
      );
      if (!result.ok) {
        return result;
      }
      await revalidateSafely(deps, "tree/milestone.screen");
      await emitSafely(deps, {
        id: buildTreeEventId.h3CellStatsRefreshTree(
          result.treeId,
          `contest-ai-rejection:${result.milestoneId}`,
        ),
        name: "h3/cell-stats.refresh",
        data: { treeId: result.treeId },
      });
      return { ok: true, milestoneId: result.milestoneId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function submitLocalVerification(
    caller: TreeCaller,
    input: {
      milestoneId: string;
      latitude: number;
      longitude: number;
      isAuthentic: boolean;
      mediaUrl: string;
      mediaHandle: string;
      capturedLat: number;
      capturedLng: number;
      capturedAt: Date | string;
      additionalInfo?: string;
      videoUrl?: string;
      gpsAccuracyMeters?: number | null;
      gpsAltitudeMeters?: number | null;
      gpsSpeedMps?: number | null;
      ipCountryCode?: string | null;
    },
  ): Promise<TreeResult<LocalVerificationSubmissionResult>> {
    try {
      const nowDate = now();
      const context = await stores.lifecycle.getLocalVerificationContext(
        input.milestoneId,
        caller.id,
        nowDate,
      );
      if (!context || context.treeArchivedAt !== null) {
        return {
          ok: false,
          failure: "not_found",
          status: 404,
          message: "Milestone not found",
        };
      }
      if (context.treeStatus === "FLAGGED") {
        return {
          ok: false,
          failure: "verification_closed",
          status: 409,
          message: "This tree is flagged under dispute review",
        };
      }
      if (context.status !== "OPEN_LOCAL") {
        return {
          ok: false,
          failure: "verification_closed",
          status: 409,
          message: "This milestone is not open for local verification",
        };
      }
      if (context.planterId === caller.id) {
        return {
          ok: false,
          failure: "self_verification",
          status: 403,
          message: "You cannot verify your own tree",
        };
      }
      if (
        context.bountyCreatorId &&
        context.bountyCreatorId === caller.id
      ) {
        return {
          ok: false,
          failure: "forbidden",
          status: 403,
          message: "Local bounty creators cannot verify trees in their own bounty",
        };
      }
      if (context.callerTrustTier === "RESTRICTED") {
        return {
          ok: false,
          failure: "forbidden",
          status: 403,
          message: "Restricted accounts cannot verify trees",
        };
      }
      if (context.alreadyVerified) {
        return {
          ok: false,
          failure: "already_verified",
          status: 409,
          message: "You have already verified this milestone",
        };
      }

      const proximity = checkPhysicalProximity(
        {
          latitude: context.treeLatitude,
          longitude: context.treeLongitude,
        },
        { latitude: input.latitude, longitude: input.longitude },
        { gpsAccuracyMeters: input.gpsAccuracyMeters ?? null },
      );
      if (!proximity.ok) {
        return {
          ok: false,
          failure: "outside_physical_radius",
          status: 403,
          message: `You must be within ${proximity.appliedMaxDistanceMeters} m of the tree to verify it`,
        };
      }

      const collusion = evaluateCollusionGuards({
        planterId: context.planterId,
        planterUsername: context.planterUsername,
        planterReferrer: context.planterReferrer,
        verifierId: caller.id,
        verifierUsername: context.callerUsername,
        verifierReferrer: context.callerReferrer,
        pairwiseCount30d: context.pairwiseCount30d,
      });
      if (!collusion.ok) {
        return collusion;
      }

      if (!input.mediaHandle || !input.mediaUrl) {
        return {
          ok: false,
          failure: "invalid_media",
          status: 400,
          message: "A fresh verification photo is required",
        };
      }

      const capturedAt = toDate(input.capturedAt);
      let capture;
      try {
        capture = await deps.media.inspectAndValidateUpload({
          handle: input.mediaHandle,
          purpose: "verification",
          treeLatitude: context.treeLatitude,
          treeLongitude: context.treeLongitude,
          capturedLat: input.capturedLat,
          capturedLng: input.capturedLng,
          capturedAt,
          planterPhashes: context.planterPhashes,
          expectedFolder: buildTreeVerificationAssetFolder(context.treeId),
          submittedUrl: input.mediaUrl,
        });
      } catch (error) {
        return storeUnavailable(error);
      }
      if (!capture.ok) {
        if (VERIFICATION_CAPTURE_CLEANUP_FAILURES.has(capture.failure)) {
          await emitRejectedUploadCleanup({
            type: "IMAGE",
            url: input.mediaUrl,
            handle: input.mediaHandle,
            dedupeKey: `rejected-verification:${input.milestoneId}:${input.mediaHandle}`,
          });
        }
        return {
          ok: false,
          failure: capture.failure,
          status: capture.status,
          message: capture.message,
        };
      }

      const verifierImageUrl = capture.secureUrl ?? input.mediaUrl;
      let aiContinuityMatched: boolean | null = null;
      let aiContinuityCheckedAt: Date | null = null;
      if (deps.visionScreener?.checkVerifierContinuity) {
        aiContinuityCheckedAt = nowDate;
        try {
          const continuity =
            await deps.visionScreener.checkVerifierContinuity({
              planterImageUrls: context.planterImageUrls,
              verifierImageUrl,
            });
          aiContinuityMatched = continuity.ok ? continuity.matched : null;
        } catch {
          aiContinuityMatched = null;
        }
      }

      const spoofBase = {
        gpsAccuracyMeters: input.gpsAccuracyMeters ?? null,
        gpsAltitudeMeters: input.gpsAltitudeMeters ?? null,
        gpsSpeedMps: input.gpsSpeedMps ?? null,
        capturedAt,
        ipCountryCode: input.ipCountryCode ?? null,
        treeCountryCode: context.treeCountryCode ?? null,
        previousSubmission: context.previousSubmission ?? null,
      };
      // Judge the captured photo coordinates too: the photo's telemetry belongs
      // to capturedLat/capturedLng, while the verifier's live walking position
      // can independently be spoofed. mergeWarnings deduplicates shared flags.
      const spoofWarnings = mergeWarnings(
        evaluateGpsSpoofFlags({
          ...spoofBase,
          latitude: input.capturedLat,
          longitude: input.capturedLng,
        }),
        evaluateGpsSpoofFlags({
          ...spoofBase,
          latitude: input.latitude,
          longitude: input.longitude,
        }),
      );
      const captureWarnings = mergeWarnings(
        capture.captureWarnings,
        spoofWarnings,
      );

      const submitted =
        await stores.lifecycle.submitLocalVerification(
          {
            callerId: caller.id,
            milestoneId: input.milestoneId,
            latitude: input.latitude,
            longitude: input.longitude,
            isAuthentic: input.isAuthentic,
            mediaUrl: verifierImageUrl,
            mediaHandle: input.mediaHandle,
            capturedLat: input.capturedLat,
            capturedLng: input.capturedLng,
            capturedAt,
            additionalInfo: input.additionalInfo,
            videoUrl: input.videoUrl,
            phash: capture.phash,
            exifStatus: capture.exifStatus,
            exifTakenAt: capture.exifTakenAt,
            exifLat: capture.exifLat,
            exifLng: capture.exifLng,
            distanceMeters: proximity.distanceMeters,
            captureWarnings,
            aiContinuityMatched,
            aiContinuityCheckedAt,
            gpsAccuracyMeters: input.gpsAccuracyMeters ?? null,
            gpsAltitudeMeters: input.gpsAltitudeMeters ?? null,
            gpsSpeedMps: input.gpsSpeedMps ?? null,
            appliedMaxDistanceMeters: proximity.appliedMaxDistanceMeters,
          },
          nowDate,
        );
      if (!submitted.ok) {
        // The media/file.delete worker independently verifies countByHandle(handle) === 0
        // before calling Cloudinary destroy. Only emit cleanup on failures where this new
        // upload cannot be attached; skip already_verified/auth/collusion/not_found.
        if (
          submitted.failure === "duplicate_evidence" ||
          submitted.failure === "verification_closed" ||
          submitted.failure === "insufficient_points"
        ) {
          await emitRejectedUploadCleanup({
            type: "IMAGE",
            url: capture.secureUrl ?? input.mediaUrl,
            handle: input.mediaHandle,
            dedupeKey: `rejected-verification:${input.milestoneId}:${input.mediaHandle}`,
          });
        }
        return submitted;
      }

      await revalidateSafely(deps, "tree/milestone.screen");
      await emitSafely(deps, {
        id: buildTreeEventId.h3CellStatsRefreshTree(
          submitted.treeId,
          `local-verification:${submitted.verificationId}:${submitted.milestoneStatus}`,
        ),
        name: "h3/cell-stats.refresh",
        data: { treeId: submitted.treeId },
      });

      const notifications: NotificationTriggerPayload[] = [];
      if (
        submitted.settled &&
        submitted.planterId &&
        (submitted.milestoneStatus === "VERIFIED_AUTHENTIC" ||
          submitted.milestoneStatus === "VERIFIED_FAKE")
      ) {
        notifications.push(
          buildVerificationVerdictNotice({
            userId: submitted.planterId,
            milestoneId: submitted.milestoneId,
            treeId: submitted.treeId,
            status: submitted.milestoneStatus,
          }),
        );
      }
      const referral = submitted.referralActivation;
      if (referral) {
        notifications.push(
          buildReferralActivatedNotice({
            userId: referral.referrerUserId,
            referredUserId: referral.referredUserId,
            sourceType: referral.sourceType,
            shares: referral.shares,
          }),
        );
      }
      if (submitted.adoptionNotifications?.length) {
        notifications.push(...submitted.adoptionNotifications);
      }
      if (notifications.length > 0) {
        await emitSafely(deps, {
          id: buildUserNotifyEventId(
            `local-verification:${submitted.milestoneId}:${submitted.verificationId}`,
            notifications,
          ),
          name: "notifications/user.notify",
          data: { notifications },
        });
      }

      return {
        ok: true,
        verificationId: submitted.verificationId,
        milestoneId: submitted.milestoneId,
        treeId: submitted.treeId,
        settled: submitted.settled,
        milestoneStatus: submitted.milestoneStatus,
      };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function claimNextJuryAssignment(
    caller: TreeCaller,
  ): Promise<TreeResult<JuryAssignmentDto>> {
    try {
      const random = deps.random ?? Math.random;
      const result = await stores.lifecycle.claimNextJuryAssignment(
        { stewardId: caller.id, random },
        now(),
      );
      return result;
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function submitJuryVote(
    caller: TreeCaller,
    input: { assignmentId: string; isAuthentic: boolean; notes?: string },
  ): Promise<TreeResult<JuryVoteResult>> {
    try {
      const result = await stores.lifecycle.submitJuryVote(
        {
          stewardId: caller.id,
          assignmentId: input.assignmentId,
          isAuthentic: input.isAuthentic,
          notes: input.notes,
        },
        now(),
      );
      if (!result.ok) {
        return result;
      }
      await revalidateSafely(deps, "tree/milestone.screen");
      if (result.treeId) {
        await emitSafely(deps, {
          id: buildTreeEventId.h3CellStatsRefreshTree(
            result.treeId,
            `jury-vote:${result.assignmentId}:${result.milestoneStatus ?? "submitted"}`,
          ),
          name: "h3/cell-stats.refresh",
          data: { treeId: result.treeId },
        });
      }

      const notifications: NotificationTriggerPayload[] = [];
      if (
        result.settled &&
        result.treeId &&
        result.milestoneId &&
        result.planterId &&
        (result.milestoneStatus === "VERIFIED_AUTHENTIC" ||
          result.milestoneStatus === "VERIFIED_FAKE")
      ) {
        notifications.push(
          buildVerificationVerdictNotice({
            userId: result.planterId,
            milestoneId: result.milestoneId,
            treeId: result.treeId,
            status: result.milestoneStatus,
          }),
        );
      }
      const referral = result.referralActivation;
      if (referral) {
        notifications.push(
          buildReferralActivatedNotice({
            userId: referral.referrerUserId,
            referredUserId: referral.referredUserId,
            sourceType: referral.sourceType,
            shares: referral.shares,
          }),
        );
      }
      if (result.adoptionNotifications?.length) {
        notifications.push(...result.adoptionNotifications);
      }
      if (notifications.length > 0) {
        await emitSafely(deps, {
          id: buildUserNotifyEventId(
            `jury-vote:${result.assignmentId}:${result.milestoneId ?? "unknown"}`,
            notifications,
          ),
          name: "notifications/user.notify",
          data: { notifications },
        });
      }
      return result;
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function releaseJuryAssignment(
    caller: TreeCaller,
    input: { assignmentId: string },
  ): Promise<TreeResult<{ assignmentId: string }>> {
    try {
      return await stores.lifecycle.releaseJuryAssignment(
        { stewardId: caller.id, assignmentId: input.assignmentId },
        now(),
      );
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  return {
    submitMilestoneEvidence,
    contestAiRejection,
    submitLocalVerification,
    claimNextJuryAssignment,
    submitJuryVote,
    releaseJuryAssignment,
  };
}
