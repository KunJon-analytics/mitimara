import { cellToLatLng, cellToParent, getResolution, isValidCell } from "h3-js";

import { isPointWithinBountyBoundary } from "./boundary";
import {
  H3_STATS_RESOLUTIONS,
  getCellBoundaryRingGeoJson,
  indexTreeLocation,
  type TreeH3Indexes,
} from "./h3";

export type H3StatsResolution = 6 | 7 | 8 | 9;

export type H3CellTarget = {
  h3Index: string;
  resolution: H3StatsResolution;
};

export type H3TreeMilestoneRecord = {
  stage: string;
  status: string;
  verifications?: readonly Readonly<{ verifierId: string }>[];
};

export type H3TreeCellInput = {
  h3Res6?: string | null;
  h3Res7?: string | null;
  h3Res8?: string | null;
  h3Res9?: string | null;
  latitude?: number;
  longitude?: number;
};

export type H3StatsTreeRecord = H3TreeCellInput & {
  planterId: string;
  status: string;
  isAuthentic: boolean;
  milestones?: readonly H3TreeMilestoneRecord[];
  verifications?: readonly Readonly<{ verifierId: string }>[];
};

export type H3TreeClassification = {
  isPendingVerification: boolean;
  isVerifiedPlanting: boolean;
  isSurvived90Days: boolean;
  isSurvived365Days: boolean;
};

export type H3StatsCounts = {
  totalTrees: number;
  pendingVerification: number;
  verifiedPlantings: number;
  survived90Days: number;
  survived365Days: number;
  activeBounties: number;
  activeParticipants: number;
  hexAdoptions: number;
};

export type H3CellStatsCounts = H3StatsCounts;

export type H3CoverageBountyRecord = {
  h3Coverage: readonly string[];
  h3Resolution: number | null;
};

export type H3StatsBountyRecord = H3CoverageBountyRecord & {
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  boundaryGeoJson?: unknown | null;
};

export type H3CellStatsRow = H3StatsCounts & {
  h3Index: string;
  resolution: number;
};

export type H3StatsDb = Readonly<{
  tree: Readonly<{
    findMany(args?: unknown): Promise<readonly H3StatsTreeRecord[]>;
  }>;
  localBounty: Readonly<{
    findMany(args?: unknown): Promise<readonly H3StatsBountyRecord[]>;
  }>;
  h3CellStats: Readonly<{
    findMany(args?: unknown): Promise<readonly H3CellStatsRow[]>;
    upsert(args: unknown): Promise<unknown>;
    deleteMany(args: unknown): Promise<{ count: number }>;
  }>;
  hexAdoption?: Readonly<{
    findMany(
      args?: unknown,
    ): Promise<readonly Readonly<{ h3Res8: string }>[]>;
  }>;
}>;

export type H3StatsDiffKind = "missing" | "mismatched" | "stale";

export type H3StatsDiff = {
  h3Index: string;
  resolution: H3StatsResolution;
  kind: H3StatsDiffKind;
  expected: H3StatsCounts | null;
  actual: H3StatsCounts | null;
};

export type H3StatsReconcileResult = {
  mode: "dry-run" | "apply";
  expectedCells: number;
  existingCells: number;
  matched: number;
  mismatched: number;
  missing: number;
  stale: number;
  created: number;
  updated: number;
  deleted: number;
  diffs: H3StatsDiff[];
};

const PENDING_TREE_STATUSES: ReadonlySet<string> = new Set([
  "PLANTED",
  "LISTED",
  "VERIFYING",
]);

const PENDING_MILESTONE_STATUSES: ReadonlySet<string> = new Set([
  "OPEN_LOCAL",
  "OPEN_JURY",
  "AI_SCREENING",
  "AI_PENDING_RETRY",
]);

const LEGACY_AUTHENTIC_STATUSES: ReadonlySet<string> = new Set([
  "VERIFIED",
  "PLANTERS_PAID",
  "VERIFIERS_PAID",
  "ESTABLISHED",
  "MATURED",
]);

