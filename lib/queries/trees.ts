import type { Prisma } from "@/generated/prisma/client";
import type { MilestoneStage } from "@/generated/prisma/enums";
import {
  CUTOFF_VERIFICATIONS,
  getVerificationQuorum,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import { EDITABLE_TREE_STATUSES } from "@/lib/trees/rules";
import {
  DEFAULT_TREES_RADIUS_KM,
  buildGeoWhereFilter,
  computeGeoBoundingBox,
  filterAndSortTreesByDistance,
  isValidCoordinate,
  pickFirstTreeWithinDistance,
} from "./rules";
import type {
  NearbyTree,
  PublicTreeSitemapItem,
  RecentVerifiedTree,
  TreeCodeResult,
  TreeDetail,
  TreeForReportRecord,
  TreeMapItem,
  TreeMapItemWithDistance,
  TreeMapQueryParams,
  TreeMilestoneSummary,
  TreeMilestoneVerificationSummary,
  UnverifiedTreeSummary,
} from "./types";

export const DEFAULT_TREES_LIMIT = 500;
export const MAX_TREES_LIMIT = 1000;

export const SETTLED_MILESTONE_STATUSES = [
  "VERIFIED_AUTHENTIC",
  "VERIFIED_FAKE",
] as const;

function clampTreesLimit(limit?: number): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return DEFAULT_TREES_LIMIT;
  }
  return Math.min(MAX_TREES_LIMIT, Math.max(1, Math.trunc(limit)));
}

export type TreeVerificationView = TreeDetail["verifications"][number];

export function mergeTreeVerifications(tree: {
  verifications?: readonly TreeVerificationView[];
  milestones?: readonly Readonly<{
    status: string;
    verifications?: readonly TreeMilestoneVerificationSummary[];
  }>[];
}): TreeVerificationView[] {
  const seen = new Set<string>();
  const merged: TreeVerificationView[] = [];
  const add = (verification: TreeVerificationView) => {
    const username = verification.verifier.username;
    if (seen.has(username)) {
      return;
    }
    seen.add(username);
    merged.push(verification);
  };

  for (const verification of tree.verifications ?? []) {
    add(verification);
  }
  for (const milestone of tree.milestones ?? []) {
    if (
      !(SETTLED_MILESTONE_STATUSES as readonly string[]).includes(
        milestone.status,
      )
    ) {
      continue;
    }
    for (const verification of milestone.verifications ?? []) {
      add({
        id: verification.id,
        createdAt: verification.createdAt,
        rewardClaimed: verification.rewardSettled,
        verifier: { username: verification.verifier.username },
      });
    }
  }
  return merged;
}

type TreeQueryDb = {
  tree: {
    findMany(args: unknown): Promise<unknown>;
    findUnique(args: unknown): Promise<unknown>;
    findFirst(args: unknown): Promise<unknown>;
  };
};

const BADGE_MILESTONE_STATUSES = [
  "VERIFIED_AUTHENTIC",
  "VERIFIED_FAKE",
  "EXPIRED_DEAD",
] as const;

const TREE_MAP_SELECT = {
  id: true,
  latitude: true,
  longitude: true,
  status: true,
  isAuthentic: true,
  createdAt: true,
  planter: { select: { username: true } },
  milestones: {
    where: { status: { in: [...BADGE_MILESTONE_STATUSES] } },
    orderBy: { createdAt: "asc" },
    select: { stage: true, status: true, legacyGrandfathered: true },
  },
} as const;

type MilestoneBadgeInput = Readonly<{
  stage: string;
  status?: string;
  legacyGrandfathered?: boolean;
}>;

type StageOutcome = "verified" | "failed" | "missed" | null;

function stageOutcome(status: string | undefined): StageOutcome {
  if (status === undefined || status === "VERIFIED_AUTHENTIC") {
    return "verified";
  }
  if (status === "VERIFIED_FAKE") {
    return "failed";
  }
  if (status === "EXPIRED_DEAD") {
    return "missed";
  }
  return null;
}

