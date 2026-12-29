import { verificationV2Config } from "@/config/rules";
import {
  buildTreeEvidenceAssetFolder,
  buildTreeVerificationAssetFolder,
} from "@/lib/media/rules";

import {
  buildTreeEventId,
  checkPhysicalProximity,
  evaluateCollusionGuards,
  formatDisputePanelEscalatedNotice,
  getTreeEvidenceAuthorization,
  getTreeVerificationUploadAuthorization,
} from "./rules";
import type {
  DisputePanelAssignmentDto,
  DisputePanelVoteResult,
  EvidenceAuthSnapshot,
  JuryAssignmentDto,
  JuryVoteResult,
  LocalVerificationSubmissionResult,
  MediaType,
  MilestoneEvidenceSubmissionResult,
  TreeAdminCaller,
  TreeCaller,
  TreeDeps,
  TreeEvent,
  TreeFailure,
  TreeLifecycle,
  TreePolicing,
  TreeResult,
} from "./types";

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

function storeUnavailable(error: unknown): TreeFailure {
  const message =
    error instanceof Error && error.message.length > 0
      ? error.message
      : "Tree store unavailable";
  return {
    ok: false,
    failure: "provider_unavailable",
    status: 503,
    message,
    retryable: true,
  };
}

function reportError(
  deps: TreeDeps,
  error: unknown,
  eventName: TreeEvent["name"],
): void {
  try {
    deps.onEventError?.(error, eventName);
  } catch {
    // Error reporting is best-effort.
  }
}

async function emitSafely(
  deps: TreeDeps,
  event: TreeEvent,
): Promise<void> {
  try {
    await deps.events.send(event);
  } catch (error) {
    reportError(deps, error, event.name);
  }
}

async function revalidateSafely(
  deps: TreeDeps,
  eventName: TreeEvent["name"],
): Promise<void> {
  try {
    await deps.revalidateApp?.();
  } catch (error) {
    // Revalidation is best-effort after a committed tree transition.
    reportError(deps, error, eventName);
  }
}

