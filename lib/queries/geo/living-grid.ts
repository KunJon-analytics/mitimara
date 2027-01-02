import { cellToChildren, cellToLatLng, getResolution, isValidCell } from "h3-js";

import {
  deriveLivingGridCellState,
  doesCellMatchStageFilter,
  type LivingGridCellItem,
  type LivingGridCellState,
  type LivingGridStageFilter,
  type LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import { formatH3ZoneCode, tryGetPublicLocation } from "@/lib/geo/h3";
import {
  ZERO_COUNTS,
  classifyTreeForH3Stats,
  doesBountyCoverCell,
  resolveCellsForBounty,
  resolveCellsForTree,
  type H3StatsBountyRecord,
  type H3StatsCounts,
  type H3StatsResolution,
  type H3StatsTreeRecord,
} from "@/lib/geo/stats";
import {
  BADGE_MILESTONE_STATUSES,
  buildPublicListingOrFilter,
  deriveTreeVerificationBadge,
} from "../trees/shared";

const DAY_MS = 24 * 60 * 60 * 1000;
const TIME_RANGE_TREE_SCAN_LIMIT = 2500;
const CELL_DETAIL_TREE_SCAN_LIMIT = 500;
const ACTIVE_BOUNTY_SCAN_LIMIT = 500;
const BBOX_TREE_PAD_DEGREES = 0.05;
const BBOX_CELL_PAD_DEGREES = 0.1;

export const LIVING_GRID_DEFAULT_LIMIT = 200;
export const LIVING_GRID_MAX_LIMIT = 500;
export const LIVING_GRID_DETAIL_DEFAULT_LIMIT = 12;
export const LIVING_GRID_DETAIL_MAX_LIMIT = 30;

export type LivingGridBoundingBox = [
  west: number,
  south: number,
  east: number,
  north: number,
];

export type LivingGridCellsQueryParams = {
  resolution: H3StatsResolution;
  bbox?: LivingGridBoundingBox;
  stage?: LivingGridStageFilter;
  activeBountiesOnly?: boolean;
  timeRange?: LivingGridTimeRange;
  limit?: number;
  now?: Date;
};

export type LivingGridCellsResult = {
  resolution: H3StatsResolution;
  cells: LivingGridCellItem[];
  totalMatching: number;
  truncated: boolean;
};

export type LivingGridActiveBounty = {
  id: string;
  title: string;
  mode: string;
  endDate: string;
  totalBounty: number;
};

export type LivingGridCellTreeItem = {
  id: string;
  latitude: number;
  longitude: number;
  h3Res9: string;
  zoneCode: string;
  isPublicExactPin: boolean;
  status: string;
  isAuthentic: boolean;
  createdAt: string;
  speciesName: string | null;
  planter: { username: string };
  thumbnailUrl: string | null;
  verificationCount: number;
  verificationBadge: string | null;
  localBounty: { id: string; title: string } | null;
};

export type LivingGridCellDetail = {
  h3Index: string;
  resolution: H3StatsResolution;
  zoneCode: string;
  state: LivingGridCellState;
  hasActiveBounty: boolean;
  updatedAt: string;
  counts: H3StatsCounts;
  activeBounties: LivingGridActiveBounty[];
  trees: LivingGridCellTreeItem[];
};

export type LivingGridCellDetailParams = {
  h3Index: string;
  resolution: H3StatsResolution;
  timeRange?: LivingGridTimeRange;
  limit?: number;
  now?: Date;
};

type LivingGridStatsRow = H3StatsCounts & {
  h3Index: string;
  resolution: number;
  updatedAt?: Date | string | null;
};

type LivingGridTreeRow = H3StatsTreeRecord & {
  id?: string;
  latitude?: number;
  longitude?: number;
  h3Res6?: string | null;
  h3Res7?: string | null;
  h3Res8?: string | null;
  h3Res9?: string | null;
  createdAt?: Date | string | null;
  speciesName?: string | null;
  isPublicExactPin?: boolean | null;
  planter?: { username: string } | null;
  mediaEvidence?: { url: string }[] | null;
  localBounty?: { id: string; title: string } | null;
  _count?: { verifications: number } | null;
};

type LivingGridBountyRow = H3StatsBountyRecord & {
  id?: string;
  title?: string;
  mode?: string;
  endDate?: Date | string | null;
  totalBounty?: number;
};

type LivingGridQueryDb = {
  h3CellStats: {
    findMany(args?: unknown): Promise<readonly unknown[]>;
  };
  tree: {
    findMany(args?: unknown): Promise<readonly unknown[]>;
  };
  localBounty: {
    findMany(args?: unknown): Promise<readonly unknown[]>;
  };
};

function clampLimit(
  limit: number | undefined,
  defaultLimit: number,
  maxLimit: number,
): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return defaultLimit;
  }
  return Math.min(maxLimit, Math.max(1, Math.trunc(limit)));
}