const BADGE_STAGE_PRIORITY = [
  { stage: "SURVIVAL_365D", prefix: "1-Year" },
  { stage: "SURVIVAL_90D", prefix: "90-Day" },
] as const;

function stageOutcomeFor(
  milestones: readonly MilestoneBadgeInput[],
  stage: string,
): StageOutcome {
  const outcomes = milestones
    .filter((milestone) => milestone.stage === stage)
    .map((milestone) => stageOutcome(milestone.status));
  if (outcomes.includes("verified")) {
    return "verified";
  }
  if (outcomes.includes("failed")) {
    return "failed";
  }
  if (outcomes.includes("missed")) {
    return "missed";
  }
  return null;
}

export function deriveTreeVerificationBadge(
  status: string,
  milestones: readonly MilestoneBadgeInput[] = [],
  isAuthentic = true,
): string | null {
  const verifiedMilestones = milestones.filter(
    (milestone) => stageOutcome(milestone.status) === "verified",
  );
  if (verifiedMilestones.some((milestone) => milestone.legacyGrandfathered)) {
    return "Legacy Verified";
  }

  for (const { stage, prefix } of BADGE_STAGE_PRIORITY) {
    const outcome = stageOutcomeFor(milestones, stage);
    if (outcome === "verified") {
      return `${prefix} Proven`;
    }
    if (outcome === "failed") {
      return `${prefix} Failed`;
    }
    if (outcome === "missed") {
      return `${prefix} Missed`;
    }
  }

  if (stageOutcomeFor(milestones, "PLANTING") === "verified") {
    return "Planted";
  }
  if (status === "MATURED" && isAuthentic) {
    return "Legacy Verified";
  }
  return null;
}

const PUBLIC_LISTING_OPEN_STATUSES = ["LISTED", "VERIFYING"] as const;
const PUBLIC_LISTING_SETTLED_STATUSES = ["ESTABLISHED", "MATURED"] as const;

function buildPublicListingOrFilter() {
  return [
    { status: { in: [...PUBLIC_LISTING_OPEN_STATUSES] } },
    {
      status: { in: [...PUBLIC_LISTING_SETTLED_STATUSES] },
      isAuthentic: true,
    },
  ];
}

/** Public detail pages render every non-draft, unarchived tree. */
export function isPubliclyVisibleTree(tree: {
  status: string;
  archivedAt?: Date | null;
}): boolean {
  if (tree.archivedAt !== undefined && tree.archivedAt !== null) {
    return false;
  }
  return tree.status !== "PLANTED";
}

/** Search-indexable trees match the public listing/sitemap defaults. */
export function isPubliclyIndexableTree(tree: {
  status: string;
  isAuthentic: boolean;
}): boolean {
  if (tree.status === "LISTED" || tree.status === "VERIFYING") {
    return true;
  }
  if (tree.status === "ESTABLISHED" || tree.status === "MATURED") {
    return tree.isAuthentic === true;
  }
  return false;
}

const ACTIVE_MILESTONE_STATUSES = new Set([
  "AWAITING_EVIDENCE",
  "AI_SCREENING",
  "AI_REJECTED",
  "OPEN_LOCAL",
  "OPEN_JURY",
]);

const SETTLED_OR_EXPIRED_MILESTONE_STATUSES = new Set([
  "VERIFIED_AUTHENTIC",
  "VERIFIED_FAKE",
  "EXPIRED_DEAD",
  "EXPIRED_UNRESOLVED",
]);

const QUORUM_STAGE_PRIORITY: Readonly<Record<string, number>> = {
  PLANTING: 0,
  SURVIVAL_90D: 1,
  SURVIVAL_365D: 2,
};

type QuorumMilestoneInput = Readonly<{
  stage?: string;
  status: string;
  verificationCount?: number;
  escalatedJuryAt?: Date | string | null;
  legacyGrandfathered?: boolean;
}>;

