import {
  operationalPointsConfig,
  treeLogicConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  DISCOVERY_RADIUS_2KM_RING_K,
  getDiscoveryCells,
  getDistanceMeters,
  indexTreeLocation,
} from "@/lib/geo/h3";
import { isPointWithinBountyBoundary } from "@/lib/geo/boundary";
import { calculateDistance } from "@/lib/utils";

import {
  EDITABLE_TREE_STATUSES,
  computeEffectiveStake,
  getDailyPlantCap,
} from "../rules";
import type {
  EvidenceAuthSnapshot,
  SkipNearbyTreeReason,
  TreeLifecycleStorePort,
  TreeResult,
  TrustTier,
} from "../types";
import { createLifecycleEvidenceStore } from "./lifecycle-evidence";
import { failure, isEditableStatus, type SerializableRunner } from "./shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const METERS_PER_DEGREE_LATITUDE = 111_320;
const SPARSE_AREA_VERIFIER_WINDOW_DAYS = 90;

function isActiveTreeForSpacing(candidate: {
  archivedAt?: Date | null;
  status: string;
  isAuthentic: boolean;
  milestones?: readonly Readonly<{ status: string }>[];
}): boolean {
  if (candidate.archivedAt !== null && candidate.archivedAt !== undefined) {
    return false;
  }
  if (
    candidate.milestones?.some(
      (milestone) => milestone.status === "VERIFIED_FAKE",
    )
  ) {
    return false;
  }
  return !(candidate.status === "MATURED" && !candidate.isAuthentic);
}

function boundingDeltaDegrees(
  latitude: number,
  radiusMeters: number,
): { latitudeDelta: number; longitudeDelta: number } {
  const latitudeDelta = radiusMeters / METERS_PER_DEGREE_LATITUDE;
  const cosine = Math.max(
    0.01,
    Math.cos((latitude * Math.PI) / 180),
  );
  return {
    latitudeDelta,
    longitudeDelta: radiusMeters / (METERS_PER_DEGREE_LATITUDE * cosine),
  };
}