export function clampLivingGridLimit(limit?: number): number {
  return clampLimit(
    limit,
    LIVING_GRID_DEFAULT_LIMIT,
    LIVING_GRID_MAX_LIMIT,
  );
}

export function clampLivingGridDetailLimit(limit?: number): number {
  return clampLimit(
    limit,
    LIVING_GRID_DETAIL_DEFAULT_LIMIT,
    LIVING_GRID_DETAIL_MAX_LIMIT,
  );
}

function toNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function countsFromRow(row: LivingGridStatsRow): H3StatsCounts {
  return {
    totalTrees: toNumber(row.totalTrees),
    pendingVerification: toNumber(row.pendingVerification),
    verifiedPlantings: toNumber(row.verifiedPlantings),
    survived90Days: toNumber(row.survived90Days),
    survived365Days: toNumber(row.survived365Days),
    activeBounties: toNumber(row.activeBounties),
    activeParticipants: toNumber(row.activeParticipants),
    hexAdoptions: toNumber(row.hexAdoptions),
  };
}

function zeroCounts(): H3StatsCounts {
  return { ...ZERO_COUNTS };
}

function toIsoString(
  value: Date | string | null | undefined,
  fallback: string,
): string {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : fallback;
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : fallback;
  }
  return fallback;
}

function isValidBoundingBox(
  bbox: readonly number[] | undefined,
): bbox is LivingGridBoundingBox {
  if (!bbox || bbox.length !== 4) return false;
  const [west, south, east, north] = bbox;
  if (![west, south, east, north].every((value) => Number.isFinite(value))) {
    return false;
  }
  return (
    west >= -180 &&
    west <= 180 &&
    east >= -180 &&
    east <= 180 &&
    south >= -90 &&
    north <= 90 &&
    south <= north
  );
}

function cellCenterInBoundingBox(
  h3Index: string,
  bbox: LivingGridBoundingBox,
  padDegrees = 0,
): boolean {
  const [lat, lng] = cellToLatLng(h3Index);
  const [west, south, east, north] = bbox;
  const paddedSouth = Math.max(-90, south - padDegrees);
  const paddedNorth = Math.min(90, north + padDegrees);
  if (lat < paddedSouth || lat > paddedNorth) return false;
  if (west <= east) {
    const paddedWest = Math.max(-180, west - padDegrees);
    const paddedEast = Math.min(180, east + padDegrees);
    return lng >= paddedWest && lng <= paddedEast;
  }
  // Antimeridian-wrapping viewport (e.g. west=170, east=-170).
  if (padDegrees > 0) {
    return (
      lng >= Math.max(-180, west - padDegrees) ||
      lng <= Math.min(180, east + padDegrees)
    );
  }
  return lng >= west || lng <= east;
}