function pickHighestStageMilestone<T extends { stage?: string }>(
  milestones: readonly T[],
): T | undefined {
  let selected: T | undefined;
  let selectedPriority = Number.NEGATIVE_INFINITY;
  for (const milestone of milestones) {
    const priority = QUORUM_STAGE_PRIORITY[milestone.stage ?? ""] ?? 0;
    if (priority >= selectedPriority) {
      selected = milestone;
      selectedPriority = priority;
    }
  }
  return selected;
}

export type ActiveQuorumDisplay = {
  currentCount: number;
  quorumCount: number;
  maxCount: number;
};

export function deriveActiveQuorumDisplay(
  tree: {
    milestones?: readonly QuorumMilestoneInput[];
  },
  mergedVerifications: readonly unknown[],
): ActiveQuorumDisplay {
  const legacy: ActiveQuorumDisplay = {
    currentCount: mergedVerifications.length,
    quorumCount: CUTOFF_VERIFICATIONS,
    maxCount: treeLogicConfig.maxNoOfTreeVerifications,
  };
  const nonLegacyMilestones = (tree.milestones ?? []).filter(
    (milestone) => milestone.legacyGrandfathered !== true,
  );
  if (nonLegacyMilestones.length === 0) {
    return legacy;
  }

  const target =
    pickHighestStageMilestone(
      nonLegacyMilestones.filter((milestone) =>
        ACTIVE_MILESTONE_STATUSES.has(milestone.status),
      ),
    ) ??
    pickHighestStageMilestone(
      nonLegacyMilestones.filter((milestone) =>
        SETTLED_OR_EXPIRED_MILESTONE_STATUSES.has(milestone.status),
      ),
    );
  if (!target) {
    return legacy;
  }

  const isJury =
    target.status === "OPEN_JURY" || target.escalatedJuryAt != null;
  const maxCount = isJury
    ? verificationV2Config.juryQuorumMaxVerifications
    : treeLogicConfig.maxNoOfTreeVerifications;
  return {
    currentCount: Math.max(0, target.verificationCount ?? 0),
    quorumCount: getVerificationQuorum(maxCount),
    maxCount,
  };
}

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

  if (isValidCoordinate(latitude, longitude)) {
    if (!Number.isFinite(radius) || radius < 0) {
      return [];
    }

    const box = computeGeoBoundingBox(
      latitude as number,
      longitude as number,
      radius,
    );
    Object.assign(where, buildGeoWhereFilter(box));
  }

  const orderBy =
    sortBy === "newest"
      ? { createdAt: "desc" }
      : sortBy === "oldest"
        ? { createdAt: "asc" }
        : undefined;

  const trees = (await db.tree.findMany({
    where,
    select: TREE_MAP_SELECT,
    orderBy,
    take: clampTreesLimit(limit),
  })) as (TreeMapItem & { milestones?: MilestoneBadgeInput[] })[];

  const treesWithBadge = trees.map((tree) => ({
    ...tree,
    verificationBadge: deriveTreeVerificationBadge(
      tree.status,
      tree.milestones ?? [],
      tree.isAuthentic,
    ),
  }));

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
        ...buildGeoWhereFilter(box),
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