const ZERO_COUNTS: H3StatsCounts = {
  totalTrees: 0,
  pendingVerification: 0,
  verifiedPlantings: 0,
  survived90Days: 0,
  survived365Days: 0,
  activeBounties: 0,
  activeParticipants: 0,
  hexAdoptions: 0,
};

function isStatsResolution(value: unknown): value is H3StatsResolution {
  return value === 6 || value === 7 || value === 8 || value === 9;
}

function isCoverageResolution(value: unknown): value is 6 | 7 | 8 {
  return value === 6 || value === 7 || value === 8;
}

function cellKey(resolution: number, h3Index: string): string {
  return `${resolution}:${h3Index}`;
}

function isCellAtResolution(
  cell: string | null | undefined,
  resolution: H3StatsResolution,
): cell is string {
  return (
    typeof cell === "string" &&
    isValidCell(cell) &&
    getResolution(cell) === resolution
  );
}

export function classifyTreeForH3Stats(
  tree: Pick<H3StatsTreeRecord, "status" | "isAuthentic" | "milestones">,
): H3TreeClassification {
  const milestones = tree.milestones ?? [];
  const isPendingVerification =
    PENDING_TREE_STATUSES.has(tree.status) ||
    milestones.some((milestone) =>
      PENDING_MILESTONE_STATUSES.has(milestone.status),
    );

  const hasVerifiedMilestone = (stage: "PLANTING" | "SURVIVAL_90D" | "SURVIVAL_365D") =>
    milestones.some(
      (milestone) =>
        milestone.stage === stage &&
        milestone.status === "VERIFIED_AUTHENTIC",
    );

  const isVerifiedPlanting =
    hasVerifiedMilestone("PLANTING") ||
    (milestones.length === 0 &&
      tree.isAuthentic === true &&
      LEGACY_AUTHENTIC_STATUSES.has(tree.status));

  return {
    isPendingVerification,
    isVerifiedPlanting,
    isSurvived90Days: hasVerifiedMilestone("SURVIVAL_90D"),
    isSurvived365Days: hasVerifiedMilestone("SURVIVAL_365D"),
  };
}

export function resolveCellsForTree(tree: H3TreeCellInput): H3CellTarget[] {
  const stored: Record<H3StatsResolution, string | null | undefined> = {
    6: tree.h3Res6,
    7: tree.h3Res7,
    8: tree.h3Res8,
    9: tree.h3Res9,
  };

  let computed: TreeH3Indexes | null = null;
  const latitude = tree.latitude;
  const longitude = tree.longitude;
  if (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  ) {
    try {
      computed = indexTreeLocation(latitude, longitude);
    } catch {
      computed = null;
    }
  }

  const targets: H3CellTarget[] = [];
  for (const resolution of H3_STATS_RESOLUTIONS) {
    if (computed) {
      const field = `h3Res${resolution}` as keyof TreeH3Indexes;
      const cell = computed[field];
      if (isCellAtResolution(cell, resolution)) {
        targets.push({ h3Index: cell, resolution });
      }
      continue;
    }
    const existing = stored[resolution];
    if (isCellAtResolution(existing, resolution)) {
      targets.push({ h3Index: existing, resolution });
    }
  }
  return targets;
}

function getValidCoverageCells(
  bounty: H3CoverageBountyRecord,
): Set<string> {
  const coverage = new Set<string>();
  if (
    !isCoverageResolution(bounty.h3Resolution) ||
    bounty.h3Coverage.length === 0
  ) {
    return coverage;
  }
  for (const cell of bounty.h3Coverage) {
    if (isCellAtResolution(cell, bounty.h3Resolution)) {
      coverage.add(cell);
    }
  }
  return coverage;
}

function getValidRes9Cells(cells: readonly string[] | undefined): string[] {
  if (!cells || cells.length === 0) {
    return [];
  }
  const seen = new Set<string>();
  for (const cell of cells) {
    if (isCellAtResolution(cell, 9)) {
      seen.add(cell);
    }
  }
  return Array.from(seen);
}