function buildBboxTreeWhereClauses(
  bbox: LivingGridBoundingBox | undefined,
  padDegrees: number,
): Record<string, unknown>[] {
  if (!bbox) return [];
  const [west, south, east, north] = bbox;
  const clauses: Record<string, unknown>[] = [
    {
      latitude: {
        gte: Math.max(-90, south - padDegrees),
        lte: Math.min(90, north + padDegrees),
      },
    },
  ];
  if (west <= east) {
    clauses.push({
      longitude: {
        gte: Math.max(-180, west - padDegrees),
        lte: Math.min(180, east + padDegrees),
      },
    });
  } else {
    clauses.push({
      OR: [
        { longitude: { gte: Math.max(-180, west - padDegrees) } },
        { longitude: { lte: Math.min(180, east + padDegrees) } },
      ],
    });
  }
  return clauses;
}

function buildStatsWhere(
  resolution: H3StatsResolution,
  stage: LivingGridStageFilter,
  activeBountiesOnly: boolean,
): Record<string, unknown> {
  const where: Record<string, unknown> = { resolution };
  if (activeBountiesOnly) {
    where.activeBounties = { gt: 0 };
  }
  switch (stage) {
    case "needs_check":
      where.pendingVerification = { gt: 0 };
      break;
    case "confirmed_planting":
      where.verifiedPlantings = { gt: 0 };
      break;
    case "survived_90d":
      where.survived90Days = { gt: 0 };
      break;
    case "survived_365d":
      where.survived365Days = { gt: 0 };
      break;
    case "all":
    default:
      where.OR = [{ totalTrees: { gt: 0 } }, { activeBounties: { gt: 0 } }];
      break;
  }
  return where;
}

function cutoffForTimeRange(
  timeRange: LivingGridTimeRange,
  now: Date,
): Date | null {
  switch (timeRange) {
    case "30d":
      return new Date(now.getTime() - 30 * DAY_MS);
    case "90d":
      return new Date(now.getTime() - 90 * DAY_MS);
    case "1y":
      return new Date(now.getTime() - 365 * DAY_MS);
    case "all":
    default:
      return null;
  }
}

function collectTreeParticipants(tree: H3StatsTreeRecord): string[] {
  const participants = new Set<string>();
  if (tree.planterId) {
    participants.add(tree.planterId);
  }
  for (const verification of tree.verifications ?? []) {
    if (verification.verifierId) {
      participants.add(verification.verifierId);
    }
  }
  for (const milestone of tree.milestones ?? []) {
    for (const verification of milestone.verifications ?? []) {
      if (verification.verifierId) {
        participants.add(verification.verifierId);
      }
    }
  }
  return Array.from(participants);
}

function normalizeBounty(bounty: LivingGridBountyRow): H3StatsBountyRecord {
  return {
    h3Coverage: bounty.h3Coverage ?? [],
    h3Resolution: bounty.h3Resolution ?? null,
    centerLatitude: bounty.centerLatitude,
    centerLongitude: bounty.centerLongitude,
    radius: bounty.radius,
    boundaryGeoJson: bounty.boundaryGeoJson ?? null,
  };
}

function getCoverageCells(bounty: H3StatsBountyRecord): string[] {
  if (
    (bounty.h3Resolution !== 6 &&
      bounty.h3Resolution !== 7 &&
      bounty.h3Resolution !== 8) ||
    bounty.h3Coverage.length === 0
  ) {
    return [];
  }
  return bounty.h3Coverage.filter(
    (cell) =>
      typeof cell === "string" &&
      isValidCell(cell) &&
      getResolution(cell) === bounty.h3Resolution,
  );
}