export async function queryTreeById(
  db: TreeQueryDb,
  id: string,
): Promise<TreeDetail | null> {
  const tree = (await db.tree.findUnique({
    where: { id, archivedAt: null },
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
      planter: {
        select: { id: true, username: true, supporterUntil: true },
      },
      createdAt: true,
      id: true,
      status: true,
      isAuthentic: true,
      rewardClaimed: true,
      additionalInfo: true,
      mediaEvidence: {
        select: { id: true, type: true, url: true, milestoneId: true },
      },
      latitude: true,
      longitude: true,
      reports: {
        where: { status: "PENDING" },
        select: { id: true },
        take: 1,
      },
      milestones: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          stage: true,
          status: true,
          windowOpensAt: true,
          windowClosesAt: true,
          openedLocalAt: true,
          escalatedJuryAt: true,
          verifiedAt: true,
          rejectedAt: true,
          aiSummary: true,
          aiReuploadUsed: true,
          legacyGrandfathered: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { verifications: true } },
          verifications: {
            where: {
              milestone: {
                status: { in: ["VERIFIED_AUTHENTIC", "VERIFIED_FAKE"] },
              },
            },
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              createdAt: true,
              rewardSettled: true,
              verifier: { select: { username: true } },
            },
          },
        },
      },
      verifications: {
        select: {
          id: true,
          createdAt: true,
          rewardClaimed: true,
          verifier: { select: { username: true } },
        },
      },
    } satisfies Prisma.TreeSelect,
  })) as
    | (Omit<TreeDetail, "report"> & {
        reports: { id: string }[];
        milestones?: TreeMilestoneSummary[];
      })
    | null;

  if (!tree) {
    return null;
  }

  const { reports, milestones: rawMilestones, ...rest } = tree;
  const milestones = rawMilestones?.map((milestone) => {
    const { _count, ...milestoneWithoutCount } = milestone as
      TreeMilestoneSummary & {
        _count?: { verifications: number };
      };
    const verificationCount = _count?.verifications;
    const mapped: TreeMilestoneSummary = {
      ...milestoneWithoutCount,
      ...(verificationCount !== undefined ? { verificationCount } : {}),
    };
    if (
      (SETTLED_MILESTONE_STATUSES as readonly string[]).includes(
        milestone.status,
      )
    ) {
      return mapped;
    }
    delete mapped.verifications;
    return mapped;
  });
  const hasVerificationData =
    Array.isArray(rest.verifications) || Array.isArray(rawMilestones);
  const mergedVerifications = mergeTreeVerifications({
    verifications: rest.verifications ?? [],
    milestones: milestones ?? [],
  });
  return {
    ...rest,
    ...(milestones !== undefined ? { milestones } : {}),
    ...(hasVerificationData ? { verifications: mergedVerifications } : {}),
    report: reports[0] ?? null,
  } as TreeDetail;
}

type FailedMilestoneStatus = NonNullable<
  UnverifiedTreeSummary["failedMilestoneStatus"]
>;

type FailedMilestoneOutcome = {
  failedMilestoneStage: MilestoneStage | null;
  failedMilestoneStatus: FailedMilestoneStatus | null;
};

function deriveFailedMilestoneOutcome(
  milestones:
    | readonly Readonly<{ stage: MilestoneStage; status?: string }>[]
    | undefined,
): FailedMilestoneOutcome {
  const byStage = new Map<
    MilestoneStage,
    { hasFake: boolean; hasExpired: boolean }
  >();
  for (const milestone of milestones ?? []) {
    if (
      milestone.status !== "VERIFIED_FAKE" &&
      milestone.status !== "EXPIRED_DEAD"
    ) {
      continue;
    }
    if (
      milestone.stage !== "SURVIVAL_365D" &&
      milestone.stage !== "SURVIVAL_90D"
    ) {
      continue;
    }
    const entry = byStage.get(milestone.stage) ?? {
      hasFake: false,
      hasExpired: false,
    };
    if (milestone.status === "VERIFIED_FAKE") {
      entry.hasFake = true;
    } else {
      entry.hasExpired = true;
    }
    byStage.set(milestone.stage, entry);
  }

  const stage: MilestoneStage | null = byStage.has("SURVIVAL_365D")
    ? "SURVIVAL_365D"
    : byStage.has("SURVIVAL_90D")
      ? "SURVIVAL_90D"
      : null;
  if (!stage) {
    return { failedMilestoneStage: null, failedMilestoneStatus: null };
  }
  const entry = byStage.get(stage);
  return {
    failedMilestoneStage: stage,
    failedMilestoneStatus: entry?.hasFake ? "VERIFIED_FAKE" : "EXPIRED_DEAD",
  };
}

