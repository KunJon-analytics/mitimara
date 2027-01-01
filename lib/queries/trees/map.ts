import { treeLogicConfig } from "@/config/rules";
import {
  DISCOVERY_RADIUS_2KM_RING_K,
  getDiscoveryCells,
  tryGetPublicLocation,
} from "@/lib/geo/h3";
import {
  DEFAULT_TREES_RADIUS_KM,
  buildGeoWhereFilter,
  computeGeoBoundingBox,
  filterAndSortTreesByDistance,
  isValidCoordinate,
  pickFirstTreeWithinDistance,
} from "../rules";
import type {
  LivingGridStageFilter,
  LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import type {
  NearbyTree,
  PublicTreeSitemapItem,
  RecentVerifiedTree,
  TreeMapItem,
  TreeMapItemWithDistance,
  TreeMapPageResult,
  TreeMapQueryParams,
} from "../types";
import {
  BADGE_MILESTONE_STATUSES,
  MAX_TREES_LIMIT,
  OPEN_MILESTONE_STATUSES,
  buildPublicListingOrFilter,
  clampTreesLimit,
  deriveTreeVerificationBadge,
  type MilestoneBadgeInput,
  type TreeQueryDb,
} from "./shared";

const PRIVACY_BBOX_PAD_KM = 0.5;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const TREE_MILESTONE_QUERY_STATUSES = [
  ...BADGE_MILESTONE_STATUSES,
  ...OPEN_MILESTONE_STATUSES,
] as const;

function resolveEffectiveStage(
  stage: LivingGridStageFilter | null | undefined,
  status: TreeMapQueryParams["status"],
): LivingGridStageFilter {
  if (stage) return stage;
  if (status === "VERIFYING") return "needs_check";
  if (status === "MATURED") return "confirmed_planting";
  return "all";
}

function getTreeTimeRangeCutoff(
  timeRange: LivingGridTimeRange | null | undefined,
  now: Date,
): Date | null {
  switch (timeRange) {
    case "30d":
      return new Date(now.getTime() - 30 * MS_PER_DAY);
    case "90d":
      return new Date(now.getTime() - 90 * MS_PER_DAY);
    case "1y":
      return new Date(now.getTime() - 365 * MS_PER_DAY);
    case "all":
    default:
      return null;
  }
}

function buildStageClause(
  stage: Exclude<LivingGridStageFilter, "all">,
): Record<string, unknown> {
  switch (stage) {
    case "needs_check":
      return {
        OR: [
          { status: { in: ["LISTED", "VERIFYING"] } },
          {
            milestones: {
              some: {
                status: { in: [...OPEN_MILESTONE_STATUSES] },
              },
            },
          },
        ],
      };
    case "confirmed_planting":
      return {
        OR: [
          {
            milestones: {
              some: { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
            },
          },
          {
            status: { in: ["ESTABLISHED", "MATURED"] },
            isAuthentic: true,
          },
        ],
      };
    case "survived_90d":
      return {
        milestones: {
          some: { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
        },
      };
    case "survived_365d":
      return {
        milestones: {
          some: { stage: "SURVIVAL_365D", status: "VERIFIED_AUTHENTIC" },
        },
      };
  }
}

const TREE_MAP_SELECT = {
  id: true,
  latitude: true,
  longitude: true,
  h3Res9: true,
  isPublicExactPin: true,
  status: true,
  isAuthentic: true,
  createdAt: true,
  speciesName: true,
  planter: { select: { username: true } },
  mediaEvidence: {
    where: { type: "IMAGE" },
    select: { url: true },
    take: 1,
  },
  localBounty: { select: { id: true, title: true } },
  _count: { select: { verifications: true } },
  milestones: {
    where: { status: { in: [...TREE_MILESTONE_QUERY_STATUSES] } },
    orderBy: { createdAt: "asc" },
    select: { stage: true, status: true, legacyGrandfathered: true },
  },
} as const;

type TreeMapQueryRow = {
  id: string;
  latitude: number;
  longitude: number;
  h3Res9?: string | null;
  isPublicExactPin?: boolean | null;
  status: TreeMapItem["status"];
  isAuthentic: boolean;
  createdAt: Date;
  planter: { username: string };
  speciesName?: string | null;
  mediaEvidence?: { url: string }[] | null;
  localBounty?: { id: string; title: string } | null;
  _count?: { verifications: number } | null;
  milestones?: MilestoneBadgeInput[] | null;
};

function mapTreeMapRow(tree: TreeMapQueryRow): TreeMapItem | null {
  const location = tryGetPublicLocation(tree);
  if (!location) return null;
  const milestones = tree.milestones ?? [];
  const hasOpenMilestone = milestones.some((milestone) =>
    (OPEN_MILESTONE_STATUSES as readonly string[]).includes(
      milestone.status ?? "",
    ),
  );
  const verifiedMilestoneStages = Array.from(
    new Set(
      milestones
        .filter((milestone) => milestone.status === "VERIFIED_AUTHENTIC")
        .map((milestone) => milestone.stage),
    ),
  );
  return {
    id: tree.id,
    latitude: location.latitude,
    longitude: location.longitude,
    h3Res9: location.h3Res9,
    zoneCode: location.zoneCode,
    isPublicExactPin: location.isPublicExactPin,
    status: tree.status,
    isAuthentic: tree.isAuthentic,
    createdAt: tree.createdAt,
    planter: tree.planter,
    verificationBadge: deriveTreeVerificationBadge(
      tree.status,
      milestones,
      tree.isAuthentic,
    ),
    speciesName: tree.speciesName ?? null,
    thumbnailUrl: tree.mediaEvidence?.[0]?.url ?? null,
    verificationCount: tree._count?.verifications ?? 0,
    localBounty: tree.localBounty
      ? { id: tree.localBounty.id, title: tree.localBounty.title }
      : null,
    hasOpenMilestone,
    verifiedMilestoneStages,
  };
}

export async function queryTreesPage(
  db: TreeQueryDb,
  params: TreeMapQueryParams = {},
): Promise<TreeMapPageResult> {
  const {
    latitude,
    longitude,
    status,
    stage,
    activeBountiesOnly = false,
    timeRange = "all",
    sortBy = "newest",
    radius = DEFAULT_TREES_RADIUS_KM,
    limit,
    offset,
    query,
    now = new Date(),
  } = params;

  const safeLimit = clampTreesLimit(limit);
  const safeOffset =
    typeof offset === "number" && Number.isFinite(offset)
      ? Math.max(0, Math.trunc(offset))
      : 0;

  const where: Record<string, unknown> = {
    archivedAt: null,
    OR: buildPublicListingOrFilter(),
  };
  const andClauses: Record<string, unknown>[] = [];

  const effectiveStage = resolveEffectiveStage(stage, status);
  if (effectiveStage !== "all") {
    andClauses.push(buildStageClause(effectiveStage));
  }

  if (activeBountiesOnly) {
    andClauses.push({
      localBounty: {
        is: {
          paymentId: { not: null },
          startDate: { lte: now },
          endDate: { gte: now },
        },
      },
    });
  }

  const cutoff = getTreeTimeRangeCutoff(timeRange, now);
  if (cutoff) {
    andClauses.push({ createdAt: { gte: cutoff } });
  }

  const trimmedQuery = query?.trim();
  if (trimmedQuery) {
    const normalizedQuery = trimmedQuery.replace(/^[@#]+/, "");
    const identifierQuery = normalizedQuery || trimmedQuery;

    andClauses.push({
      OR: [
        { speciesName: { contains: trimmedQuery, mode: "insensitive" } },
        {
          planter: {
            username: { contains: identifierQuery, mode: "insensitive" },
          },
        },
        { id: { contains: identifierQuery, mode: "insensitive" } },
        {
          localBounty: {
            is: {
              title: { contains: trimmedQuery, mode: "insensitive" },
            },
          },
        },
      ],
    });
  }

  if (andClauses.length > 0) {
    where.AND = andClauses;
  }

  const locationActive = isValidCoordinate(latitude, longitude);
  if (locationActive) {
    if (!Number.isFinite(radius) || radius < 0) {
      return {
        trees: [],
        hasMore: false,
        nextOffset: safeOffset,
        totalMatching: 0,
      };
    }

    const box = computeGeoBoundingBox(
      latitude as number,
      longitude as number,
      radius + PRIVACY_BBOX_PAD_KM,
    );
    Object.assign(where, buildGeoWhereFilter(box));
  }

  const orderBy =
    sortBy === "oldest" ? { createdAt: "asc" } : { createdAt: "desc" };

  if (locationActive) {
    const candidates = (await db.tree.findMany({
      where,
      select: TREE_MAP_SELECT,
      orderBy,
      take: MAX_TREES_LIMIT,
    })) as TreeMapQueryRow[];

    const mapped: TreeMapItem[] = [];
    for (const row of candidates) {
      const item = mapTreeMapRow(row);
      if (item) mapped.push(item);
    }

    const filtered = filterAndSortTreesByDistance(mapped, {
      latitude,
      longitude,
      radius,
      sortBy,
    });
    const totalMatching = filtered.length;
    const trees = filtered.slice(safeOffset, safeOffset + safeLimit);
    return {
      trees,
      hasMore: safeOffset + safeLimit < totalMatching,
      nextOffset: safeOffset + trees.length,
      totalMatching,
    };
  }

  const rows = (await db.tree.findMany({
    where,
    select: TREE_MAP_SELECT,
    orderBy,
    take: safeLimit + 1,
    ...(safeOffset > 0 ? { skip: safeOffset } : {}),
  })) as TreeMapQueryRow[];

  const hasMore = rows.length > safeLimit;
  const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
  const trees: TreeMapItem[] = [];
  for (const row of pageRows) {
    const item = mapTreeMapRow(row);
    if (item) trees.push(item);
  }

  let totalMatching: number | undefined;
  if (typeof db.tree.count === "function") {
    const counted = await db.tree.count({ where });
    if (typeof counted === "number" && Number.isFinite(counted)) {
      totalMatching = counted;
    }
  }
  if (totalMatching === undefined) {
    totalMatching = safeOffset + trees.length + (hasMore ? 1 : 0);
  }

  return {
    trees,
    hasMore,
    nextOffset: safeOffset + trees.length,
    totalMatching,
  };
}

export async function queryTrees(
  db: TreeQueryDb,
  params: TreeMapQueryParams = {},
): Promise<TreeMapItemWithDistance[]> {
  const page = await queryTreesPage(db, params);
  return page.trees;
}

export async function queryNearbyTree(
  db: TreeQueryDb,
  userId: string,
  latitude: number,
  longitude: number,
): Promise<NearbyTree | null> {
  if (!isValidCoordinate(latitude, longitude)) {
    return null;
  }

  try {
    const maxDistanceKm = treeLogicConfig.maxVerifierDistance;
    const discoveryCells = getDiscoveryCells(
      latitude,
      longitude,
      DISCOVERY_RADIUS_2KM_RING_K,
    );
    const box = computeGeoBoundingBox(latitude, longitude, maxDistanceKm);

    const trees = (await db.tree.findMany({
      where: {
        archivedAt: null,
        status: { not: "FLAGGED" },
        planterId: { not: userId },
        OR: [
          { localBountyId: null },
          { localBounty: { is: { creatorId: { not: userId } } } },
        ],
        verifications: { none: { verifierId: userId } },
        milestones: {
          some: {
            status: "OPEN_LOCAL",
            verifications: { none: { verifierId: userId } },
          },
        },
        AND: [
          ...(box ? [buildGeoWhereFilter(box)] : []),
          {
            OR: [
              { h3Res7: { in: discoveryCells } },
              { h3Res7: null },
            ],
          },
          { verifierSkips: { none: { verifierId: userId } } },
        ],
      },
      select: {
        localBounty: {
          select: {
            centerLatitude: true,
            centerLongitude: true,
            totalBounty: true,
            radius: true,
            title: true,
            id: true,
            startDate: true,
            endDate: true,
            description: true,
            location: true,
          },
        },
        latitude: true,
        longitude: true,
        additionalInfo: true,
        id: true,
        mediaEvidence: { select: { type: true, url: true, id: true } },
        milestones: {
          where: { status: "OPEN_LOCAL" },
          select: { id: true, stage: true },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 250,
    })) as NearbyTree[];

    const sanitizedTrees = trees.map((tree) => {
      const copy = { ...tree } as unknown as Record<string, unknown>;
      delete copy.verifications;
      return copy as unknown as NearbyTree;
    });

    return pickFirstTreeWithinDistance(
      sanitizedTrees,
      latitude,
      longitude,
      maxDistanceKm,
    );
  } catch (error) {
    console.error("FIND_NEARBY_TREE", error);
    return null;
  }
}

export async function queryRecentVerifiedTrees(
  db: TreeQueryDb,
  limit = 4,
): Promise<RecentVerifiedTree[]> {
  try {
    const trees = (await db.tree.findMany({
      where: {
        archivedAt: null,
        status: { in: ["ESTABLISHED", "MATURED"] },
        isAuthentic: true,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        status: true,
        latitude: true,
        longitude: true,
        h3Res9: true,
        isPublicExactPin: true,
        createdAt: true,
        planter: { select: { username: true } },
        _count: { select: { verifications: true } },
        mediaEvidence: {
          where: { type: "IMAGE" },
          select: { url: true },
          take: 1,
        },
        milestones: {
          where: { status: { in: [...BADGE_MILESTONE_STATUSES] } },
          orderBy: { createdAt: "asc" },
          select: { stage: true, status: true, legacyGrandfathered: true },
        },
      },
    })) as (RecentVerifiedTree & {
      h3Res9?: string | null;
      isPublicExactPin?: boolean | null;
      status?: string;
      milestones?: MilestoneBadgeInput[];
    })[];
    const recentTrees: RecentVerifiedTree[] = [];
    for (const tree of trees) {
      const location = tryGetPublicLocation(tree);
      if (!location) continue;
      recentTrees.push({
        id: tree.id,
        latitude: location.latitude,
        longitude: location.longitude,
        h3Res9: location.h3Res9,
        zoneCode: location.zoneCode,
        isPublicExactPin: location.isPublicExactPin,
        createdAt: tree.createdAt,
        planter: tree.planter,
        _count: tree._count,
        mediaEvidence: tree.mediaEvidence,
        verificationBadge: deriveTreeVerificationBadge(
          tree.status ?? "",
          tree.milestones ?? [],
          true,
        ),
      });
    }
    return recentTrees;
  } catch (error) {
    console.error("QUERY_RECENT_VERIFIED_TREES", error);
    return [];
  }
}

export async function queryPublicTreeSitemapItems(
  db: TreeQueryDb,
  limit = 200,
): Promise<PublicTreeSitemapItem[]> {
  try {
    return (await db.tree.findMany({
      where: {
        archivedAt: null,
        OR: buildPublicListingOrFilter(),
      },
      orderBy: { updatedAt: "desc" },
      take: limit,
      select: {
        id: true,
        updatedAt: true,
      },
    })) as PublicTreeSitemapItem[];
  } catch (error) {
    console.error("QUERY_PUBLIC_TREE_SITEMAP_ITEMS", error);
    return [];
  }
}
