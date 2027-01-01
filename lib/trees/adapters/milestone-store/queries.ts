import type { Prisma, PrismaClient } from "@/generated/prisma/client";

import type {
  LocalVerificationContext,
  MilestoneEvidenceContext,
  MilestoneScreeningContext,
  MilestoneStage,
  PriorSubmission,
  TreeLifecycleStorePort,
} from "../../types";
import { DAY_MS, priorStagesForStage } from "./shared";

async function loadLatestSubmission(
  prisma: PrismaClient,
  userId: string,
  now: Date,
): Promise<PriorSubmission | null> {
  const cutoff = new Date(now.getTime() - DAY_MS);
  const row = await prisma.media.findFirst({
    where: {
      capturedAt: { gte: cutoff, lte: now },
      capturedLatitude: { not: null },
      capturedLongitude: { not: null },
      OR: [
        { tree: { planterId: userId } },
        { milestoneVerification: { verifierId: userId } },
      ],
    },
    orderBy: { capturedAt: "desc" },
    select: {
      capturedLatitude: true,
      capturedLongitude: true,
      capturedAt: true,
    },
  });
  if (
    !row ||
    row.capturedLatitude === null ||
    row.capturedLongitude === null ||
    row.capturedAt === null
  ) {
    return null;
  }
  return {
    latitude: row.capturedLatitude,
    longitude: row.capturedLongitude,
    capturedAt: row.capturedAt,
  };
}

export function createMilestoneQueryStore(
  prisma: PrismaClient,
): Pick<
  TreeLifecycleStorePort,
  | "getVerificationUploadAuthSnapshot"
  | "getMilestoneEvidenceContext"
  | "getMilestoneScreeningContext"
  | "getLocalVerificationContext"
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
    now: Date = new Date(),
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
        requiresLandmarkPhoto: true,
        media: {
          where: { type: "IMAGE" },
          select: { id: true },
        },
        tree: {
          select: {
            id: true,
            planterId: true,
            latitude: true,
            longitude: true,
            archivedAt: true,
            status: true,
            countryCode: true,
          },
        },
      },
    });
    if (!milestone || !milestone.tree) {
      return null;
    }
    const previousSubmission = await loadLatestSubmission(
      prisma,
      milestone.tree.planterId,
      now,
    );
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
      treeCountryCode: milestone.tree.countryCode ?? null,
      previousSubmission,
      aiReuploadUsed: milestone.aiReuploadUsed,
      rejectedAt:
        milestone.status === "AI_REJECTED"
          ? (milestone.rejectedAt ?? milestone.updatedAt)
          : null,
      windowOpensAt: milestone.windowOpensAt ?? null,
      windowClosesAt: milestone.windowClosesAt ?? null,
      requiresLandmarkPhoto: milestone.requiresLandmarkPhoto === true,
      imageCount: (milestone.media ?? []).length,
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
          select: { url: true, exifStatus: true, phash: true, captureWarnings: true },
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
    const captureWarnings = new Set<string>();
    for (const item of milestone.media) {
      for (const warning of item.captureWarnings ?? []) {
        captureWarnings.add(warning);
      }
      if (item.phash == null) {
        captureWarnings.add("PHASH_MISSING");
      }
    }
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
      captureWarnings: [...captureWarnings] as MilestoneScreeningContext["captureWarnings"],
      aiSummary: milestone.aiSummary,
    };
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
            countryCode: true,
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
    const planterImages = await prisma.media.findMany({
      where: { treeId: tree.id, type: "IMAGE" },
      orderBy: { id: "asc" },
      select: { url: true },
    });
    const planterImageUrls: string[] = [];
    for (const item of planterImages) {
      if (typeof item.url === "string" && item.url.length > 0) {
        planterImageUrls.push(item.url);
      }
    }
    const previousSubmission = await loadLatestSubmission(
      prisma,
      callerId,
      now,
    );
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
      treeCountryCode: tree.countryCode ?? null,
      previousSubmission,
      planterUsername: tree.planter.username,
      planterReferrer: tree.planter.referrer,
      callerUsername: caller?.username ?? "",
      callerReferrer: caller?.referrer ?? null,
      callerTrustTier: caller?.trustTier ?? "RESTRICTED",
      alreadyVerified: existing !== null,
      pairwiseCount30d,
      planterPhashes,
      planterImageUrls,
      bountyCreatorId: tree.localBounty?.creatorId ?? null,
    };
  }

  return {
    getVerificationUploadAuthSnapshot,
    getMilestoneEvidenceContext,
    getMilestoneScreeningContext,
    getLocalVerificationContext,
  };
}