async function loadActiveBounties(
  db: LivingGridQueryDb,
  now: Date,
): Promise<LivingGridBountyRow[]> {
  const rows = (await db.localBounty.findMany({
    where: {
      paymentId: { not: null },
      startDate: { lte: now },
      endDate: { gte: now },
    },
    select: {
      id: true,
      title: true,
      mode: true,
      endDate: true,
      totalBounty: true,
      h3Coverage: true,
      h3Resolution: true,
      centerLatitude: true,
      centerLongitude: true,
      radius: true,
      boundaryGeoJson: true,
    },
    take: ACTIVE_BOUNTY_SCAN_LIMIT,
  })) as LivingGridBountyRow[];
  return rows.map((row) => ({
    ...row,
    h3Coverage: row.h3Coverage ?? [],
    h3Resolution: row.h3Resolution ?? null,
    boundaryGeoJson: row.boundaryGeoJson ?? null,
  }));
}

type AggregatedCell = {
  counts: H3StatsCounts;
  participants: Set<string>;
};

function getOrCreateCell(
  cells: Map<string, AggregatedCell>,
  h3Index: string,
): AggregatedCell {
  const existing = cells.get(h3Index);
  if (existing) return existing;
  const created: AggregatedCell = {
    counts: zeroCounts(),
    participants: new Set<string>(),
  };
  cells.set(h3Index, created);
  return created;
}

async function aggregateTimeRangeCells(
  db: LivingGridQueryDb,
  resolution: H3StatsResolution,
  cutoff: Date,
  now: Date,
  options: { bbox?: LivingGridBoundingBox } = {},
): Promise<{
  cells: Map<string, AggregatedCell>;
  bounties: LivingGridBountyRow[];
}> {
  const bbox = options.bbox;
  const treeWhere: Record<string, unknown> = {
    archivedAt: null,
    createdAt: { gte: cutoff },
    OR: buildPublicListingOrFilter(),
  };
  const bboxClauses = buildBboxTreeWhereClauses(bbox, BBOX_TREE_PAD_DEGREES);
  if (bboxClauses.length > 0) {
    treeWhere.AND = bboxClauses;
  }

  const [treeRowsRaw, bountyRows] = await Promise.all([
    db.tree.findMany({
      where: treeWhere,
      orderBy: { createdAt: "desc" },
      take: TIME_RANGE_TREE_SCAN_LIMIT,
      select: {
        planterId: true,
        status: true,
        isAuthentic: true,
        latitude: true,
        longitude: true,
        h3Res6: true,
        h3Res7: true,
        h3Res8: true,
        h3Res9: true,
        milestones: {
          select: {
            stage: true,
            status: true,
            verifications: { select: { verifierId: true } },
          },
        },
        verifications: { select: { verifierId: true } },
      },
    }),
    loadActiveBounties(db, now),
  ]);

  const treeRows = treeRowsRaw as LivingGridTreeRow[];
  const cells = new Map<string, AggregatedCell>();

  for (const tree of treeRows) {
    const target = resolveCellsForTree(tree).find(
      (candidate) => candidate.resolution === resolution,
    );
    if (!target) continue;
    const classification = classifyTreeForH3Stats(tree);
    const participants = collectTreeParticipants(tree);
    const entry = getOrCreateCell(cells, target.h3Index);
    entry.counts.totalTrees += 1;
    if (classification.isPendingVerification) {
      entry.counts.pendingVerification += 1;
    }
    if (classification.isVerifiedPlanting) {
      entry.counts.verifiedPlantings += 1;
    }
    if (classification.isSurvived90Days) {
      entry.counts.survived90Days += 1;
    }
    if (classification.isSurvived365Days) {
      entry.counts.survived365Days += 1;
    }
    for (const participantId of participants) {
      entry.participants.add(participantId);
    }
  }

  const knownCellKeys = Array.from(cells.keys());
  for (const bountyRow of bountyRows) {
    const bounty = normalizeBounty(bountyRow);
    const candidateCells = new Set<string>();
    for (const target of resolveCellsForBounty(
      bounty,
      resolution === 9 ? knownCellKeys : [],
    )) {
      if (target.resolution !== resolution) continue;
      if (
        bbox &&
        !cellCenterInBoundingBox(
          target.h3Index,
          bbox,
          BBOX_CELL_PAD_DEGREES,
        )
      ) {
        continue;
      }
      candidateCells.add(target.h3Index);
    }
    for (const h3Index of knownCellKeys) {
      if (
        bbox &&
        !cellCenterInBoundingBox(h3Index, bbox, BBOX_CELL_PAD_DEGREES)
      ) {
        continue;
      }
      candidateCells.add(h3Index);
    }
    if (resolution === 9) {
      // Res-9 privacy cells below a coarser coverage bounty cannot be
      // enumerated by resolveCellsForBounty alone; expand coverage children.
      for (const coverageCell of getCoverageCells(bounty)) {
        if (
          bbox &&
          !cellCenterInBoundingBox(
            coverageCell,
            bbox,
            BBOX_CELL_PAD_DEGREES,
          )
        ) {
          continue;
        }
        for (const child of cellToChildren(coverageCell, 9)) {
          if (
            bbox &&
            !cellCenterInBoundingBox(child, bbox, BBOX_CELL_PAD_DEGREES)
          ) {
            continue;
          }
          candidateCells.add(child);
        }
      }
    }
    for (const h3Index of candidateCells) {
      if (!isValidCell(h3Index) || getResolution(h3Index) !== resolution) {
        continue;
      }
      if (doesBountyCoverCell(bounty, { h3Index, resolution })) {
        getOrCreateCell(cells, h3Index).counts.activeBounties += 1;
      }
    }
  }

  for (const entry of cells.values()) {
    entry.counts.activeParticipants = entry.participants.size;
  }

  return { cells, bounties: bountyRows };
}