export async function queryTreesAwaitingVerification(
  db: TreeQueryDb,
  userId: string,
  now: Date = new Date(),
): Promise<UnverifiedTreeSummary[]> {
  const rows = (await db.tree.findMany({
    where: {
      planterId: userId,
      archivedAt: null,
      OR: [
        { status: { in: [...EDITABLE_TREE_STATUSES] } },
        { status: "VERIFYING" },
        { status: "FLAGGED" },
        { status: "MATURED", isAuthentic: false },
        {
          status: "ESTABLISHED",
          milestones: {
            some: {
              OR: [
                {
                  status: { in: ["AWAITING_EVIDENCE", "AI_REJECTED"] },
                  AND: [
                    {
                      OR: [
                        { windowOpensAt: null },
                        { windowOpensAt: { lte: now } },
                      ],
                    },
                    {
                      OR: [
                        { windowClosesAt: null },
                        { windowClosesAt: { gte: now } },
                      ],
                    },
                  ],
                },
                {
                  status: {
                    in: ["AI_SCREENING", "OPEN_LOCAL", "OPEN_JURY"],
                  },
                },
              ],
            },
          },
        },
        {
          status: "ESTABLISHED",
          milestones: {
            some: {
              status: { in: ["VERIFIED_FAKE", "EXPIRED_DEAD"] },
            },
          },
        },
      ],
    },
    select: {
      id: true,
      latitude: true,
      longitude: true,
      createdAt: true,
      status: true,
      isAuthentic: true,
      milestones: {
        where: { status: { in: ["VERIFIED_FAKE", "EXPIRED_DEAD"] } },
        orderBy: { createdAt: "asc" },
        select: { stage: true, status: true },
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
  })) as (Omit<
    UnverifiedTreeSummary,
    "failedMilestoneStage" | "failedMilestoneStatus"
  > & {
    milestones?: readonly { stage: MilestoneStage; status?: string }[];
  })[];

  return rows.map(({ milestones: failedMilestones, ...tree }) => ({
    ...tree,
    ...deriveFailedMilestoneOutcome(failedMilestones),
  }));
}

export async function queryTreeForReport(
  db: TreeQueryDb,
  treeId: string,
): Promise<TreeForReportRecord | null> {
  try {
    const tree = (await db.tree.findUnique({
      where: {
        id: treeId,
        archivedAt: null,
        status: { in: ["ESTABLISHED", "MATURED", "FLAGGED"] },
      },
      select: {
        id: true,
        isAuthentic: true,
        createdAt: true,
        latitude: true,
        longitude: true,
        planter: {
          select: {
            id: true,
            username: true,
          },
        },
        verifications: {
          select: {
            verifierId: true,
          },
        },
        milestones: {
          select: {
            id: true,
            stage: true,
            status: true,
            verifiedAt: true,
            verifications: {
              select: { verifierId: true },
            },
          },
        },
        reports: {
          where: { status: "PENDING" },
          select: { id: true },
          take: 1,
        },
      },
    })) as
      | (Omit<TreeForReportRecord, "report"> & {
          reports: { id: string }[];
          milestones?: TreeForReportRecord["milestones"];
        })
      | null;

    if (!tree) {
      return null;
    }

    const { reports, milestones, ...rest } = tree;
    const mergedVerifications = milestones
      ? [
          ...(rest.verifications ?? []),
          ...milestones.flatMap((milestone) => milestone.verifications),
        ]
      : rest.verifications;
    return {
      ...rest,
      ...(milestones !== undefined ? { milestones } : {}),
      ...(mergedVerifications !== undefined
        ? { verifications: mergedVerifications }
        : {}),
      report: reports[0] ?? null,
    };
  } catch (error) {
    console.error("Error fetching tree for report:", error);
    return null;
  }
}

export async function queryTreeCode(
  db: TreeQueryDb,
  treeId: string,
  planterId: string,
): Promise<TreeCodeResult> {
  if (!treeId) {
    return null;
  }

  try {
    return (await db.tree.findFirst({
      where: {
        id: treeId,
        planterId,
        archivedAt: null,
      },
      select: { code: true },
    })) as TreeCodeResult;
  } catch (error) {
    console.error("Failed to get tree code:", error);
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
      status?: string;
      milestones?: MilestoneBadgeInput[];
    })[];
    return trees.map((tree) => ({
      ...tree,
      verificationBadge: deriveTreeVerificationBadge(
        tree.status ?? "",
        tree.milestones ?? [],
        true,
      ),
    }));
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