export function createTreeLifecycle(deps: TreeDeps): TreeLifecycle {
  const { stores, now = () => new Date() } = deps;

  async function createTree(
    caller: TreeCaller,
    input: {
      latitude: number;
      longitude: number;
      speciesName?: string;
      localBountyId?: string;
    },
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      const result = await stores.lifecycle.createTree(
        {
          callerId: caller.id,
          latitude: input.latitude,
          longitude: input.longitude,
          speciesName: input.speciesName,
          localBountyId: input.localBountyId,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.treePlanted(result.treeId),
        name: "tree/tree.planted",
        data: { treeId: result.treeId },
      });
      await revalidateSafely(deps, "tree/tree.planted");

      return { ok: true, treeId: result.treeId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function editTreeInfo(
    caller: TreeCaller,
    input: { treeId: string; additionalInfo?: string },
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      const result = await stores.lifecycle.editTreeInfo(
        {
          callerId: caller.id,
          treeId: input.treeId,
          additionalInfo: input.additionalInfo,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.infoUpdated(result.treeId, result.updatedAt),
        name: "tree/info.updated",
        data: { treeId: result.treeId },
      });
      await revalidateSafely(deps, "tree/info.updated");

      return { ok: true, treeId: result.treeId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function authorizeEvidenceUpload(
    caller: TreeCaller,
    treeId: string,
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      const snapshot = await stores.lifecycle.getEvidenceAuthSnapshot(
        treeId,
        now(),
      );
      const authorization = getTreeEvidenceAuthorization(
        snapshot,
        caller.id,
      );

      if (!authorization.ok) {
        return authorization;
      }

      return { ok: true, treeId: authorization.treeId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function authorizeVerificationUpload(
    caller: TreeCaller,
    treeId: string,
  ): Promise<TreeResult<{ treeId: string }>> {
    try {
      const snapshot =
        await stores.lifecycle.getVerificationUploadAuthSnapshot(
          treeId,
          caller.id,
        );
      const authorization = getTreeVerificationUploadAuthorization(
        snapshot,
        caller.id,
      );

      if (!authorization.ok) {
        return authorization;
      }

      return { ok: true, treeId: authorization.treeId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function maybeEmitRejectedImageCleanup(
    caller: TreeCaller,
    input: { treeId: string; url: string; type: MediaType; handle?: string },
    failure: TreeFailure,
  ): Promise<void> {
    if (
      failure.failure !== "max_evidence_reached" &&
      failure.failure !== "tree_not_editable"
    ) {
      return;
    }

    const plan = deps.media.planEvidenceDeletion({
      type: input.type,
      url: input.url,
      handle: input.handle,
      dedupeKey: `rejected:${input.treeId}`,
    });
    if (plan.action !== "delete") {
      return;
    }

    let snapshot: EvidenceAuthSnapshot | null;
    try {
      snapshot = await stores.lifecycle.getEvidenceAuthSnapshot(
        input.treeId,
        now(),
      );
    } catch {
      return;
    }
    if (!snapshot || snapshot.planterId !== caller.id) {
      return;
    }

    await emitSafely(deps, plan.event);
  }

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

  async function addTreeEvidence(
    caller: TreeCaller,
    input: {
      treeId: string;
      url: string;
      type: MediaType;
      handle?: string;
    },
  ): Promise<TreeResult<{ treeId: string; evidenceId: string }>> {
    try {
      const validation = deps.media.validateTreeEvidence({
        type: input.type,
        url: input.url,
        handle: input.handle,
      });
      if (!validation.ok) {
        return {
          ok: false,
          failure: "invalid_media",
          status: 400,
          message: validation.message,
        };
      }

      const result = await stores.lifecycle.addEvidence(
        {
          callerId: caller.id,
          treeId: input.treeId,
          url: input.url,
          type: input.type,
          handle: input.handle,
        },
        now(),
      );

      if (!result.ok) {
        await maybeEmitRejectedImageCleanup(caller, input, result);
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.evidenceAdded(result.evidenceId),
        name: "tree/evidence.added",
        data: { evidenceId: result.evidenceId },
      });
      await revalidateSafely(deps, "tree/evidence.added");

      return { ok: true, treeId: result.treeId, evidenceId: result.evidenceId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function deleteTreeEvidence(
    caller: TreeCaller,
    input: { evidenceId: string },
  ): Promise<TreeResult<{ evidenceId: string }>> {
    try {
      const result = await stores.lifecycle.deleteEvidence(
        {
          callerId: caller.id,
          evidenceId: input.evidenceId,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      const plan = deps.media.planEvidenceDeletion({
        type: result.type,
        url: result.url,
        handle: result.handle,
        dedupeKey: `evidence:${result.evidenceId}`,
      });
      if (plan.action === "delete") {
        await emitSafely(deps, plan.event);
      }

      await revalidateSafely(deps, "media/file.delete");

      return { ok: true, evidenceId: result.evidenceId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function submitVerification(
    caller: TreeCaller,
    input: {
      treeId: string;
      code: string;
      isAuthentic: boolean;
      additionalInfo?: string;
      type?: MediaType;
      url?: string;
    },
  ): Promise<
    TreeResult<{
      verificationId: string;
      treeStatus: "VERIFYING" | "VERIFIED";
    }>
  > {
    try {
      const result = await stores.lifecycle.submitVerification(
        {
          callerId: caller.id,
          treeId: input.treeId,
          code: input.code,
          isAuthentic: input.isAuthentic,
          additionalInfo: input.additionalInfo,
          type: input.type,
          url: input.url,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.verificationAdded(result.verificationId),
        name: "tree/verification.added",
        data: { verificationId: result.verificationId },
      });

      if (result.treeStatus === "VERIFIED") {
        await emitSafely(deps, {
          id: buildTreeEventId.verificationCompleted(result.treeId),
          name: "tree/verification.completed",
          data: { treeId: result.treeId },
        });
      }

      await revalidateSafely(deps, "tree/verification.added");

      return {
        ok: true,
        verificationId: result.verificationId,
        treeStatus: result.treeStatus,
      };
    } catch (error) {
      return storeUnavailable(error);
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
    },
  ): Promise<TreeResult<MilestoneEvidenceSubmissionResult>> {
    try {
      const nowDate = now();
      const context = await stores.lifecycle.getMilestoneEvidenceContext(
        input.milestoneId,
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
        );
        if (!proximity.ok) {
          return {
            ok: false,
            failure: "outside_physical_radius",
            status: 403,
            message: "You must be within 150 m of the tree",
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
      await revalidateSafely(deps, "tree/milestone.screen");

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
      );
      if (!proximity.ok) {
        return {
          ok: false,
          failure: "outside_physical_radius",
          status: 403,
          message: "You must be within 150 m of the tree to verify it",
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

      const submitted =
        await stores.lifecycle.submitLocalVerification(
          {
            callerId: caller.id,
            milestoneId: input.milestoneId,
            latitude: input.latitude,
            longitude: input.longitude,
            isAuthentic: input.isAuthentic,
            mediaUrl: capture.secureUrl ?? input.mediaUrl,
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

  async function claimOperationalRefill(
    caller: TreeCaller,
  ): Promise<TreeResult<{ points: number }>> {
    try {
      return await stores.lifecycle.claimOperationalRefill(
        { callerId: caller.id },
        now(),
      );
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  return {
    createTree,
    editTreeInfo,
    authorizeEvidenceUpload,
    authorizeVerificationUpload,
    addTreeEvidence,
    deleteTreeEvidence,
    submitVerification,
    submitMilestoneEvidence,
    contestAiRejection,
    submitLocalVerification,
    claimNextJuryAssignment,
    submitJuryVote,
    releaseJuryAssignment,
    claimOperationalRefill,
  };
}

export function createTreePolicing(deps: TreeDeps): TreePolicing {
  const { stores, now = () => new Date() } = deps;

  async function createTreeReport(
    caller: TreeCaller,
    input: { treeId: string; report: string; milestoneId?: string },
  ): Promise<TreeResult<{ reportId: string }>> {
    try {
      const result = await stores.policing.createReport(
        {
          callerId: caller.id,
          treeId: input.treeId,
          report: input.report,
          milestoneId: input.milestoneId,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.treeReported(result.reportId),
        name: "tree/tree.reported",
        data: {
          treeId: input.treeId,
          report: input.report,
          reporterId: caller.id,
          reportId: result.reportId,
          reporterUsername: result.reporterUsername,
          treeIsAuthentic: result.treeIsAuthentic,
        },
      });
      await revalidateSafely(deps, "tree/tree.reported");

      return { ok: true, reportId: result.reportId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function resolveReport(
    admin: TreeAdminCaller,
    input: {
      reportId: string;
      resolution: "AGREED" | "DECLINED";
      notes: string;
    },
  ): Promise<TreeResult<{ reportId: string }>> {
    try {
      const result = await stores.policing.resolveReport(
        {
          reportId: input.reportId,
          resolution: input.resolution,
          notes: input.notes,
          adminUsername: admin.username,
        },
        now(),
      );

      if (!result.ok) {
        return result;
      }

      await emitSafely(deps, {
        id: buildTreeEventId.reportResolved(result.reportId),
        name: "tree/report.resolved",
        data: {
          reportId: result.reportId,
          notes: input.notes,
          treeId: result.treeId,
          resolution: result.resolution,
          resolver: result.resolver,
          treeWasAuthentic: result.treeWasAuthentic,
        },
      });
      await revalidateSafely(deps, "tree/report.resolved");

      return { ok: true, reportId: result.reportId };
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function claimNextDisputePanelAssignment(
    caller: TreeCaller,
  ): Promise<TreeResult<DisputePanelAssignmentDto>> {
    try {
      return await stores.policing.claimNextDisputePanelAssignment(
        { panelistId: caller.id },
        now(),
      );
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function submitDisputePanelVote(
    caller: TreeCaller,
    input: {
      reportId: string;
      vote: "AGREED" | "DECLINED";
      notes: string;
    },
  ): Promise<TreeResult<DisputePanelVoteResult>> {
    if (input.vote !== "AGREED" && input.vote !== "DECLINED") {
      return {
        ok: false,
        failure: "invalid_vote",
        status: 400,
        message: "Dispute panel votes must be AGREED or DECLINED",
      };
    }
    try {
      const result = await stores.policing.submitDisputePanelVote(
        {
          panelistId: caller.id,
          reportId: input.reportId,
          vote: input.vote,
          notes: input.notes,
        },
        now(),
      );
      if (!result.ok) {
        return result;
      }

      if (result.autoResolved) {
        let context: Awaited<
          ReturnType<TreeDeps["stores"]["workers"]["getReportResolutionContext"]>
        > = null;
        try {
          context = await stores.workers.getReportResolutionContext(
            result.reportId,
          );
        } catch (error) {
          reportError(deps, error, "tree/report.resolved");
        }
        if (context) {
          const postResolutionTargetAuthentic =
            context.milestoneStatus != null
              ? context.milestoneStatus === "VERIFIED_AUTHENTIC"
              : context.treeIsAuthentic;
          const treeWasAuthentic =
            result.treeWasAuthentic ??
            (context.resolution === "AGREED"
              ? !postResolutionTargetAuthentic
              : postResolutionTargetAuthentic);
          const payload = {
            reportId: result.reportId,
            notes: context.notes || input.notes,
            treeId: context.treeId,
            resolution: context.resolution,
            resolver: context.resolver,
            treeWasAuthentic,
          };
          await emitSafely(deps, {
            id: buildTreeEventId.reportResolved(result.reportId),
            name: "tree/report.resolved",
            data: payload,
          });
        }
      } else if (result.escalatedToAdmin) {
        await emitSafely(deps, {
          id: buildTreeEventId.tgDisputePanelEscalated(result.reportId),
          name: "notifications/telegram.post",
          data: {
            message: formatDisputePanelEscalatedNotice(
              { reportId: result.reportId },
              deps.config,
            ),
            type: "BUG_REPORT",
          },
        });
      }

      await revalidateSafely(deps, "tree/report.resolved");
      return result;
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  async function releaseDisputePanelAssignment(
    caller: TreeCaller,
    input: { reportId: string },
  ): Promise<TreeResult<{ reportId: string }>> {
    try {
      return await stores.policing.releaseDisputePanelAssignment(
        { panelistId: caller.id, reportId: input.reportId },
        now(),
      );
    } catch (error) {
      return storeUnavailable(error);
    }
  }

  return {
    createTreeReport,
    resolveReport,
    claimNextDisputePanelAssignment,
    submitDisputePanelVote,
    releaseDisputePanelAssignment,
  };
}
