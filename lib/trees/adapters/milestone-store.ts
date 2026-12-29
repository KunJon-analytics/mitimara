import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { trustTierConfig, verificationV2Config } from "@/config/rules";
import { isP2002Error } from "@/lib/shared/prisma-errors";

import {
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
  MilestoneSettlementSnapshot,
  MilestoneStage,
  TreeLifecycleStorePort,
  TreeResult,
} from "../types";
import { applyMilestoneSettlementPlan } from "./milestone-settlement";
import {
  failure,
  getOpenEpochId,
  loadBountyRewards,
  loadBountyTrancheRewards,
  type SerializableRunner,
} from "./shared";

const PHASH_HEX_PATTERN = /^[0-9a-fA-F]{16}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

type AttachMilestoneEvidenceResult = MilestoneEvidenceSubmissionResult & {
  replacedMedia?: readonly Readonly<{
    id: string;
    url: string;
    type: MediaType;
    handle: string | null;
  }>[];
};

function priorStagesForStage(stage: MilestoneStage): MilestoneStage[] {
  if (stage === "SURVIVAL_90D") {
    return ["PLANTING"];
  }
  if (stage === "SURVIVAL_365D") {
    return ["PLANTING", "SURVIVAL_90D"];
  }
  return [];
}

async function hasDuplicateMediaPhash(
  tx: Prisma.TransactionClient,
  phash: string | null,
  maxDistance: number = verificationV2Config.phashDuplicateMaxDistance,
): Promise<boolean> {
  if (typeof phash !== "string" || !PHASH_HEX_PATTERN.test(phash)) {
    return false;
  }
  const rows = await tx.$queryRaw<Array<{ duplicate: boolean }>>`
    SELECT EXISTS (
      SELECT 1
      FROM "Media"
      WHERE "phash" IS NOT NULL
        AND "phash" ~ '^[0-9a-fA-F]{16}$'
        AND length(replace((('x' || "phash")::bit(64) # ('x' || ${phash})::bit(64))::text, '0', '')) <= ${maxDistance}
    ) AS "duplicate"
  `;
  return rows[0]?.duplicate === true;
}