function buildCellItem(params: {
  h3Index: string;
  resolution: H3StatsResolution;
  counts: H3StatsCounts;
  updatedAt: string;
}): LivingGridCellItem {
  const { h3Index, resolution, counts, updatedAt } = params;
  return {
    h3Index,
    resolution,
    zoneCode: formatH3ZoneCode(h3Index),
    state: deriveLivingGridCellState(counts),
    hasActiveBounty: counts.activeBounties > 0,
    totalTrees: counts.totalTrees,
    pendingVerification: counts.pendingVerification,
    verifiedPlantings: counts.verifiedPlantings,
    survived90Days: counts.survived90Days,
    survived365Days: counts.survived365Days,
    activeBounties: counts.activeBounties,
    activeParticipants: counts.activeParticipants,
    updatedAt,
  };
}

export async function queryLivingGridCells(
  db: LivingGridQueryDb,
  params: LivingGridCellsQueryParams,
): Promise<LivingGridCellsResult> {
  const {
    resolution,
    stage = "all",
    activeBountiesOnly = false,
    timeRange = "all",
    now = new Date(),
  } = params;
  const limit = clampLivingGridLimit(params.limit);
  const bbox = isValidBoundingBox(params.bbox) ? params.bbox : undefined;
  const items: LivingGridCellItem[] = [];

  if (timeRange === "all") {
    const take = bbox ? Math.min(2000, limit * 8) : limit + 1;
    const rows = (await db.h3CellStats.findMany({
      where: buildStatsWhere(resolution, stage, activeBountiesOnly),
      orderBy: { totalTrees: "desc" },
      take,
    })) as LivingGridStatsRow[];

    for (const row of rows) {
      if (typeof row.resolution === "number" && row.resolution !== resolution) {
        continue;
      }
      if (
        typeof row.h3Index !== "string" ||
        !isValidCell(row.h3Index) ||
        getResolution(row.h3Index) !== resolution
      ) {
        continue;
      }
      const counts = countsFromRow(row);
      if (activeBountiesOnly && counts.activeBounties <= 0) continue;
      if (!doesCellMatchStageFilter(counts, stage)) continue;
      if (bbox && !cellCenterInBoundingBox(row.h3Index, bbox)) continue;
      items.push(
        buildCellItem({
          h3Index: row.h3Index,
          resolution,
          counts,
          updatedAt: toIsoString(row.updatedAt, now.toISOString()),
        }),
      );
    }
  } else {
    const cutoff = cutoffForTimeRange(timeRange, now);
    if (cutoff) {
      const { cells } = await aggregateTimeRangeCells(
        db,
        resolution,
        cutoff,
        now,
        { bbox },
      );
      for (const [h3Index, entry] of cells) {
        if (!isValidCell(h3Index) || getResolution(h3Index) !== resolution) {
          continue;
        }
        const counts = entry.counts;
        if (activeBountiesOnly && counts.activeBounties <= 0) continue;
        if (!doesCellMatchStageFilter(counts, stage)) continue;
        if (bbox && !cellCenterInBoundingBox(h3Index, bbox)) continue;
        items.push(
          buildCellItem({
            h3Index,
            resolution,
            counts,
            updatedAt: now.toISOString(),
          }),
        );
      }
    }
  }

  items.sort(
    (a, b) =>
      b.totalTrees - a.totalTrees ||
      b.activeBounties - a.activeBounties ||
      a.h3Index.localeCompare(b.h3Index),
  );
  const totalMatching = items.length;
  const cells = items.slice(0, limit);
  return {
    resolution,
    cells,
    totalMatching,
    truncated: totalMatching > cells.length,
  };
}

