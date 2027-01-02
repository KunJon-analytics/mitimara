import { trustTierConfig, verificationV2Config } from "@/config/rules";
import { indexTreeLocation } from "@/lib/geo/h3";
import {
  HIGH_RISK_JURY_WARNINGS,
  type CaptureWarningCode,
} from "@/lib/media/types";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import {
  checkMilestoneQuorum,
  computeEffectiveStake,
  evaluateCollusionGuards,
} from "../../rules";
import type {
  ExifStatus,
  LocalVerificationSubmissionResult,
  MediaType,
  TreeLifecycleStorePort,
  TreeResult,
} from "../../types";
import { failure, type SerializableRunner } from "../shared";
import { settleMilestone } from "./settlement";
import { DAY_MS, hasDuplicateMediaPhash } from "./shared";

export function createLocalVerificationStore(
  runSerializable: SerializableRunner,
): Pick<TreeLifecycleStorePort, "submitLocalVerification"> {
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
    try {
      return await runSerializable<
        TreeResult<LocalVerificationSubmissionResult>
      >(async (tx) => {
        const milestone = await tx.treeMilestone.findUnique({
          where: { id: input.milestoneId },
          select: {
            id: true,
            treeId: true,
            stage: true,
            status: true,
            stakeDebited: true,
            tree: {
              select: {
                id: true,
                planterId: true,
                status: true,
                isAuthentic: true,
                dateVerified: true,
                localBountyId: true,
                localBounty: { select: { mode: true, creatorId: true } },
                archivedAt: true,
                planter: {
                  select: {
                    username: true,
                    referrer: true,
                    points: true,
                    trustTier: true,
                    referralActivatedAt: true,
                    referralSurvivalBonusAt: true,
                  },
                },
              },
            },
          },
        });
        if (!milestone || !milestone.tree || milestone.tree.archivedAt !== null) {
          return failure("not_found", 404, "Milestone not found");
        }
        const tree = milestone.tree;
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
        if (tree.localBounty?.creatorId === input.callerId) {
          return failure(
            "forbidden",
            403,
            "Local bounty creators cannot verify trees in their own bounty",
          );
        }
        const existing = await tx.milestoneVerification.findMany({
          where: { milestoneId: milestone.id },
          orderBy: { id: "asc" },
          select: { treeIsAuthentic: true, verifierId: true },
        });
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
        const user = await tx.user.findUnique({
          where: { id: input.callerId },
          select: {
            points: true,
            trustTier: true,
            username: true,
            referrer: true,
          },
        });
        if (!user) {
          return failure("not_found", 404, "User not found");
        }
        if (user.trustTier === "RESTRICTED") {
          return failure(
            "forbidden",
            403,
            "Restricted accounts cannot verify trees",
          );
        }
        const windowStart = new Date(now.getTime() - 30 * DAY_MS);
        const pairwiseCount30d = await tx.milestoneVerification.count({
          where: {
            verifierId: input.callerId,
            createdAt: { gte: windowStart },
            milestone: { tree: { planterId: tree.planterId } },
          },
        });
        const collusion = evaluateCollusionGuards({
          planterId: tree.planterId,
          planterUsername: tree.planter.username,
          planterReferrer: tree.planter.referrer,
          verifierId: input.callerId,
          verifierUsername: user.username,
          verifierReferrer: user.referrer,
          pairwiseCount30d,
        });
        if (!collusion.ok) {
          return collusion;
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
        const stake = computeEffectiveStake(
          trustTierConfig.baseStakes.LOCAL_VERIFY,
          user.trustTier ?? "SEEDLING",
        );
        if (user.points < stake) {
          return failure("insufficient_points", 400, "Insufficient points");
        }
        const debit = await tx.user.updateMany({
          where: { id: input.callerId, points: { gte: stake } },
          data: { points: { decrement: stake } },
        });
        if (debit.count !== 1) {
          return failure("insufficient_points", 400, "Insufficient points");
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

        const mediaCreates: Array<{
          url: string;
          type: MediaType;
          handle?: string | null;
          phash?: string | null;
          exifStatus?: ExifStatus;
          exifTakenAt?: Date | null;
          exifLatitude?: number | null;
          exifLongitude?: number | null;
          capturedLatitude?: number | null;
          capturedLongitude?: number | null;
          capturedAt?: Date | null;
          captureWarnings?: string[];
          gpsAccuracyMeters?: number | null;
          gpsAltitudeMeters?: number | null;
          gpsSpeedMps?: number | null;
        }> = [
          {
            url: input.mediaUrl,
            type: "IMAGE",
            handle: input.mediaHandle,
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
          },
        ];
        if (input.videoUrl && input.videoUrl.length > 0) {
          mediaCreates.push({ url: input.videoUrl, type: "VIDEO" });
        }

        const verifierH3Res7 = indexTreeLocation(
          input.latitude,
          input.longitude,
        ).h3Res7;
        const verification = await tx.milestoneVerification.create({
          data: {
            milestoneId: milestone.id,
            verifierId: input.callerId,
            channel: "LOCAL_PHYSICAL",
            treeIsAuthentic: input.isAuthentic,
            verifierLatitude: input.latitude,
            verifierLongitude: input.longitude,
            verifierH3Res7,
            distanceMeters: input.distanceMeters,
            stakeDebited: stake,
            additionalInfo: input.additionalInfo ?? null,
            rewardSettled: false,
            captureWarnings,
            aiContinuityMatched,
            aiContinuityCheckedAt: input.aiContinuityCheckedAt ?? null,
            gpsAccuracyMeters: input.gpsAccuracyMeters ?? null,
            gpsAltitudeMeters: input.gpsAltitudeMeters ?? null,
            gpsSpeedMps: input.gpsSpeedMps ?? null,
            appliedMaxDistanceMeters: input.appliedMaxDistanceMeters ?? null,
            createdAt: now,
            updatedAt: now,
            media: { create: mediaCreates },
          },
          select: { id: true },
        });

        if (requiresJuryEscalation) {
          const escalated = await tx.treeMilestone.updateMany({
            where: { id: milestone.id, status: "OPEN_LOCAL" },
            data: {
              status: "OPEN_JURY",
              escalatedJuryAt: now,
              aiUnverifiedFlag: continuityUnverified,
              updatedAt: now,
            },
          });
          if (escalated.count !== 1) {
            throw new Error(
              "Milestone status changed during local verification escalation",
            );
          }
          if (milestone.stage === "PLANTING") {
            await tx.tree.updateMany({
              where: {
                id: tree.id,
                status: { in: ["PLANTED", "LISTED"] },
              },
              data: { status: "VERIFYING", updatedAt: now },
            });
          }
          return {
            ok: true as const,
            verificationId: verification.id,
            milestoneId: milestone.id,
            treeId: tree.id,
            planterId: tree.planterId,
            settled: false,
            milestoneStatus: "OPEN_JURY" as const,
          };
        }

        const quorum = checkMilestoneQuorum(
          existing.map((item) => item.treeIsAuthentic),
          input.isAuthentic,
          "OPEN_LOCAL",
        );
        if (quorum.status !== "complete") {
          if (milestone.stage === "PLANTING") {
            await tx.tree.updateMany({
              where: {
                id: tree.id,
                status: { in: ["PLANTED", "LISTED"] },
              },
              data: { status: "VERIFYING", updatedAt: now },
            });
          }
          return {
            ok: true as const,
            verificationId: verification.id,
            milestoneId: milestone.id,
            treeId: tree.id,
            planterId: tree.planterId,
            settled: false,
            milestoneStatus: "OPEN_LOCAL" as const,
          };
        }

        const outcome: "VERIFIED_AUTHENTIC" | "VERIFIED_FAKE" = quorum.result
          ? "VERIFIED_AUTHENTIC"
          : "VERIFIED_FAKE";
        const transitioned = await tx.treeMilestone.updateMany({
          where: { id: milestone.id, status: "OPEN_LOCAL" },
          data: { status: outcome, verifiedAt: now, updatedAt: now },
        });
        if (transitioned.count !== 1) {
          throw new Error("Milestone status changed during settlement");
        }

        const settlement = await settleMilestone(tx, {
          tree,
          milestone,
          outcome,
          now,
        });

        return {
          ok: true as const,
          verificationId: verification.id,
          milestoneId: milestone.id,
          treeId: tree.id,
          planterId: tree.planterId,
          settled: true,
          milestoneStatus: outcome,
          referralActivation: settlement.referralActivation,
          adoptionNotifications: settlement.adoptionNotifications,
        };
      });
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

  return { submitLocalVerification };
}