export function createMilestoneStore(
  prisma: PrismaClient,
  runSerializable: SerializableRunner,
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
    const tree = await prisma.tree.findUnique({
      where: { id: treeId },
      select: {
        id: true,
        planterId: true,
        archivedAt: true,
        status: true,
        localBounty: { select: { creatorId: true } },
        milestones: {
          where: { status: "OPEN_LOCAL" },
          select: { id: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!tree) {
      return null;
    }
    const caller = await prisma.user.findUnique({
      where: { id: callerId },
      select: { trustTier: true },
    });
    const openIds = tree.milestones.map((milestone) => milestone.id);
    const alreadyVerified =
      openIds.length > 0
        ? (await prisma.milestoneVerification.findFirst({
            where: {
              verifierId: callerId,
              milestoneId: { in: openIds },
            },
            select: { id: true },
          })) !== null
        : false;
    return {
      treeId: tree.id,
      planterId: tree.planterId,
      archivedAt: tree.archivedAt,
      callerId,
      callerTrustTier: caller?.trustTier ?? "RESTRICTED",
      hasOpenLocalMilestone: openIds.length > 0,
      alreadyVerifiedByCaller: alreadyVerified,
      bountyCreatorId: tree.localBounty?.creatorId ?? null,
      treeStatus: tree.status,
    };
  }

  async function getMilestoneEvidenceContext(
    milestoneId: string,
  ): Promise<MilestoneEvidenceContext | null> {
    const milestone = await prisma.treeMilestone.findUnique({
      where: { id: milestoneId },
      select: {
        id: true,
        treeId: true,
        stage: true,
        status: true,
        aiReuploadUsed: true,
        updatedAt: true,
        rejectedAt: true,
        windowOpensAt: true,
        windowClosesAt: true,
        tree: {
          select: {
            id: true,
            planterId: true,
            latitude: true,
            longitude: true,
            archivedAt: true,
            status: true,
          },
        },
      },
    });
    if (!milestone || !milestone.tree) {
      return null;
    }
    return {
      milestoneId: milestone.id,
      treeId: milestone.tree.id,
      planterId: milestone.tree.planterId,
      stage: milestone.stage,
      status: milestone.status,
      treeLatitude: milestone.tree.latitude,
      treeLongitude: milestone.tree.longitude,
      treeArchivedAt: milestone.tree.archivedAt,
      treeStatus: milestone.tree.status,
      aiReuploadUsed: milestone.aiReuploadUsed,
      rejectedAt:
        milestone.status === "AI_REJECTED"
          ? (milestone.rejectedAt ?? milestone.updatedAt)
          : null,
      windowOpensAt: milestone.windowOpensAt ?? null,
      windowClosesAt: milestone.windowClosesAt ?? null,
    };
  }

  async function loadPriorImages(
    tx: Prisma.TransactionClient | PrismaClient,
    treeId: string,
    stage: MilestoneStage,
  ): Promise<string[]> {
    const stages = priorStagesForStage(stage);
    if (stages.length === 0) {
      return [];
    }
    const priorMilestones = await tx.treeMilestone.findMany({
      where: {
        treeId,
        status: "VERIFIED_AUTHENTIC",
        stage: { in: stages },
      },
      orderBy: { createdAt: "asc" },
      select: {
        media: {
          where: { type: "IMAGE" },
          orderBy: { id: "asc" },
          select: { url: true },
        },
      },
    });
    const urls: string[] = [];
    for (const milestone of priorMilestones) {
      for (const item of milestone.media) {
        urls.push(item.url);
      }
    }
    return urls;
  }

  async function getMilestoneScreeningContext(
    milestoneId: string,
    mediaId?: string,
  ): Promise<MilestoneScreeningContext | null> {
    const milestone = await prisma.treeMilestone.findUnique({
      where: { id: milestoneId },
      select: {
        id: true,
        treeId: true,
        stage: true,
        status: true,
        aiSummary: true,
        tree: {
          select: {
            id: true,
            code: true,
            latitude: true,
            longitude: true,
          },
        },
        media: {
          where: {
            type: "IMAGE",
            ...(mediaId !== undefined ? { id: mediaId } : {}),
          },
          orderBy: { id: "asc" },
          select: { url: true, exifStatus: true },
        },
      },
    });
    if (!milestone || !milestone.tree) {
      return null;
    }
    const priorImageUrls = await loadPriorImages(
      prisma,
      milestone.tree.id,
      milestone.stage,
    );
    return {
      milestoneId: milestone.id,
      treeId: milestone.tree.id,
      stage: milestone.stage,
      status: milestone.status,
      code: milestone.tree.code,
      latitude: milestone.tree.latitude,
      longitude: milestone.tree.longitude,
      exifStatus: milestone.media[0]?.exifStatus ?? "UNKNOWN",
      imageUrls: milestone.media.map((item) => item.url),
      priorImageUrls,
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
            },
            select: { id: true },
          });

          const milestoneUpdate = await tx.treeMilestone.updateMany({
            where: {
              id: milestone.id,
              status: { in: ["AWAITING_EVIDENCE", "AI_REJECTED"] },
            },
            data: {
              status: "AI_SCREENING",
              aiVerdict: null,
              aiConfidence: null,
              aiSummary: null,
              contestReason: null,
              rejectedAt: null,
              aiRawSignals: Prisma.JsonNull,
              aiReuploadUsed,
              updatedAt: now,
            },
          });
          if (milestoneUpdate.count !== 1) {
            throw new Error("Milestone status changed during evidence upload");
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
  ): Promise<TreeResult<{ milestoneId: string }>> {
    return runSerializable<TreeResult<{ milestoneId: string }>>(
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
        return { ok: true as const, milestoneId: milestone.id };
      },
    );
  }

  async function getLocalVerificationContext(
    milestoneId: string,
    callerId: string,
    now: Date,
  ): Promise<LocalVerificationContext | null> {
    const milestone = await prisma.treeMilestone.findUnique({
      where: { id: milestoneId },
      select: {
        id: true,
        treeId: true,
        stage: true,
        status: true,
        tree: {
          select: {
            id: true,
            planterId: true,
            latitude: true,
            longitude: true,
            status: true,
            archivedAt: true,
            localBounty: { select: { creatorId: true } },
            planter: { select: { username: true, referrer: true } },
          },
        },
      },
    });
    if (!milestone || !milestone.tree) {
      return null;
    }
    const tree = milestone.tree;
    const caller = await prisma.user.findUnique({
      where: { id: callerId },
      select: { username: true, referrer: true, trustTier: true },
    });
    const existing = await prisma.milestoneVerification.findUnique({
      where: {
        milestoneId_verifierId: { milestoneId: milestone.id, verifierId: callerId },
      },
      select: { id: true },
    });
    const windowStart = new Date(now.getTime() - 30 * DAY_MS);
    const pairwiseCount30d = await prisma.milestoneVerification.count({
      where: {
        verifierId: callerId,
        createdAt: { gte: windowStart },
        milestone: { tree: { planterId: tree.planterId } },
      },
    });
    const planterMedia = await prisma.media.findMany({
      where: { treeId: tree.id, phash: { not: null } },
      select: { phash: true },
    });
    const planterPhashes: string[] = [];
    for (const item of planterMedia) {
      if (typeof item.phash === "string" && item.phash.length > 0) {
        planterPhashes.push(item.phash);
      }
    }
    return {
      milestoneId: milestone.id,
      treeId: tree.id,
      planterId: tree.planterId,
      stage: milestone.stage,
      status: milestone.status,
      treeLatitude: tree.latitude,
      treeLongitude: tree.longitude,
      treeStatus: tree.status,
      treeArchivedAt: tree.archivedAt,
      planterUsername: tree.planter.username,
      planterReferrer: tree.planter.referrer,
      callerUsername: caller?.username ?? "",
      callerReferrer: caller?.referrer ?? null,
      callerTrustTier: caller?.trustTier ?? "RESTRICTED",
      alreadyVerified: existing !== null,
      pairwiseCount30d,
      planterPhashes,
      bountyCreatorId: tree.localBounty?.creatorId ?? null,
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
          },
        ];
        if (input.videoUrl && input.videoUrl.length > 0) {
          mediaCreates.push({ url: input.videoUrl, type: "VIDEO" });
        }

        const verification = await tx.milestoneVerification.create({
          data: {
            milestoneId: milestone.id,
            verifierId: input.callerId,
            channel: "LOCAL_PHYSICAL",
            treeIsAuthentic: input.isAuthentic,
            verifierLatitude: input.latitude,
            verifierLongitude: input.longitude,
            distanceMeters: input.distanceMeters,
            stakeDebited: stake,
            additionalInfo: input.additionalInfo ?? null,
            rewardSettled: false,
            createdAt: now,
            updatedAt: now,
            media: { create: mediaCreates },
          },
          select: { id: true },
        });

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
        const allVerifications = await tx.milestoneVerification.findMany({
          where: { milestoneId: milestone.id },
          orderBy: { id: "asc" },
          select: {
            id: true,
            verifierId: true,
            treeIsAuthentic: true,
            channel: true,
            rewardSettled: true,
            stakeDebited: true,
            verifier: { select: { points: true } },
          },
        });
        const rewards = await loadBountyRewards(tx, tree.localBountyId);
        const trancheRewards = await loadBountyTrancheRewards(
          tx,
          tree.localBountyId,
          milestone.stage,
        );
        const openEpochId = await getOpenEpochId(tx);
        const planterReward =
          tree.localBountyId !== null
            ? rewards.get(tree.planterId)
            : undefined;
        const planterTranche =
          tree.localBountyId !== null
            ? trancheRewards.get(tree.planterId)
            : undefined;
        const snapshot: MilestoneSettlementSnapshot = {
          openEpochId,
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
            dateVerified: tree.dateVerified,
            localBountyId: tree.localBountyId,
            bountyMode: tree.localBounty?.mode ?? null,
            planterPoints: tree.planter.points,
            planterTrustTier: tree.planter.trustTier,
            planterReferrer: tree.planter.referrer,
            planterReferralActivatedAt:
              tree.planter.referralActivatedAt ?? null,
            planterReferralSurvivalBonusAt:
              tree.planter.referralSurvivalBonusAt ?? null,
            planterBountyReward: planterReward
              ? { isClaimed: planterReward.isClaimed }
              : null,
            planterTrancheReward: planterTranche
              ? { isClaimed: planterTranche.isClaimed }
              : null,
          },
          verifications: allVerifications.map((item) => {
            const reward =
              tree.localBountyId !== null
                ? rewards.get(item.verifierId)
                : undefined;
            const tranche =
              tree.localBountyId !== null
                ? trancheRewards.get(item.verifierId)
                : undefined;
            return {
              id: item.id,
              verifierId: item.verifierId,
              treeIsAuthentic: item.treeIsAuthentic,
              channel: item.channel,
              rewardSettled: item.rewardSettled,
              stakeDebited: item.stakeDebited,
              verifierPoints: item.verifier.points,
              bountyReward: reward
                ? { isClaimed: reward.isClaimed }
                : null,
              trancheReward: tranche
                ? { isClaimed: tranche.isClaimed }
                : null,
            };
          }),
        };
        const plan = planMilestoneSettlement(snapshot, now);
        await applyMilestoneSettlementPlan(tx, plan, snapshot, now);

        return {
          ok: true as const,
          verificationId: verification.id,
          milestoneId: milestone.id,
          treeId: tree.id,
          settled: true,
          milestoneStatus: outcome,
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
