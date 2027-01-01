import { verificationV2Config } from "@/config/rules";

import { detectCollusionRings } from "../rules";
import type {
  DetectCollusionRingsResult,
  TreeWorkerStorePort,
} from "../types";
import {
  cloneDate,
  type InMemoryCollusionClusterFlag,
  type InMemoryTreeState,
} from "./state";

const DAY_MS = 24 * 60 * 60 * 1000;
const COLLUSION_WINDOW_DAYS = 30;
const SYSTEM_CLEAR_ACTOR = "system:collusion-rings";

export function createInMemoryCollusionStore(
  state: InMemoryTreeState,
): Pick<TreeWorkerStorePort, "detectCollusionRings"> {
  async function detectCollusionRingsForNightly(
    now: Date,
  ): Promise<DetectCollusionRingsResult> {
    return state.runSerializable<DetectCollusionRingsResult>(() => {
      const windowStart = now.getTime() - COLLUSION_WINDOW_DAYS * DAY_MS;
      const edges: Array<{ planterId: string; verifierId: string }> = [];
      for (const verification of state.milestoneVerifications.values()) {
        const createdAt = verification.createdAt;
        if (
          !createdAt ||
          createdAt.getTime() < windowStart ||
          createdAt.getTime() > now.getTime()
        ) {
          continue;
        }
        const milestone = state.milestones.get(verification.milestoneId);
        if (!milestone) {
          continue;
        }
        const tree = state.trees.get(milestone.treeId);
        if (!tree) {
          continue;
        }
        edges.push({
          planterId: tree.planterId,
          verifierId: verification.verifierId,
        });
      }

      const clusters = detectCollusionRings(edges);
      const flagExpiresAt = new Date(
        now.getTime() +
          verificationV2Config.collusionClusterFlagDays * DAY_MS,
      );
      const flaggedUserIds = new Set<string>();

      for (const cluster of clusters) {
        let existing: InMemoryCollusionClusterFlag | undefined;
        for (const flag of state.collusionClusterFlags.values()) {
          if (
            flag.clusterKey === cluster.clusterKey &&
            flag.clearedAt === null &&
            flag.expiresAt.getTime() > now.getTime()
          ) {
            existing = flag;
            break;
          }
        }
        const notes = `Detected collusion ring: ${cluster.internalEdges}/${cluster.totalIncidentEdges} internal edges (${(cluster.internalEdgeRatio * 100).toFixed(1)}%) over ${COLLUSION_WINDOW_DAYS}d`;
        if (existing) {
          state.collusionClusterFlags.set(existing.id, {
            ...existing,
            userIds: [...cluster.userIds],
            internalEdgeRatio: cluster.internalEdgeRatio,
            windowDays: COLLUSION_WINDOW_DAYS,
            detectedAt: cloneDate(now),
            expiresAt: cloneDate(flagExpiresAt),
            clearedAt: null,
            clearedBy: null,
            notes,
            updatedAt: cloneDate(now),
          });
        } else {
          const id = state.nextId("collusion", (candidate) =>
            state.collusionClusterFlags.has(candidate),
          );
          state.collusionClusterFlags.set(id, {
            id,
            clusterKey: cluster.clusterKey,
            userIds: [...cluster.userIds],
            internalEdgeRatio: cluster.internalEdgeRatio,
            windowDays: COLLUSION_WINDOW_DAYS,
            detectedAt: cloneDate(now),
            expiresAt: cloneDate(flagExpiresAt),
            clearedAt: null,
            clearedBy: null,
            notes,
            createdAt: cloneDate(now),
            updatedAt: cloneDate(now),
          });
        }

        for (const userId of cluster.userIds) {
          const user = state.users.get(userId);
          if (!user) {
            continue;
          }
          state.users.set(userId, {
            ...user,
            collusionFlaggedUntil: cloneDate(flagExpiresAt),
            collusionClusterKey: cluster.clusterKey,
          });
          flaggedUserIds.add(userId);
        }
      }

      let usersCleared = 0;
      for (const user of [...state.users.values()]) {
        const flaggedUntil = user.collusionFlaggedUntil ?? null;
        const clusterKey = user.collusionClusterKey ?? null;
        const expired =
          flaggedUntil !== null && flaggedUntil.getTime() <= now.getTime();
        const stale = flaggedUntil === null && clusterKey !== null;
        if (expired || stale) {
          state.users.set(user.id, {
            ...user,
            collusionFlaggedUntil: null,
            collusionClusterKey: null,
          });
          usersCleared += 1;
        }
      }

      let flagsCleared = 0;
      for (const flag of [...state.collusionClusterFlags.values()]) {
        if (
          flag.expiresAt.getTime() <= now.getTime() &&
          flag.clearedAt === null
        ) {
          state.collusionClusterFlags.set(flag.id, {
            ...flag,
            clearedAt: cloneDate(now),
            clearedBy: SYSTEM_CLEAR_ACTOR,
            updatedAt: cloneDate(now),
          });
          flagsCleared += 1;
        }
      }

      return {
        clustersDetected: clusters.length,
        usersFlagged: flaggedUserIds.size,
        flagsCleared,
        usersCleared,
      };
    });
  }

  return { detectCollusionRings: detectCollusionRingsForNightly };
}
