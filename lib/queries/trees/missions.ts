import { treeLogicConfig } from "@/config/rules";
import {
  DISCOVERY_RADIUS_2KM_RING_K,
  formatH3ZoneCode,
  getDiscoveryCells,
  getDistanceMeters,
  indexTreeLocation,
  tryGetPublicLocation,
} from "@/lib/geo/h3";
import { evaluateCollusionGuards } from "@/lib/trees/rules/milestones";

import {
  buildGeoWhereFilter,
  computeGeoBoundingBox,
  isValidCoordinate,
} from "../rules";
import type {
  VerificationMission,
  VerificationMissionsResult,
  VerificationMissionStageLabel,
} from "../types";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_MISSION_CELLS = 5;
const MAX_MISSION_TREES = 250;
const PUBLIC_LOCATION_BOX_PAD_KM = 0.5;
const LEGACY_VERIFIABLE_STATUSES = ["LISTED", "VERIFYING"] as const;

type MissionUserRow = {
  trustTier?: string | null;
  username?: string | null;
  referrer?: string | null;
};

type MissionMilestoneRow = {
  id: string;
  stage: string;
  status?: string | null;
  verifications?: { id: string }[] | null;
};

type MissionTreeRow = {
  id: string;
  planterId: string;
  latitude: number;
  longitude: number;
  h3Res7?: string | null;
  h3Res9?: string | null;
  isPublicExactPin?: boolean | null;
  status: string;
  archivedAt?: Date | null;
  planter?: { username?: string | null; referrer?: string | null } | null;
  localBounty?: { creatorId?: string | null } | null;
  verifications?: { id: string }[] | null;
  verifierSkips?: { id: string }[] | null;
  milestones?: MissionMilestoneRow[] | null;
};

type PairwiseMilestoneRow = {
  milestone?: { tree?: { planterId?: string | null } | null } | null;
};

type PairwiseLegacyRow = {
  tree?: { planterId?: string | null } | null;
};

type MutableMissionCell = {
  h3Res7: string;
  pendingPlantingCount: number;
  pendingSurvivalCount: number;
  survival90Count: number;
  survival365Count: number;
  nearestDistanceMeters: number;
};

export type VerificationMissionsDb = {
  user: {
    findUnique(args: unknown): Promise<unknown>;
  };
  tree: {
    findMany(args: unknown): Promise<unknown>;
  };
  milestoneVerification: {
    findMany(args: unknown): Promise<unknown>;
  };
  treeVerification: {
    findMany(args: unknown): Promise<unknown>;
  };
};

function incrementCount(map: Map<string, number>, key: string | null | undefined) {
  if (typeof key !== "string" || key.length === 0) {
    return;
  }
  map.set(key, (map.get(key) ?? 0) + 1);
}

function resolveNextStageLabel(cell: {
  survival365Count: number;
  survival90Count: number;
}): VerificationMissionStageLabel {
  if (cell.survival365Count > 0) {
    return "1-Year Survival";
  }
  if (cell.survival90Count > 0) {
    return "90-Day Survival";
  }
  return "Day-0 Planting";
}

function emptyEligibleResult(): VerificationMissionsResult {
  return { eligible: true, missions: [], totalPendingTrees: 0 };
}