export function resolveCellsForBounty(
  bounty: H3CoverageBountyRecord,
  existingRes9Cells: readonly string[] = [],
): H3CellTarget[] {
  const targets: H3CellTarget[] = [];
  const seen = new Set<string>();
  const push = (h3Index: string, resolution: H3StatsResolution): void => {
    const key = cellKey(resolution, h3Index);
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    targets.push({ h3Index, resolution });
  };

  const validRes9 = getValidRes9Cells(existingRes9Cells);
  if (
    isCoverageResolution(bounty.h3Resolution) &&
    bounty.h3Coverage.length > 0
  ) {
    const coverage = getValidCoverageCells(bounty);
    if (coverage.size > 0) {
      const coverageResolution = bounty.h3Resolution;
      for (const cell of coverage) {
        push(cell, coverageResolution);
        for (
          let resolution = 6;
          resolution < coverageResolution;
          resolution += 1
        ) {
          push(
            cellToParent(cell, resolution),
            resolution as H3StatsResolution,
          );
        }
      }
      for (const cell of validRes9) {
        if (coverage.has(cellToParent(cell, coverageResolution))) {
          push(cell, 9);
        }
      }
      return targets;
    }
  }

  // Large-radius / no-coverage bounties cannot enumerate their coverage.
  // Refresh the known Res-9 cells and their parent aggregation cells.
  for (const cell of validRes9) {
    push(cell, 9);
    for (const resolution of [6, 7, 8] as const) {
      push(cellToParent(cell, resolution), resolution);
    }
  }
  return targets;
}

export function doesBountyCoverCell(
  bounty: H3StatsBountyRecord,
  target: H3CellTarget,
): boolean {
  if (
    !isValidCell(target.h3Index) ||
    getResolution(target.h3Index) !== target.resolution
  ) {
    return false;
  }

  if (
    isCoverageResolution(bounty.h3Resolution) &&
    bounty.h3Coverage.length > 0
  ) {
    const coverage = getValidCoverageCells(bounty);
    if (coverage.size > 0) {
      const coverageResolution = bounty.h3Resolution;
      if (target.resolution === coverageResolution) {
        return coverage.has(target.h3Index);
      }
      if (target.resolution > coverageResolution) {
        return coverage.has(
          cellToParent(target.h3Index, coverageResolution),
        );
      }
      for (const cell of coverage) {
        if (cellToParent(cell, target.resolution) === target.h3Index) {
          return true;
        }
      }
      return false;
    }
  }

  const boundaryParams = {
    centerLatitude: bounty.centerLatitude,
    centerLongitude: bounty.centerLongitude,
    radius: bounty.radius,
    boundaryGeoJson: bounty.boundaryGeoJson ?? null,
  };
  const [centerLatitude, centerLongitude] = cellToLatLng(target.h3Index);
  if (
    isPointWithinBountyBoundary({
      lat: centerLatitude,
      lng: centerLongitude,
      ...boundaryParams,
    }).withinBoundary
  ) {
    return true;
  }
  const boundaryRing = getCellBoundaryRingGeoJson(target.h3Index);
  for (const [vertexLongitude, vertexLatitude] of boundaryRing) {
    if (
      isPointWithinBountyBoundary({
        lat: vertexLatitude,
        lng: vertexLongitude,
        ...boundaryParams,
      }).withinBoundary
    ) {
      return true;
    }
  }
  return false;
}

function normalizeTargets(
  targets: readonly H3CellTarget[],
): H3CellTarget[] {
  const deduped = new Map<string, H3CellTarget>();
  for (const target of targets) {
    if (!isStatsResolution(target.resolution)) {
      continue;
    }
    if (
      !isValidCell(target.h3Index) ||
      getResolution(target.h3Index) !== target.resolution
    ) {
      continue;
    }
    const key = cellKey(target.resolution, target.h3Index);
    if (!deduped.has(key)) {
      deduped.set(key, {
        h3Index: target.h3Index,
        resolution: target.resolution,
      });
    }
  }
  return Array.from(deduped.values());
}

