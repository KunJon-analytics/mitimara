import { Prisma } from "@/generated/prisma/client";
import { verificationV2Config } from "@/config/rules";
import type { CaptureWarningCode } from "@/lib/media/types";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import { SPOOF_WARNING_CODES } from "../../rules";
import type {
  ExifStatus,
  MediaType,
  TreeLifecycleStorePort,
  TreeResult,
} from "../../types";
import { failure, type SerializableRunner } from "../shared";
import {
  HOUR_MS,
  hasDuplicateMediaPhash,
  type AttachMilestoneEvidenceResult,
} from "./shared";

export function createMilestoneEvidenceStore(
  runSerializable: SerializableRunner,
): Pick<
  TreeLifecycleStorePort,
  "attachMilestoneEvidence" | "contestAiRejection"
> {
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
    try {
      return await runSerializable<TreeResult<AttachMilestoneEvidenceResult>>(
        async (tx) => {
          const milestone = await tx.treeMilestone.findUnique({
            where: { id: input.milestoneId },
            select: {
              id: true,
              treeId: true,
              status: true,
              aiReuploadUsed: true,
              updatedAt: true,
              rejectedAt: true,
              windowOpensAt: true,
              windowClosesAt: true,
              requiresLandmarkPhoto: true,
              media: {
                where: { type: "IMAGE" },
                select: { id: true },
              },
              tree: {
                select: {
                  id: true,
                  planterId: true,
                  status: true,
                  archivedAt: true,
                },
              },
            },
          });
          if (!milestone || !milestone.tree) {
            return failure("not_found", 404, "Milestone not found");
          }
          if (milestone.tree.archivedAt !== null) {
            return failure("not_found", 404, "Milestone not found");
          }
          if (milestone.tree.status === "FLAGGED") {
            return failure(
              "tree_not_editable",
              409,
              "This tree is flagged under dispute review",
            );
          }
          if (milestone.tree.planterId !== input.callerId) {
            return failure(
              "forbidden",
              403,
              "You can only submit evidence for trees you planted",
            );
          }
          const tree = milestone.tree;
          const isLandmarkPhoto =
            milestone.requiresLandmarkPhoto === true &&
            input.isLandmarkPhoto === true;
          const existingImageCount = (milestone.media ?? []).length;
          const landmarkAttachment =
            isLandmarkPhoto &&
            existingImageCount === 1 &&
            (milestone.status === "AI_SCREENING" ||
              milestone.status === "AI_PENDING_RETRY" ||
              milestone.status === "OPEN_LOCAL" ||
              milestone.status === "OPEN_JURY");
          let aiReuploadUsed = milestone.aiReuploadUsed;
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
          } else {
            if (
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
          }

          if (
            input.phash &&
            (await hasDuplicateMediaPhash(
              tx,
              input.phash,
              verificationV2Config.phashDuplicateMaxDistance,
            ))
          ) {
            return failure(
              "duplicate_evidence",
              409,
              "Photo matches existing evidence",
            );
          }

          let replacedMedia:
            | Readonly<{
                id: string;
                url: string;
                type: MediaType;
                handle: string | null;
              }>[]
            | undefined;
          if (milestone.status === "AI_REJECTED") {
            replacedMedia = await tx.media.findMany({
              where: { milestoneId: milestone.id, type: "IMAGE" },
              select: { id: true, url: true, type: true, handle: true },
            });
            await tx.media.deleteMany({
              where: { milestoneId: milestone.id, type: "IMAGE" },
            });
          }

          const captureWarnings = [...(input.captureWarnings ?? [])];
          const hasSpoofWarning = captureWarnings.some((warning) =>
            SPOOF_WARNING_CODES.has(warning as CaptureWarningCode),
          );
          const media = await tx.media.create({
            data: {
              url: input.url,
              type: input.type,
              handle: input.handle ?? null,
              treeId: tree.id,
              milestoneId: milestone.id,
              phash: input.phash,
              exifStatus: input.exifStatus,
              exifTakenAt: input.exifTakenAt,
              exifLatitude: input.exifLat,
              exifLongitude: input.exifLng,
              capturedLatitude: input.capturedLat,
              capturedLongitude: input.capturedLng,
              capturedAt: input.capturedAt,
              captureWarnings,
              gpsAccuracyMeters: input.gpsAccuracyMeters ?? null,
              gpsAltitudeMeters: input.gpsAltitudeMeters ?? null,
              gpsSpeedMps: input.gpsSpeedMps ?? null,
              isLandmarkPhoto,
            },
            select: { id: true },
          });

          if (!landmarkAttachment) {
            const milestoneUpdate = await tx.treeMilestone.updateMany({
              where: {
                id: milestone.id,
                status: { in: ["AWAITING_EVIDENCE", "AI_REJECTED"] },
              },
              data: {
                status: hasSpoofWarning ? "OPEN_JURY" : "AI_SCREENING",
                ...(hasSpoofWarning ? { escalatedJuryAt: now } : {}),
                aiVerdict: null,
                aiConfidence: null,
                aiSummary: null,
                contestReason: null,
                rejectedAt: null,
                aiRawSignals: Prisma.JsonNull,
                aiReuploadUsed,
                aiAttempts: 0,
                aiUnverifiedFlag: false,
                aiNextRetryAt: null,
                updatedAt: now,
              },
            });
            if (milestoneUpdate.count !== 1) {
              throw new Error("Milestone status changed during evidence upload");
            }
          }

          const treeUpdate = await tx.tree.updateMany({
            where: { id: tree.id },
            data: {
              ...(tree.status === "PLANTED" || tree.status === "LISTED"
                ? { status: "LISTED" as const }
                : {}),
              updatedAt: now,
            },
          });
          if (treeUpdate.count !== 1) {
            throw new Error("Tree changed during evidence upload");
          }

          return {
            ok: true as const,
            milestoneId: milestone.id,
            treeId: tree.id,
            mediaId: media.id,
            ...(replacedMedia && replacedMedia.length > 0
              ? { replacedMedia }
              : {}),
          };
        },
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

  async function contestAiRejection(
    input: { callerId: string; milestoneId: string; reason: string },
    now: Date,
  ): Promise<TreeResult<{ milestoneId: string; treeId: string }>> {
    return runSerializable<TreeResult<{ milestoneId: string; treeId: string }>>(
      async (tx) => {
        const milestone = await tx.treeMilestone.findUnique({
          where: { id: input.milestoneId },
          select: {
            id: true,
            status: true,
            updatedAt: true,
            rejectedAt: true,
            windowClosesAt: true,
            tree: {
              select: { id: true, planterId: true, status: true, archivedAt: true },
            },
          },
        });
        if (!milestone || !milestone.tree) {
          return failure("not_found", 404, "Milestone not found");
        }
        if (milestone.tree.archivedAt !== null) {
          return failure("not_found", 404, "Milestone not found");
        }
        if (milestone.tree.status === "FLAGGED") {
          return failure(
            "tree_not_editable",
            409,
            "This tree is flagged under dispute review",
          );
        }
        if (milestone.tree.planterId !== input.callerId) {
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
        const rejectedAt = milestone.rejectedAt ?? milestone.updatedAt;
        if (
          (rejectedAt instanceof Date &&
            now.getTime() - rejectedAt.getTime() >
              verificationV2Config.aiRejectGraceHours * HOUR_MS) ||
          (milestone.windowClosesAt != null &&
            now.getTime() > milestone.windowClosesAt.getTime())
        ) {
          return failure(
            "milestone_not_editable",
            409,
            "Evidence re-upload window has expired",
          );
        }
        const photoCount = await tx.media.count({
          where: { milestoneId: milestone.id, type: "IMAGE" },
        });
        if (photoCount === 0) {
          return failure(
            "milestone_not_editable",
            409,
            "Photo evidence is required to contest an AI rejection",
          );
        }
        const user = await tx.user.findUnique({
          where: { id: input.callerId },
          select: { policingPoints: true },
        });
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
        const debited = await tx.user.updateMany({
          where: { id: input.callerId, policingPoints: { gte: 1 } },
          data: { policingPoints: { decrement: 1 } },
        });
        if (debited.count !== 1) {
          return failure(
            "insufficient_policing_points",
            400,
            "You don't have enough policing points (minimum 1 required)",
          );
        }
        const milestoneContestUpdate = await tx.treeMilestone.updateMany({
          where: { id: milestone.id, status: "AI_REJECTED" },
          data: {
            status: "OPEN_JURY",
            contestReason: input.reason.trim(),
            escalatedJuryAt: now,
            updatedAt: now,
          },
        });
        if (milestoneContestUpdate.count !== 1) {
          throw new Error("Milestone status changed during AI rejection contest");
        }
        if (milestone.tree.status === "PLANTED") {
          const treeContestUpdate = await tx.tree.updateMany({
            where: { id: milestone.tree.id },
            data: { status: "LISTED", updatedAt: now },
          });
          if (treeContestUpdate.count !== 1) {
            throw new Error("Tree changed during AI rejection contest");
          }
        }
        return {
          ok: true as const,
          milestoneId: milestone.id,
          treeId: milestone.tree.id,
        };
      },
    );
  }

  return { attachMilestoneEvidence, contestAiRejection };
}
