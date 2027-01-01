import type { PrismaClient } from "@/generated/prisma/client";
import { verificationV2Config } from "@/config/rules";

import { detectCollusionRings } from "../rules";
import type {
  DetectCollusionRingsResult,
  TreeWorkerStorePort,
} from "../types";
import type { SerializableRunner } from "./shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const COLLUSION_WINDOW_DAYS = 30;
const SYSTEM_CLEAR_ACTOR = "system:collusion-rings";

export function createCollusionStore(
  _prisma: PrismaClient,
  runSerializable: SerializableRunner,
): Pick<TreeWorkerStorePort, "detectCollusionRings"> {
  async function detectCollusionRingsForNightly(
    now: Date,
  ): Promise<DetectCollusionRingsResult> {
    return runSerializable<DetectCollusionRingsResult>(async (tx) => {
      const windowStart = new Date(
        now.getTime() - COLLUSION_WINDOW_DAYS * DAY_MS,
      );
      const rows = await tx.milestoneVerification.findMany({
        where: {
          createdAt: {
            gte: windowStart,
            lte: now,
          },
        },
        select: {
          verifierId: true,
          milestone: {
            select: {
              tree: {
                select: {
                  planterId: true,
                },
              },
            },
          },
        },
      });
      const edges = rows.map((row) => ({
        planterId: row.milestone.tree.planterId,
        verifierId: row.verifierId,
      }));
      const clusters = detectCollusionRings(edges);
      const flagExpiresAt = new Date(
        now.getTime() + verificationV2Config.collusionClusterFlagDays * DAY_MS,
      );

      let usersFlagged = 0;
      for (const cluster of clusters) {
        const userIds = [...cluster.userIds];
        const existing = await tx.collusionClusterFlag.findFirst({
          where: {
            clusterKey: cluster.clusterKey,
            clearedAt: null,
            expiresAt: { gt: now },
          },
          orderBy: { detectedAt: "desc" },
          select: { id: true },
        });
        const notes = `Detected collusion ring: ${cluster.internalEdges}/${cluster.totalIncidentEdges} internal edges (${(cluster.internalEdgeRatio * 100).toFixed(1)}%) over ${COLLUSION_WINDOW_DAYS}d`;
        if (existing) {
          await tx.collusionClusterFlag.update({
            where: { id: existing.id },
            data: {
              userIds,
              internalEdgeRatio: cluster.internalEdgeRatio,
              windowDays: COLLUSION_WINDOW_DAYS,
              detectedAt: now,
              expiresAt: flagExpiresAt,
              clearedAt: null,
              clearedBy: null,
              notes,
              updatedAt: now,
            },
          });
        } else {
          await tx.collusionClusterFlag.create({
            data: {
              clusterKey: cluster.clusterKey,
              userIds,
              internalEdgeRatio: cluster.internalEdgeRatio,
              windowDays: COLLUSION_WINDOW_DAYS,
              detectedAt: now,
              expiresAt: flagExpiresAt,
              clearedAt: null,
              clearedBy: null,
              notes,
              createdAt: now,
              updatedAt: now,
            },
          });
        }

        const updated = await tx.user.updateMany({
          where: { id: { in: userIds } },
          data: {
            collusionFlaggedUntil: flagExpiresAt,
            collusionClusterKey: cluster.clusterKey,
          },
        });
        usersFlagged += updated.count;
      }

      // Flags expire cleanly and remain reversible/auditable; never touch
      // trust tier, suspension, or any ban state.
      const clearedUsers = await tx.user.updateMany({
        where: {
          OR: [
            { collusionFlaggedUntil: { lte: now } },
            {
              collusionFlaggedUntil: null,
              collusionClusterKey: { not: null },
            },
          ],
        },
        data: {
          collusionFlaggedUntil: null,
          collusionClusterKey: null,
        },
      });
      const clearedFlags = await tx.collusionClusterFlag.updateMany({
        where: {
          expiresAt: { lte: now },
          clearedAt: null,
        },
        data: {
          clearedAt: now,
          clearedBy: SYSTEM_CLEAR_ACTOR,
          updatedAt: now,
        },
      });

      return {
        clustersDetected: clusters.length,
        usersFlagged,
        flagsCleared: clearedFlags.count,
        usersCleared: clearedUsers.count,
      };
    });
  }

  return { detectCollusionRings: detectCollusionRingsForNightly };
}