function collectParticipantIds(tree: H3StatsTreeRecord): string[] {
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

type EnrichedTree = {
  classification: H3TreeClassification;
  participantIds: readonly string[];
};

function enrichTree(tree: H3StatsTreeRecord): EnrichedTree {
  return {
    classification: classifyTreeForH3Stats(tree),
    participantIds: collectParticipantIds(tree),
  };
}

function countHexAdoptionsForTarget(
  activeHexAdoptionCells: readonly string[],
  target: H3CellTarget,
): number {
  if (target.resolution === 9) {
    return 0;
  }
  let count = 0;
  for (const cell of activeHexAdoptionCells) {
    const matches =
      target.resolution === 8
        ? cell === target.h3Index
        : cellToParent(cell, target.resolution) === target.h3Index;
    if (matches) {
      count += 1;
    }
  }
  return count;
}

function summarizeCell(
  trees: readonly EnrichedTree[],
  bounties: readonly H3StatsBountyRecord[],
  target: H3CellTarget,
  activeHexAdoptionCells: readonly string[] = [],
): H3StatsCounts {
  const participants = new Set<string>();
  let totalTrees = 0;
  let pendingVerification = 0;
  let verifiedPlantings = 0;
  let survived90Days = 0;
  let survived365Days = 0;

  for (const tree of trees) {
    totalTrees += 1;
    if (tree.classification.isPendingVerification) {
      pendingVerification += 1;
    }
    if (tree.classification.isVerifiedPlanting) {
      verifiedPlantings += 1;
    }
    if (tree.classification.isSurvived90Days) {
      survived90Days += 1;
    }
    if (tree.classification.isSurvived365Days) {
      survived365Days += 1;
    }
    for (const participantId of tree.participantIds) {
      participants.add(participantId);
    }
  }

  let activeBounties = 0;
  for (const bounty of bounties) {
    if (doesBountyCoverCell(bounty, target)) {
      activeBounties += 1;
    }
  }

  return {
    totalTrees,
    pendingVerification,
    verifiedPlantings,
    survived90Days,
    survived365Days,
    activeBounties,
    activeParticipants: participants.size,
    hexAdoptions: countHexAdoptionsForTarget(activeHexAdoptionCells, target),
  };
}

function countsAreZero(counts: H3StatsCounts): boolean {
  return (
    counts.totalTrees === 0 &&
    counts.pendingVerification === 0 &&
    counts.verifiedPlantings === 0 &&
    counts.survived90Days === 0 &&
    counts.survived365Days === 0 &&
    counts.activeBounties === 0 &&
    counts.activeParticipants === 0 &&
    counts.hexAdoptions === 0
  );
}

function countsEqual(a: H3StatsCounts, b: H3StatsCounts): boolean {
  return (
    a.totalTrees === b.totalTrees &&
    a.pendingVerification === b.pendingVerification &&
    a.verifiedPlantings === b.verifiedPlantings &&
    a.survived90Days === b.survived90Days &&
    a.survived365Days === b.survived365Days &&
    a.activeBounties === b.activeBounties &&
    a.activeParticipants === b.activeParticipants &&
    a.hexAdoptions === b.hexAdoptions
  );
}

function countsFromRow(row: H3StatsCounts): H3StatsCounts {
  return {
    totalTrees: row.totalTrees,
    pendingVerification: row.pendingVerification,
    verifiedPlantings: row.verifiedPlantings,
    survived90Days: row.survived90Days,
    survived365Days: row.survived365Days,
    activeBounties: row.activeBounties,
    activeParticipants: row.activeParticipants,
    hexAdoptions: row.hexAdoptions ?? 0,
  };
}

async function loadActiveHexAdoptionCells(
  db: H3StatsDb,
): Promise<string[]> {
  if (!db.hexAdoption) {
    return [];
  }
  const rows = await db.hexAdoption.findMany({
    where: { status: "ACTIVE", badgeActive: true },
    select: { h3Res8: true },
  });
  const cells: string[] = [];
  for (const row of rows) {
    if (isCellAtResolution(row.h3Res8, 8)) {
      cells.push(row.h3Res8);
    }
  }
  return cells;
}

async function loadActiveBounties(
  db: H3StatsDb,
  now: Date,
): Promise<H3StatsBountyRecord[]> {
  const bounties = await db.localBounty.findMany({
    where: {
      paymentId: { not: null },
      startDate: { lte: now },
      endDate: { gte: now },
    },
    select: {
      id: true,
      h3Coverage: true,
      h3Resolution: true,
      centerLatitude: true,
      centerLongitude: true,
      radius: true,
      boundaryGeoJson: true,
    },
  });
  return bounties.map((bounty) => ({
    h3Coverage: bounty.h3Coverage ?? [],
    h3Resolution: bounty.h3Resolution ?? null,
    centerLatitude: bounty.centerLatitude,
    centerLongitude: bounty.centerLongitude,
    radius: bounty.radius,
    boundaryGeoJson: bounty.boundaryGeoJson ?? null,
  }));
}

async function upsertCellStats(
  db: H3StatsDb,
  target: H3CellTarget,
  counts: H3StatsCounts,
): Promise<void> {
  const payload = {
    h3Index: target.h3Index,
    resolution: target.resolution,
    ...counts,
  };
  await db.h3CellStats.upsert({
    where: {
      h3Index_resolution: {
        h3Index: target.h3Index,
        resolution: target.resolution,
      },
    },
    create: payload,
    update: { ...counts },
  });
}

export async function recomputeH3CellStats(
  db: H3StatsDb,
  targets: readonly H3CellTarget[],
  now: Date = new Date(),
): Promise<{ upserted: number; deleted: number }> {
  const deduped = normalizeTargets(targets);
  const [activeBounties, activeHexAdoptionCells] = await Promise.all([
    loadActiveBounties(db, now),
    loadActiveHexAdoptionCells(db),
  ]);
  let upserted = 0;
  let deleted = 0;

  for (const target of deduped) {
    const field = `h3Res${target.resolution}` as const;
    const trees = await db.tree.findMany({
      where: {
        archivedAt: null,
        OR: [{ [field]: target.h3Index }, { [field]: null }],
      },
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
    });
    const matchedTrees = trees.filter((tree) =>
      resolveCellsForTree(tree).some(
        (candidate) =>
          candidate.h3Index === target.h3Index &&
          candidate.resolution === target.resolution,
      ),
    );
    const counts = summarizeCell(
      matchedTrees.map(enrichTree),
      activeBounties,
      target,
      activeHexAdoptionCells,
    );
    if (countsAreZero(counts)) {
      const result = await db.h3CellStats.deleteMany({
        where: {
          h3Index: target.h3Index,
          resolution: target.resolution,
        },
      });
      deleted += result.count;
    } else {
      await upsertCellStats(db, target, counts);
      upserted += 1;
    }
  }

  return { upserted, deleted };
}

export async function reconcileAllH3CellStats(
  db: H3StatsDb,
  options: { apply: boolean; now?: Date },
): Promise<H3StatsReconcileResult> {
  const now = options.now ?? new Date();

  const [trees, activeBounties, existingRows, activeHexAdoptionCells] =
    await Promise.all([
    db.tree.findMany({
      where: { archivedAt: null },
      select: {
        planterId: true,
        status: true,
        isAuthentic: true,
        h3Res6: true,
        h3Res7: true,
        h3Res8: true,
        h3Res9: true,
        latitude: true,
        longitude: true,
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
    db.h3CellStats.findMany({}),
    loadActiveHexAdoptionCells(db),
  ]);

  const existingByKey = new Map<string, H3CellStatsRow>();
  const existingRes9Cells: string[] = [];
  for (const row of existingRows) {
    if (!isStatsResolution(row.resolution)) {
      continue;
    }
    if (!isCellAtResolution(row.h3Index, row.resolution)) {
      continue;
    }
    existingByKey.set(cellKey(row.resolution, row.h3Index), row);
    if (row.resolution === 9) {
      existingRes9Cells.push(row.h3Index);
    }
  }

  const candidateTargets = new Map<string, H3CellTarget>();
  const addTarget = (target: H3CellTarget): void => {
    if (!isStatsResolution(target.resolution)) {
      return;
    }
    if (
      !isCellAtResolution(target.h3Index, target.resolution)
    ) {
      return;
    }
    const key = cellKey(target.resolution, target.h3Index);
    if (!candidateTargets.has(key)) {
      candidateTargets.set(key, {
        h3Index: target.h3Index,
        resolution: target.resolution,
      });
    }
  };

  const treeBuckets = new Map<string, EnrichedTree[]>();
  for (const tree of trees) {
    const enriched = enrichTree(tree);
    for (const target of resolveCellsForTree(tree)) {
      addTarget(target);
      const key = cellKey(target.resolution, target.h3Index);
      const bucket = treeBuckets.get(key);
      if (bucket) {
        bucket.push(enriched);
      } else {
        treeBuckets.set(key, [enriched]);
      }
    }
  }

  for (const row of existingByKey.values()) {
    addTarget({
      h3Index: row.h3Index,
      resolution: row.resolution as H3StatsResolution,
    });
  }

  for (const bounty of activeBounties) {
    for (const target of resolveCellsForBounty(bounty, existingRes9Cells)) {
      addTarget(target);
    }
  }

  for (const cell of activeHexAdoptionCells) {
    addTarget({ h3Index: cell, resolution: 8 });
    addTarget({ h3Index: cellToParent(cell, 7), resolution: 7 });
    addTarget({ h3Index: cellToParent(cell, 6), resolution: 6 });
  }

  const expectedByKey = new Map<string, H3StatsCounts>();
  const expectedTargets = new Map<string, H3CellTarget>();
  for (const [key, target] of candidateTargets) {
    const counts = summarizeCell(
      treeBuckets.get(key) ?? [],
      activeBounties,
      target,
      activeHexAdoptionCells,
    );
    if (!countsAreZero(counts)) {
      expectedByKey.set(key, counts);
      expectedTargets.set(key, target);
    }
  }

  let matched = 0;
  let mismatched = 0;
  let missing = 0;
  let stale = 0;
  let created = 0;
  let updated = 0;
  let deleted = 0;
  const diffs: H3StatsDiff[] = [];
  const toApply: Array<{
    target: H3CellTarget;
    counts: H3StatsCounts;
  }> = [];
  const toDelete: H3CellTarget[] = [];

  for (const [key, expected] of expectedByKey) {
    const target = expectedTargets.get(key)!;
    const existing = existingByKey.get(key);
    if (!existing) {
      missing += 1;
      diffs.push({
        h3Index: target.h3Index,
        resolution: target.resolution,
        kind: "missing",
        expected,
        actual: null,
      });
      toApply.push({ target, counts: expected });
      continue;
    }
    const actual = countsFromRow(existing);
    if (countsEqual(expected, actual)) {
      matched += 1;
      continue;
    }
    mismatched += 1;
    diffs.push({
      h3Index: target.h3Index,
      resolution: target.resolution,
      kind: "mismatched",
      expected,
      actual,
    });
    toApply.push({ target, counts: expected });
  }

  for (const [key, existing] of existingByKey) {
    if (expectedByKey.has(key)) {
      continue;
    }
    const target: H3CellTarget = {
      h3Index: existing.h3Index,
      resolution: existing.resolution as H3StatsResolution,
    };
    stale += 1;
    diffs.push({
      h3Index: target.h3Index,
      resolution: target.resolution,
      kind: "stale",
      expected: null,
      actual: countsFromRow(existing),
    });
    toDelete.push(target);
  }

  diffs.sort((a, b) =>
    a.resolution === b.resolution
      ? a.h3Index.localeCompare(b.h3Index)
      : a.resolution - b.resolution,
  );

  if (options.apply) {
    for (const item of toApply) {
      const wasMissing = !existingByKey.has(
        cellKey(item.target.resolution, item.target.h3Index),
      );
      await upsertCellStats(db, item.target, item.counts);
      if (wasMissing) {
        created += 1;
      } else {
        updated += 1;
      }
    }
    for (const target of toDelete) {
      const result = await db.h3CellStats.deleteMany({
        where: {
          h3Index: target.h3Index,
          resolution: target.resolution,
        },
      });
      deleted += result.count;
    }
  }

  return {
    mode: options.apply ? "apply" : "dry-run",
    expectedCells: expectedByKey.size,
    existingCells: existingByKey.size,
    matched,
    mismatched,
    missing,
    stale,
    created,
    updated,
    deleted,
    diffs,
  };
}

export { ZERO_COUNTS };