export async function queryNearbyVerificationMissions(
  db: VerificationMissionsDb,
  userId: string,
  latitude: number,
  longitude: number,
  now: Date = new Date(),
): Promise<VerificationMissionsResult> {
  if (
    typeof userId !== "string" ||
    userId.length === 0 ||
    !isValidCoordinate(latitude, longitude)
  ) {
    return emptyEligibleResult();
  }

  try {
    const user = (await db.user.findUnique({
      where: { id: userId },
      select: { trustTier: true, username: true, referrer: true },
    })) as MissionUserRow | null;

    if (!user) {
      return emptyEligibleResult();
    }

    if (user.trustTier === "RESTRICTED") {
      return {
        eligible: false,
        restrictionReason: "restricted_tier",
        missions: [],
        totalPendingTrees: 0,
      };
    }

    const maxDistanceKm = treeLogicConfig.maxVerifierDistance;
    const maxDistanceMeters = maxDistanceKm * 1000;
    const discoveryCells = getDiscoveryCells(
      latitude,
      longitude,
      DISCOVERY_RADIUS_2KM_RING_K,
    );
    const box = computeGeoBoundingBox(
      latitude,
      longitude,
      maxDistanceKm + PUBLIC_LOCATION_BOX_PAD_KM,
    );
    const cutoff = new Date(now.getTime() - 30 * DAY_MS);

    const [trees, milestoneVerifications, legacyVerifications] =
      await Promise.all([
        db.tree.findMany({
          where: {
            archivedAt: null,
            status: { not: "FLAGGED" },
            planterId: { not: userId },
            OR: [
              { localBountyId: null },
              { localBounty: { is: { creatorId: { not: userId } } } },
            ],
            verifications: { none: { verifierId: userId } },
            AND: [
              ...(box ? [buildGeoWhereFilter(box)] : []),
              {
                OR: [
                  { h3Res7: { in: discoveryCells } },
                  { h3Res7: null },
                ],
              },
              { verifierSkips: { none: { verifierId: userId } } },
              {
                OR: [
                  {
                    milestones: {
                      some: {
                        status: "OPEN_LOCAL",
                        verifications: {
                          none: { verifierId: userId },
                        },
                      },
                    },
                  },
                  { status: { in: [...LEGACY_VERIFIABLE_STATUSES] } },
                ],
              },
            ],
          },
          select: {
            id: true,
            planterId: true,
            latitude: true,
            longitude: true,
            h3Res7: true,
            h3Res9: true,
            isPublicExactPin: true,
            status: true,
            archivedAt: true,
            planter: {
              select: { username: true, referrer: true },
            },
            localBounty: {
              select: { creatorId: true },
            },
            verifications: {
              where: { verifierId: userId },
              select: { id: true },
              take: 1,
            },
            verifierSkips: {
              where: { verifierId: userId },
              select: { id: true },
              take: 1,
            },
            milestones: {
              where: { status: "OPEN_LOCAL" },
              select: {
                id: true,
                stage: true,
                status: true,
                verifications: {
                  where: { verifierId: userId },
                  select: { id: true },
                  take: 1,
                },
              },
              orderBy: { createdAt: "asc" },
            },
          },
          orderBy: { createdAt: "asc" },
          take: MAX_MISSION_TREES,
        }) as Promise<MissionTreeRow[]>,
        db.milestoneVerification.findMany({
          where: {
            verifierId: userId,
            createdAt: { gte: cutoff },
          },
          select: {
            milestone: {
              select: {
                tree: { select: { planterId: true } },
              },
            },
          },
        }) as Promise<PairwiseMilestoneRow[]>,
        db.treeVerification.findMany({
          where: {
            verifierId: userId,
            createdAt: { gte: cutoff },
          },
          select: {
            tree: { select: { planterId: true } },
          },
        }) as Promise<PairwiseLegacyRow[]>,
      ]);

    const pairwiseCounts = new Map<string, number>();
    for (const row of milestoneVerifications ?? []) {
      incrementCount(pairwiseCounts, row?.milestone?.tree?.planterId);
    }
    for (const row of legacyVerifications ?? []) {
      incrementCount(pairwiseCounts, row?.tree?.planterId);
    }

    const cells = new Map<string, MutableMissionCell>();

    for (const tree of trees ?? []) {
      if (!tree || tree.planterId === userId) continue;
      if (tree.archivedAt !== null && tree.archivedAt !== undefined) continue;
      if (tree.status === "FLAGGED") continue;
      if (tree.localBounty?.creatorId === userId) continue;
      if ((tree.verifications?.length ?? 0) > 0) continue;
      if ((tree.verifierSkips?.length ?? 0) > 0) continue;

      const publicLocation = tryGetPublicLocation({
        latitude: tree.latitude,
        longitude: tree.longitude,
        h3Res9: tree.h3Res9 ?? null,
        isPublicExactPin: tree.isPublicExactPin ?? null,
      });
      if (!publicLocation) continue;

      const distanceMeters = getDistanceMeters(
        { lat: latitude, lng: longitude },
        { lat: publicLocation.latitude, lng: publicLocation.longitude },
      );
      if (
        !Number.isFinite(distanceMeters) ||
        distanceMeters > maxDistanceMeters
      ) {
        continue;
      }

      const guard = evaluateCollusionGuards({
        planterId: tree.planterId,
        planterUsername: tree.planter?.username ?? "",
        planterReferrer: tree.planter?.referrer ?? null,
        verifierId: userId,
        verifierUsername: user.username ?? "",
        verifierReferrer: user.referrer ?? null,
        pairwiseCount30d: pairwiseCounts.get(tree.planterId) ?? 0,
      });
      if (!guard.ok) continue;

      const openMilestones = (tree.milestones ?? []).filter(
        (milestone) =>
          milestone.status === undefined ||
          milestone.status === null ||
          milestone.status === "OPEN_LOCAL",
      );
      const eligibleMilestones = openMilestones.filter(
        (milestone) => (milestone.verifications?.length ?? 0) === 0,
      );

      let pendingPlantingCount = 0;
      let pendingSurvivalCount = 0;
      let survival90Count = 0;
      let survival365Count = 0;

      for (const milestone of eligibleMilestones) {
        if (milestone.stage === "PLANTING") {
          pendingPlantingCount += 1;
        } else if (milestone.stage === "SURVIVAL_365D") {
          pendingSurvivalCount += 1;
          survival365Count += 1;
        } else if (milestone.stage === "SURVIVAL_90D") {
          pendingSurvivalCount += 1;
          survival90Count += 1;
        }
      }

      const isLegacyVerifying =
        openMilestones.length === 0 &&
        (LEGACY_VERIFIABLE_STATUSES as readonly string[]).includes(
          tree.status,
        );
      if (isLegacyVerifying) {
        pendingPlantingCount += 1;
      }

      const totalPending = pendingPlantingCount + pendingSurvivalCount;
      if (totalPending === 0) continue;

      const existingRes7 =
        typeof tree.h3Res7 === "string" && tree.h3Res7.trim().length > 0
          ? tree.h3Res7
          : null;
      const h3Res7 =
        existingRes7 ??
        indexTreeLocation(publicLocation.latitude, publicLocation.longitude)
          .h3Res7;

      let cell = cells.get(h3Res7);
      if (!cell) {
        cell = {
          h3Res7,
          pendingPlantingCount: 0,
          pendingSurvivalCount: 0,
          survival90Count: 0,
          survival365Count: 0,
          nearestDistanceMeters: Number.POSITIVE_INFINITY,
        };
        cells.set(h3Res7, cell);
      }

      cell.pendingPlantingCount += pendingPlantingCount;
      cell.pendingSurvivalCount += pendingSurvivalCount;
      cell.survival90Count += survival90Count;
      cell.survival365Count += survival365Count;
      cell.nearestDistanceMeters = Math.min(
        cell.nearestDistanceMeters,
        distanceMeters,
      );
    }

    const missions: VerificationMission[] = Array.from(cells.values()).map(
      (cell) => ({
        h3Res7: cell.h3Res7,
        zoneCode: formatH3ZoneCode(cell.h3Res7),
        pendingPlantingCount: cell.pendingPlantingCount,
        pendingSurvivalCount: cell.pendingSurvivalCount,
        totalPending: cell.pendingPlantingCount + cell.pendingSurvivalCount,
        nearestDistanceMeters: Math.round(cell.nearestDistanceMeters),
        nextStageLabel: resolveNextStageLabel(cell),
      }),
    );

    const totalPendingTrees = missions.reduce(
      (sum, mission) => sum + mission.totalPending,
      0,
    );

    missions.sort(
      (a, b) =>
        b.pendingSurvivalCount - a.pendingSurvivalCount ||
        b.totalPending - a.totalPending ||
        a.nearestDistanceMeters - b.nearestDistanceMeters ||
        a.h3Res7.localeCompare(b.h3Res7),
    );

    return {
      eligible: true,
      missions: missions.slice(0, MAX_MISSION_CELLS),
      totalPendingTrees,
    };
  } catch (error) {
    console.error("NEARBY_VERIFICATION_MISSIONS", error);
    return emptyEligibleResult();
  }
}
