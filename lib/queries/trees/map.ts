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
  NearbyTree,
  PublicTreeSitemapItem,
  RecentVerifiedTree,
  TreeMapItem,
  TreeMapItemWithDistance,
  TreeMapQueryParams,
} from "../types";
import {
  BADGE_MILESTONE_STATUSES,
  buildPublicListingOrFilter,
  clampTreesLimit,
  deriveTreeVerificationBadge,
  type MilestoneBadgeInput,
  type TreeQueryDb,
} from "./shared";

const PRIVACY_BBOX_PAD_KM = 0.5;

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
    where: { status: { in: [...BADGE_MILESTONE_STATUSES] } },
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

export async function queryTrees(
  db: TreeQueryDb,
  params: TreeMapQueryParams = {},
): Promise<TreeMapItemWithDistance[]> {
  const {
    latitude,
    longitude,
    status,
    sortBy = "newest",
    radius = DEFAULT_TREES_RADIUS_KM,
    limit,
    offset,
    query,
  } = params;

  const where: Record<string, unknown> = { archivedAt: null };

  if (status) {
    if (status === "VERIFYING") {
      where.status = { in: ["LISTED", "VERIFYING"] };
    } else if (status === "MATURED") {
      where.status = { in: ["ESTABLISHED", "MATURED"] };
      where.isAuthentic = true;
    }
  } else {
    where.OR = buildPublicListingOrFilter();
  }

  const trimmedQuery = query?.trim();
  if (trimmedQuery) {
    const normalizedQuery = trimmedQuery.replace(/^[@#]+/, "");
    const identifierQuery = normalizedQuery || trimmedQuery;

    where.AND = [
      {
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
      },
    ];
  }

  if (isValidCoordinate(latitude, longitude)) {
    if (!Number.isFinite(radius) || radius < 0) {
      return [];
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

  const safeOffset =
    typeof offset === "number" && Number.isFinite(offset)
      ? Math.max(0, Math.trunc(offset))
      : 0;
  const trees = (await db.tree.findMany({
    where,
    select: TREE_MAP_SELECT,
    orderBy,
    take: clampTreesLimit(limit),
    ...(safeOffset > 0 ? { skip: safeOffset } : {}),
  })) as TreeMapQueryRow[];

  const treesWithBadge: TreeMapItem[] = [];
  for (const tree of trees) {
    const location = tryGetPublicLocation(tree);
    if (!location) continue;
    treesWithBadge.push({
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
        tree.milestones ?? [],
        tree.isAuthentic,
      ),
      speciesName: tree.speciesName ?? null,
      thumbnailUrl: tree.mediaEvidence?.[0]?.url ?? null,
      verificationCount: tree._count?.verifications ?? 0,
      localBounty: tree.localBounty
        ? { id: tree.localBounty.id, title: tree.localBounty.title }
        : null,
    });
  }

  return filterAndSortTreesByDistance(treesWithBadge, {
    latitude,
    longitude,
    radius,
    sortBy,
  });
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
