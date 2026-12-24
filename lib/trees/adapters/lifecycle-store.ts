import { treeLogicConfig } from "@/config/rules";
import type { PrismaClient } from "@/generated/prisma/client";
import { isWithinEvent } from "@/lib/local-bounty/utils";

import { EDITABLE_TREE_STATUSES } from "../rules";
import type {
  EvidenceAuthSnapshot,
  TreeLifecycleStorePort,
  TreeResult,
} from "../types";
import { createLifecycleEvidenceStore } from "./lifecycle-evidence";
import { failure, type SerializableRunner } from "./shared";

export function createLifecycleStore(
  prisma: PrismaClient,
  runSerializable: SerializableRunner,
): TreeLifecycleStorePort {
  async function createTree(
    input: {
      callerId: string;
      latitude: number;
      longitude: number;
      localBountyId?: string;
    },
    now: Date,
  ): Promise<TreeResult<{ treeId: string }>> {
    return runSerializable<TreeResult<{ treeId: string }>>(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: input.callerId },
        select: { points: true },
      });
      if (!user) {
        return failure("not_found", 404, "User not found");
      }
      if (user.points < treeLogicConfig.minPlanterPoints) {
        return failure("insufficient_points", 400, "Insufficient points");
      }

      const bountyId =
        input.localBountyId && input.localBountyId.length > 0
          ? input.localBountyId
          : undefined;
      if (bountyId !== undefined) {
        const bounty = await tx.localBounty.findUnique({
          where: { id: bountyId },
          select: {
            paymentId: true,
            startDate: true,
            endDate: true,
            centerLatitude: true,
            centerLongitude: true,
            radius: true,
          },
        });
        if (!bounty || bounty.paymentId === null) {
          return failure(
            "bounty_not_eligible",
            400,
            "Local bounty is not eligible for this location",
          );
        }
        if (
          bounty.startDate.getTime() > now.getTime() ||
          bounty.endDate.getTime() < now.getTime()
               ) {
          return failure(
            "bounty_not_eligible",
            400,
            "Local bounty is not eligible for this location",
          );
        }
        const geometry = isWithinEvent({
          eventLat: bounty.centerLatitude,
          eventLng: bounty.centerLongitude,
          eventRadius: bounty.radius,
          userLat: input.latitude,
          userLng: input.longitude,
        });
        if (!geometry.withinEvent) {
          return failure(
            "bounty_not_eligible",
            400,
            "Local bounty is not eligible for this location",
          );
        }
      }

      const debit = await tx.user.updateMany({
        where: {
          id: input.callerId,
          points: { gte: treeLogicConfig.minPlanterPoints },
        },
        data: { points: { decrement: treeLogicConfig.minPlanterPoints } },
      });
      if (debit.count !== 1) {
        return failure("insufficient_points", 400, "Insufficient points");
      }

      const tree = await tx.tree.create({
        data: {
          planterId: input.callerId,
          latitude: input.latitude,
          longitude: input.longitude,
          status: "PLANTED",
          localBountyId: bountyId ?? null,
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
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
          const tree = await tx.tree.findUnique({
            where: { id: input.treeId },
            select: { planterId: true, status: true, archivedAt: true },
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
          return failure("tree_not_editable", 409, "Tree is not editable");
        }

        return { ok: true as const, treeId: input.treeId, updatedAt: now };
      },
    );
  }

  async function getEvidenceAuthSnapshot(
    treeId: string,
  ): Promise<EvidenceAuthSnapshot | null> {
    const tree = await prisma.tree.findUnique({
      where: { id: treeId },
      select: {
        id: true,
        planterId: true,
        status: true,
        archivedAt: true,
        _count: { select: { mediaEvidence: true } },
      },
    });
    if (!tree) {
      return null;
    }

    return {
      treeId: tree.id,
      planterId: tree.planterId,
      status: tree.status,
      archivedAt: tree.archivedAt,
      mediaCount: tree._count.mediaEvidence,
    };
  }

  return {
    createTree,
    editTreeInfo,
    getEvidenceAuthSnapshot,
    ...createLifecycleEvidenceStore(runSerializable),
  };
}