export function createLifecycleStore(
  prisma: PrismaClient,
  runSerializable: SerializableRunner,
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
    return runSerializable<TreeResult<{ treeId: string }>>(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: input.callerId },
        select: { points: true, trustTier: true },
      });
      if (!user) {
        return failure("not_found", 404, "User not found");
      }
      const tier: TrustTier = user.trustTier ?? "SEEDLING";
      const dayStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
      );
      const plantedToday = await tx.tree.count({
        where: {
          planterId: input.callerId,
          createdAt: { gte: dayStart },
        },
      });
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
      let groveId: string | null = null;
      if (bountyId !== undefined) {
        const bounty = await tx.localBounty.findUnique({
          where: { id: bountyId },
          select: {
            paymentId: true,
            creatorId: true,
            startDate: true,
            endDate: true,
            centerLatitude: true,
            centerLongitude: true,
            radius: true,
            boundaryGeoJson: true,
            h3Coverage: true,
            h3Resolution: true,
            groveId: true,
          },
        });
        if (!bounty || bounty.paymentId === null) {
          return failure(
            "bounty_not_eligible",
            400,
            "Local bounty has not been funded yet",
          );
        }
        groveId = bounty.groveId ?? null;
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
      const spacingDelta = boundingDeltaDegrees(
        input.latitude,
        minSpacingMeters,
      );
      const nearbyTrees = await tx.tree.findMany({
        where: {
          archivedAt: null,
          latitude: {
            gte: input.latitude - spacingDelta.latitudeDelta,
            lte: input.latitude + spacingDelta.latitudeDelta,
          },
          longitude: {
            gte: input.longitude - spacingDelta.longitudeDelta,
            lte: input.longitude + spacingDelta.longitudeDelta,
          },
        },
        select: {
          id: true,
          latitude: true,
          longitude: true,
          archivedAt: true,
          status: true,
          isAuthentic: true,
          milestones: {
            where: { status: "VERIFIED_FAKE" },
            select: { status: true },
          },
        },
      });
      const tooClose = nearbyTrees.some((candidate) => {
        if (!isActiveTreeForSpacing(candidate)) {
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
      const sparseDelta = boundingDeltaDegrees(
        input.latitude,
        verificationV2Config.sparseAreaVerifierRadiusMeters,
      );
      const verifierWindowStart = new Date(
        now.getTime() - SPARSE_AREA_VERIFIER_WINDOW_DAYS * DAY_MS,
      );
      const nearbyVerifications = await tx.milestoneVerification.findMany({
        where: {
          createdAt: { gte: verifierWindowStart },
          verifierId: { not: input.callerId },
          OR: [
            { verifierH3Res7: { in: discoveryCells } },
            { verifierH3Res7: null },
          ],
          AND: [
            {
              verifierLatitude: {
                gte: input.latitude - sparseDelta.latitudeDelta,
                lte: input.latitude + sparseDelta.latitudeDelta,
              },
              verifierLongitude: {
                gte: input.longitude - sparseDelta.longitudeDelta,
                lte: input.longitude + sparseDelta.longitudeDelta,
              },
            },
          ],
        },
        select: { verifierLatitude: true, verifierLongitude: true },
      });
      const hasActiveVerifier = nearbyVerifications.some((row) => {
        if (
          row.verifierLatitude === null ||
          row.verifierLongitude === null
        ) {
          return false;
        }
        const distanceMeters = getDistanceMeters(
          { lat: input.latitude, lng: input.longitude },
          { lat: row.verifierLatitude, lng: row.verifierLongitude },
        );
        return (
          distanceMeters <=
          verificationV2Config.sparseAreaVerifierRadiusMeters
        );
      });
      const requiresLandmarkPhoto = !hasActiveVerifier;

      const debit = await tx.user.updateMany({
        where: {
          id: input.callerId,
          points: { gte: stake },
        },
        data: { points: { decrement: stake } },
      });
      if (debit.count !== 1) {
        return failure("insufficient_points", 400, "Insufficient points");
      }

      const h3 = indexTreeLocation(input.latitude, input.longitude);
      const tree = await tx.tree.create({
        data: {
          planterId: input.callerId,
          latitude: input.latitude,
          longitude: input.longitude,
          countryCode: input.countryCode ?? null,
          speciesName: input.speciesName ?? null,
          status: "PLANTED",
          localBountyId: bountyId ?? null,
          groveId,
          h3Res6: h3.h3Res6,
          h3Res7: h3.h3Res7,
          h3Res8: h3.h3Res8,
          h3Res9: h3.h3Res9,
          h3Res10: h3.h3Res10,
          isPublicExactPin: input.isPublicExactPin ?? false,
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });

      await tx.treeMilestone.create({
        data: {
          treeId: tree.id,
          stage: "PLANTING",
          status: "AWAITING_EVIDENCE",
          stakeDebited: stake,
          requiresLandmarkPhoto,
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });

      return { ok: true as const, treeId: tree.id };
    });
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
    return runSerializable<
      TreeResult<{ treeId: string; isPublicExactPin: boolean }>
    >(async (tx) => {
      const tree = await tx.tree.findUnique({
        where: { id: input.treeId },
        select: {
          id: true,
          planterId: true,
          archivedAt: true,
        },
      });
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
      const updated = await tx.tree.updateMany({
        where: { id: tree.id, archivedAt: null },
        data: { isPublicExactPin: input.isPublicExactPin, updatedAt: now },
      });
      if (updated.count !== 1) {
        return failure("not_found", 404, "Tree not found");
      }
      return {
        ok: true as const,
        treeId: tree.id,
        isPublicExactPin: input.isPublicExactPin,
      };
    });
  }

  async function skipNearbyTree(
    input: {
      callerId: string;
      treeId: string;
      reason?: SkipNearbyTreeReason;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string }>> {
    return runSerializable<TreeResult<{ treeId: string }>>(async (tx) => {
      const tree = await tx.tree.findUnique({
        where: { id: input.treeId },
        select: { id: true, archivedAt: true },
      });
      if (!tree || tree.archivedAt !== null) {
        return failure("not_found", 404, "Tree not found");
      }
      await tx.verifierTreeSkip.upsert({
        where: {
          treeId_verifierId: {
            treeId: tree.id,
            verifierId: input.callerId,
          },
        },
        create: {
          treeId: tree.id,
          verifierId: input.callerId,
          reason: input.reason ?? null,
          createdAt: now,
        },
        update: {
          ...(input.reason === undefined ? {} : { reason: input.reason }),
        },
      });
      return { ok: true as const, treeId: tree.id };
    });
  }

  async function editTreeInfo(
    input: {
      callerId: string;
      treeId: string;
      additionalInfo?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string; updatedAt: Date }>> {
    return runSerializable<TreeResult<{ treeId: string; updatedAt: Date }>>(
      async (tx) => {
        const tree = await tx.tree.findUnique({
          where: { id: input.treeId },
          select: {
            planterId: true,
            status: true,
            archivedAt: true,
            milestones: {
              select: { id: true, stage: true, status: true },
            },
          },
        });
        if (!tree) {
          return failure("not_found", 404, "Tree not found");
        }
        if (tree.planterId !== input.callerId) {
          return failure(
            "forbidden",
            403,
            "You can only edit trees you planted",
          );
        }
        if (tree.archivedAt !== null || !isEditableStatus(tree.status)) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }
        const milestones = tree.milestones ?? [];
        if (
          milestones.some((milestone) => milestone.status === "OPEN_JURY")
        ) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }
        const planting = milestones.find(
          (milestone) => milestone.stage === "PLANTING",
        );
        if (
          planting &&
          (await tx.milestoneVerification.count({
            where: { milestoneId: planting.id },
          })) > 0
        ) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }

        const updated = await tx.tree.updateMany({
          where: {
            id: input.treeId,
            planterId: input.callerId,
            archivedAt: null,
            status: { in: [...EDITABLE_TREE_STATUSES] },
          },
          data: {
            ...(input.additionalInfo === undefined
              ? {}
              : { additionalInfo: input.additionalInfo }),
            updatedAt: now,
          },
        });
        if (updated.count !== 1) {
          return failure("tree_not_editable", 409, "Tree is not editable");
        }

        return { ok: true as const, treeId: input.treeId, updatedAt: now };
      },
    );
  }

  async function getEvidenceAuthSnapshot(
    treeId: string,
    now: Date = new Date(),
  ): Promise<EvidenceAuthSnapshot | null> {
    const tree = await prisma.tree.findUnique({
      where: { id: treeId },
      select: {
        id: true,
        planterId: true,
        status: true,
        archivedAt: true,
        _count: { select: { mediaEvidence: true } },
        milestones: {
          where: { status: { in: ["AWAITING_EVIDENCE", "AI_REJECTED"] } },
          select: {
            status: true,
            windowOpensAt: true,
            windowClosesAt: true,
            aiReuploadUsed: true,
            rejectedAt: true,
            updatedAt: true,
            media: {
              where: { type: "IMAGE" },
              select: { id: true },
            },
          },
        },
      },
    });
    if (!tree) {
      return null;
    }

    const hasUploadableMilestone =
      tree.status !== "FLAGGED" &&
      tree.milestones.some((milestone) => {
        if (milestone.status === "AI_REJECTED") {
          if (milestone.aiReuploadUsed) {
            return false;
          }
          const graceAnchor = milestone.rejectedAt ?? milestone.updatedAt;
          if (
            graceAnchor instanceof Date &&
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
        return (
          opensOk &&
          closesOk &&
          milestone.media.length < treeLogicConfig.maxNoOfTreeEvidences
        );
      });

    return {
      treeId: tree.id,
      planterId: tree.planterId,
      status: tree.status,
      archivedAt: tree.archivedAt,
      mediaCount: tree._count.mediaEvidence,
      hasUploadableMilestone,
    };
  }

  async function claimOperationalRefill(
    input: { callerId: string },
    now: Date,
  ): Promise<TreeResult<{ points: number }>> {
    return runSerializable<TreeResult<{ points: number }>>(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: input.callerId },
        select: {
          id: true,
          points: true,
          trustTier: true,
          lastOperationalRefillAt: true,
        },
      });
      if (!user) {
        return failure("not_found", 404, "User not found");
      }
      if (user.trustTier === "RESTRICTED") {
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
      const pendingTrees = await tx.tree.count({
        where: {
          planterId: user.id,
          archivedAt: null,
          status: { in: ["PLANTED", "LISTED", "VERIFYING"] },
        },
      });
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
        now.getTime() - user.lastOperationalRefillAt.getTime() < cooldownMs
      ) {
        return failure(
          "refill_not_eligible",
          409,
          "Operational refill cooldown is still active",
        );
      }
      const cutoff = new Date(now.getTime() - cooldownMs);
      const updated = await tx.user.updateMany({
        where: {
          id: user.id,
          points: { lt: amount },
          trustTier: { not: "RESTRICTED" },
          OR: [
            { lastOperationalRefillAt: null },
            { lastOperationalRefillAt: { lte: cutoff } },
          ],
        },
        data: {
          points: { increment: amount },
          lastOperationalRefillAt: now,
        },
      });
      if (updated.count !== 1) {
        return failure(
          "refill_not_eligible",
          409,
          "Operational refill is not available",
        );
      }
      const refreshed = await tx.user.findUnique({
        where: { id: user.id },
        select: { points: true },
      });
      return {
        ok: true as const,
        points: refreshed?.points ?? user.points + amount,
      };
    });
  }

  return {
    createTree,
    updateLocationPrivacy,
    editTreeInfo,
    skipNearbyTree,
    getEvidenceAuthSnapshot,
    claimOperationalRefill,
    ...createLifecycleEvidenceStore(runSerializable),
  };
}