const DETAIL_TREE_BASE_SELECT = {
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

const DETAIL_TREE_TIME_RANGE_SELECT = {
  ...DETAIL_TREE_BASE_SELECT,
  planterId: true,
  verifications: { select: { verifierId: true } },
  milestones: {
    orderBy: { createdAt: "asc" },
    select: {
      stage: true,
      status: true,
      legacyGrandfathered: true,
      verifications: { select: { verifierId: true } },
    },
  },
} as const;

export async function queryLivingGridCellDetail(
  db: LivingGridQueryDb,
  params: LivingGridCellDetailParams,
): Promise<LivingGridCellDetail | null> {
  const { h3Index, resolution } = params;
  if (
    typeof h3Index !== "string" ||
    !isValidCell(h3Index) ||
    getResolution(h3Index) !== resolution
  ) {
    return null;
  }
  const now = params.now ?? new Date();
  const timeRange = params.timeRange ?? "all";
  const limit = clampLivingGridDetailLimit(params.limit);
  const cutoff = cutoffForTimeRange(timeRange, now);

  let counts: H3StatsCounts = zeroCounts();
  let updatedAt = now.toISOString();
  let activeBountyRows: LivingGridBountyRow[] = [];
  let treeRows: LivingGridTreeRow[] = [];

  const bounties = await loadActiveBounties(db, now);
  activeBountyRows = bounties.filter((bounty) =>
    doesBountyCoverCell(normalizeBounty(bounty), { h3Index, resolution }),
  );

  const h3Field = `h3Res${resolution}` as const;

  if (timeRange === "all" || !cutoff) {
    const rows = (await db.h3CellStats.findMany({
      where: { h3Index, resolution },
      take: 1,
    })) as LivingGridStatsRow[];
    const row = rows.find(
      (candidate) =>
        candidate.h3Index === h3Index && candidate.resolution === resolution,
    );
    if (row) {
      counts = countsFromRow(row);
      updatedAt = toIsoString(row.updatedAt, updatedAt);
    }
    treeRows = (await db.tree.findMany({
      where: {
        archivedAt: null,
        [h3Field]: h3Index,
        OR: buildPublicListingOrFilter(),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: DETAIL_TREE_BASE_SELECT,
    })) as LivingGridTreeRow[];
  } else {
    const cellRows = (await db.tree.findMany({
      where: {
        archivedAt: null,
        [h3Field]: h3Index,
        createdAt: { gte: cutoff },
        OR: buildPublicListingOrFilter(),
      },
      orderBy: { createdAt: "desc" },
      take: Math.max(limit, CELL_DETAIL_TREE_SCAN_LIMIT),
      select: DETAIL_TREE_TIME_RANGE_SELECT,
    })) as LivingGridTreeRow[];

    const cellCounts = zeroCounts();
    const participants = new Set<string>();
    for (const tree of cellRows) {
      cellCounts.totalTrees += 1;
      const status = typeof tree.status === "string" ? tree.status : "PLANTED";
      const isAuthentic = tree.isAuthentic === true;
      const classification = classifyTreeForH3Stats({
        status,
        isAuthentic,
        milestones: tree.milestones ?? [],
      });
      if (classification.isPendingVerification) {
        cellCounts.pendingVerification += 1;
      }
      if (classification.isVerifiedPlanting) {
        cellCounts.verifiedPlantings += 1;
      }
      if (classification.isSurvived90Days) {
        cellCounts.survived90Days += 1;
      }
      if (classification.isSurvived365Days) {
        cellCounts.survived365Days += 1;
      }
      for (const participantId of collectTreeParticipants(tree)) {
        participants.add(participantId);
      }
    }
    cellCounts.activeParticipants = participants.size;
    cellCounts.activeBounties = activeBountyRows.length;
    counts = cellCounts;
    updatedAt = now.toISOString();
    treeRows = cellRows.slice(0, limit);
  }

  // If stats have not been materialized yet for a bounty-covered cell, keep
  // the response honest and render it as sponsored instead of uncovered.
  if (counts.activeBounties === 0 && activeBountyRows.length > 0) {
    counts = { ...counts, activeBounties: activeBountyRows.length };
  }

  const trees: LivingGridCellTreeItem[] = [];
  for (const row of treeRows) {
    if (typeof row.id !== "string") continue;
    const location = tryGetPublicLocation({
      latitude: row.latitude as number,
      longitude: row.longitude as number,
      h3Res9: row.h3Res9,
      isPublicExactPin: row.isPublicExactPin,
    });
    if (!location) continue;
    trees.push({
      id: row.id,
      latitude: location.latitude,
      longitude: location.longitude,
      h3Res9: location.h3Res9,
      zoneCode: location.zoneCode,
      isPublicExactPin: location.isPublicExactPin,
      status: typeof row.status === "string" ? row.status : "PLANTED",
      isAuthentic: row.isAuthentic === true,
      createdAt: toIsoString(row.createdAt, now.toISOString()),
      speciesName: row.speciesName ?? null,
      planter: { username: row.planter?.username ?? "unknown" },
      thumbnailUrl: row.mediaEvidence?.[0]?.url ?? null,
      verificationCount: row._count?.verifications ?? 0,
      verificationBadge: deriveTreeVerificationBadge(
        typeof row.status === "string" ? row.status : "PLANTED",
        row.milestones ?? [],
        row.isAuthentic === true,
      ),
      localBounty: row.localBounty
        ? { id: row.localBounty.id, title: row.localBounty.title }
        : null,
    });
  }

  const activeBounties: LivingGridActiveBounty[] = activeBountyRows.map(
    (bounty) => ({
      id: typeof bounty.id === "string" ? bounty.id : "",
      title: typeof bounty.title === "string" ? bounty.title : "",
      mode: typeof bounty.mode === "string" ? bounty.mode : "QUICK_PLANTING",
      endDate: toIsoString(bounty.endDate, now.toISOString()),
      totalBounty: toNumber(bounty.totalBounty),
    }),
  );

  return {
    h3Index,
    resolution,
    zoneCode: formatH3ZoneCode(h3Index),
    state: deriveLivingGridCellState(counts),
    hasActiveBounty: counts.activeBounties > 0 || activeBounties.length > 0,
    updatedAt,
    counts,
    activeBounties,
    trees,
  };
}
