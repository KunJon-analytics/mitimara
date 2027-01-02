import type { Prisma } from "@/generated/prisma/client";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import {
  resolvePublicGroveCenter,
  tryGetPublicLocation,
} from "@/lib/geo/h3";
import {
  buildGroveAuditPack,
  computeGroveMetrics,
  isRolloverBounty,
} from "@/lib/groves/audit-pack";
import type {
  GroveAuditPack,
  GroveAuditPackBounty,
  GroveAuditPackTree,
  GroveCenterPrecision,
  GroveCoordinatePrecision,
  GroveDetail,
  GroveLinkedBounty,
  GrovePublicTreeItem,
  GroveSitemapItem,
  GroveSummary,
} from "@/lib/groves/types";
import {
  buildPublicListingOrFilter,
  isPubliclyIndexableTree,
} from "@/lib/queries/trees/shared";

export type GroveQueryDb = {
  grove: {
    findMany(args?: unknown): Promise<readonly unknown[]>;
    findUnique(args?: unknown): Promise<unknown>;
  };
};

export type GroveAccess = Readonly<{
  isPublic: boolean;
  sponsorUserId: string;
}>;

export type GroveAuditPackQueryResult = Readonly<{
  isPublic: boolean;
  pack: GroveAuditPack;
}>;

export type SponsorCaller = Readonly<{
  id: string;
  role?: string | null;
  isAdmin?: boolean | null;
}>;

type RawMilestone = {
  stage?: unknown;
  status?: unknown;
  verifiedAt?: unknown;
  media?: unknown;
};

type RawTree = {
  id?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  h3Res9?: unknown;
  isPublicExactPin?: unknown;
  speciesName?: unknown;
  status?: unknown;
  isAuthentic?: unknown;
  archivedAt?: unknown;
  planterId?: unknown;
  createdAt?: unknown;
  dateVerified?: unknown;
  milestones?: unknown;
};

type RawBounty = {
  id?: unknown;
  title?: unknown;
  mode?: unknown;
  totalBounty?: unknown;
  bountyClaimed?: unknown;
  paymentId?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  rolloverCycle?: unknown;
  maxRolloverCycles?: unknown;
  rolledFromBountyId?: unknown;
  rolledFromStage?: unknown;
  createdAt?: unknown;
};

type RawGrove = {
  id?: unknown;
  slug?: unknown;
  name?: unknown;
  orgName?: unknown;
  description?: unknown;
  sponsorUserId?: unknown;
  h3Coverage?: unknown;
  boundaryGeoJson?: unknown;
  centerLatitude?: unknown;
  centerLongitude?: unknown;
  plantingTarget?: unknown;
  isPublicExactPin?: unknown;
  isPublic?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  sponsorUser?: { username?: unknown } | null;
  trees?: unknown;
  bounties?: unknown;
};

const GROVE_BASE_SELECT_FIELDS = {
  id: true,
  slug: true,
  name: true,
  orgName: true,
  description: true,
  sponsorUserId: true,
  h3Coverage: true,
  boundaryGeoJson: true,
  centerLatitude: true,
  centerLongitude: true,
  plantingTarget: true,
  isPublicExactPin: true,
  isPublic: true,
  createdAt: true,
  updatedAt: true,
  sponsorUser: { select: { username: true } },
  bounties: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      title: true,
      mode: true,
      totalBounty: true,
      bountyClaimed: true,
      paymentId: true,
      startDate: true,
      endDate: true,
      rolloverCycle: true,
      maxRolloverCycles: true,
      rolledFromBountyId: true,
      rolledFromStage: true,
      createdAt: true,
    },
  },
} as const;

const GROVE_PUBLIC_TREE_WHERE = {
  archivedAt: null,
  OR: buildPublicListingOrFilter(),
} as unknown as Prisma.TreeWhereInput;

const GROVE_DASHBOARD_TREE_WHERE = {
  archivedAt: null,
} as const satisfies Prisma.TreeWhereInput;

const GROVE_TREE_SELECT = {
  id: true,
  latitude: true,
  longitude: true,
  h3Res9: true,
  isPublicExactPin: true,
  speciesName: true,
  status: true,
  isAuthentic: true,
  archivedAt: true,
  planterId: true,
  createdAt: true,
  dateVerified: true,
  milestones: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      stage: true,
      status: true,
      verifiedAt: true,
      media: { select: { url: true } },
    },
  },
} as const satisfies Prisma.TreeSelect;

function buildGroveSelect(treeWhere: Prisma.TreeWhereInput): Prisma.GroveSelect {
  return {
    ...GROVE_BASE_SELECT_FIELDS,
    trees: {
      where: treeWhere,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: GROVE_TREE_SELECT,
    },
  } as unknown as Prisma.GroveSelect;
}

const GROVE_PUBLIC_SELECT = buildGroveSelect(GROVE_PUBLIC_TREE_WHERE);
const GROVE_DASHBOARD_SELECT = buildGroveSelect(GROVE_DASHBOARD_TREE_WHERE);

const GROVE_SITEMAP_SELECT = {
  slug: true,
  updatedAt: true,
} as const satisfies Prisma.GroveSelect;

function toIso(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
  }
  return null;
}

function toIsoOrEpoch(value: unknown): string {
  return toIso(value) ?? new Date(0).toISOString();
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : fallback;
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function normalizeMilestones(
  value: unknown,
): Array<{
  stage: string;
  status: string;
  verifiedAt: string | null;
  media: Array<{ url: string }>;
}> {
  if (!Array.isArray(value)) return [];
  const milestones: Array<{
    stage: string;
    status: string;
    verifiedAt: string | null;
    media: Array<{ url: string }>;
  }> = [];
  for (const raw of value as RawMilestone[]) {
    if (
      !raw ||
      typeof raw !== "object" ||
      typeof raw.stage !== "string" ||
      typeof raw.status !== "string"
    ) {
      continue;
    }
    const media: Array<{ url: string }> = [];
    if (Array.isArray(raw.media)) {
      for (const item of raw.media) {
        if (
          item &&
          typeof item === "object" &&
          typeof (item as { url?: unknown }).url === "string"
        ) {
          media.push({ url: (item as { url: string }).url });
        }
      }
    }
    milestones.push({
      stage: raw.stage,
      status: raw.status,
      verifiedAt: toIso(raw.verifiedAt),
      media,
    });
  }
  return milestones;
}

function normalizeTrees(value: unknown): RawTree[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is RawTree =>
      Boolean(item) && typeof item === "object",
  );
}

function normalizeBounties(value: unknown): RawBounty[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is RawBounty =>
      Boolean(item) && typeof item === "object",
  );
}

function normalizeH3Coverage(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const cells = new Set<string>();
  for (const cell of value) {
    if (typeof cell === "string" && cell.length > 0) {
      cells.add(cell);
    }
  }
  return Array.from(cells);
}

function normalizeBoundary(value: unknown): BountyBoundaryGeoJson | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") return null;
  const candidate = value as { type?: unknown; coordinates?: unknown };
  if (
    (candidate.type === "Polygon" || candidate.type === "MultiPolygon") &&
    Array.isArray(candidate.coordinates)
  ) {
    return value as BountyBoundaryGeoJson;
  }
  return null;
}

function mapAuditTree(raw: RawTree): GroveAuditPackTree | null {
  if (
    typeof raw.id !== "string" ||
    typeof raw.latitude !== "number" ||
    typeof raw.longitude !== "number" ||
    typeof raw.status !== "string"
  ) {
    return null;
  }
  return {
    id: raw.id,
    latitude: raw.latitude,
    longitude: raw.longitude,
    h3Res9: typeof raw.h3Res9 === "string" ? raw.h3Res9 : null,
    isPublicExactPin: raw.isPublicExactPin === true,
    speciesName: toStringOrNull(raw.speciesName),
    status: raw.status,
    isAuthentic: raw.isAuthentic === true,
    archivedAt: toIso(raw.archivedAt),
    planterId: typeof raw.planterId === "string" ? raw.planterId : null,
    createdAt: toIsoOrEpoch(raw.createdAt),
    verifiedAt: toIso(raw.dateVerified),
    milestones: normalizeMilestones(raw.milestones),
  };
}

function mapAuditBounty(raw: RawBounty): GroveAuditPackBounty | null {
  if (typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    title: typeof raw.title === "string" ? raw.title : null,
    mode: typeof raw.mode === "string" ? raw.mode : null,
    totalBounty: toFiniteNumber(raw.totalBounty),
    bountyClaimed: toFiniteNumber(raw.bountyClaimed),
    paymentId: typeof raw.paymentId === "string" ? raw.paymentId : null,
    startDate: toIso(raw.startDate),
    endDate: toIso(raw.endDate),
    rolloverCycle: toFiniteNumber(raw.rolloverCycle),
    maxRolloverCycles: toFiniteNumber(raw.maxRolloverCycles, 2),
    rolledFromBountyId:
      typeof raw.rolledFromBountyId === "string"
        ? raw.rolledFromBountyId
        : null,
    rolledFromStage:
      typeof raw.rolledFromStage === "string" ? raw.rolledFromStage : null,
    createdAt: toIso(raw.createdAt),
  };
}

function mapPublicTreeItems(
  trees: readonly GroveAuditPackTree[],
  fallbackCreatedAt: string,
): GrovePublicTreeItem[] {
  const items: GrovePublicTreeItem[] = [];
  for (const tree of trees) {
    const location = tryGetPublicLocation({
      latitude: tree.latitude,
      longitude: tree.longitude,
      h3Res9: tree.h3Res9,
      isPublicExactPin: tree.isPublicExactPin === true,
    });
    if (!location) continue;
    const coordinatePrecision: GroveCoordinatePrecision = location.isPublicExactPin
      ? "exact"
      : "h3_res9_approximate";
    items.push({
      id: tree.id,
      speciesName: tree.speciesName ?? null,
      status: tree.status,
      isAuthentic: tree.isAuthentic === true,
      zoneCode: location.zoneCode,
      h3Res9: location.h3Res9,
      coordinatePrecision,
      latitude: location.latitude,
      longitude: location.longitude,
      createdAt: toIso(tree.createdAt) ?? fallbackCreatedAt,
      verifiedAt: toIso(tree.verifiedAt),
    });
  }
  return items;
}

function mapLinkedBounties(
  bounties: readonly GroveAuditPackBounty[],
): GroveLinkedBounty[] {
  return bounties.map((bounty) => ({
    id: bounty.id,
    title: bounty.title ?? "Local Bounty",
    mode: bounty.mode ?? "QUICK_PLANTING",
    totalBounty: bounty.totalBounty ?? 0,
    bountyClaimed: bounty.bountyClaimed ?? 0,
    paymentId: bounty.paymentId ?? null,
    startDate: toIso(bounty.startDate) ?? new Date(0).toISOString(),
    endDate: toIso(bounty.endDate) ?? new Date(0).toISOString(),
    rolloverCycle: bounty.rolloverCycle ?? 0,
    maxRolloverCycles: bounty.maxRolloverCycles ?? 2,
    rolledFromBountyId: bounty.rolledFromBountyId ?? null,
    rolledFromStage: bounty.rolledFromStage ?? null,
    isRollover: isRolloverBounty(bounty),
    createdAt: toIso(bounty.createdAt) ?? new Date(0).toISOString(),
  }));
}

type NormalizedGrove = {
  id: string;
  slug: string;
  name: string;
  orgName: string | null;
  description: string | null;
  sponsorUserId: string;
  sponsorUsername: string | null;
  h3Coverage: string[];
  boundaryGeoJson: BountyBoundaryGeoJson | null;
  centerLatitude: number;
  centerLongitude: number;
  centerPrecision: GroveCenterPrecision;
  plantingTarget: number;
  isPublicExactPin: boolean;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  trees: GroveAuditPackTree[];
  bounties: GroveAuditPackBounty[];
  metrics: GroveSummary["metrics"];
};

function normalizeGroveRow(
  raw: unknown,
  options: { readonly publicTreesOnly?: boolean } = {},
): NormalizedGrove | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as RawGrove;
  if (
    typeof row.id !== "string" ||
    typeof row.slug !== "string" ||
    typeof row.name !== "string" ||
    typeof row.sponsorUserId !== "string"
  ) {
    return null;
  }
  const h3Coverage = normalizeH3Coverage(row.h3Coverage);
  const createdAt = toIsoOrEpoch(row.createdAt);
  const updatedAt = toIsoOrEpoch(row.updatedAt);
  const trees: GroveAuditPackTree[] = [];
  for (const rawTree of normalizeTrees(row.trees)) {
    const mapped = mapAuditTree(rawTree);
    if (!mapped) continue;
    if (
      options.publicTreesOnly &&
      !isPubliclyIndexableTree({
        status: mapped.status,
        isAuthentic: mapped.isAuthentic,
      })
    ) {
      continue;
    }
    trees.push(mapped);
  }
  const bounties: GroveAuditPackBounty[] = [];
  const seenBountyIds = new Set<string>();
  for (const rawBounty of normalizeBounties(row.bounties)) {
    const mapped = mapAuditBounty(rawBounty);
    if (mapped && !seenBountyIds.has(mapped.id)) {
      seenBountyIds.add(mapped.id);
      bounties.push(mapped);
    }
  }
  const metrics = computeGroveMetrics({ h3Coverage, trees, bounties });
  const rawCenterLatitude = toFiniteNumber(row.centerLatitude);
  const rawCenterLongitude = toFiniteNumber(row.centerLongitude);
  const isPublicExactPin = row.isPublicExactPin === true;
  const center = resolvePublicGroveCenter({
    centerLatitude: rawCenterLatitude,
    centerLongitude: rawCenterLongitude,
    h3Coverage,
    isPublicExactPin,
  });
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    orgName: toStringOrNull(row.orgName),
    description: toStringOrNull(row.description),
    sponsorUserId: row.sponsorUserId,
    sponsorUsername:
      row.sponsorUser &&
      typeof row.sponsorUser === "object" &&
      typeof row.sponsorUser.username === "string"
        ? row.sponsorUser.username
        : null,
    h3Coverage,
    boundaryGeoJson: normalizeBoundary(row.boundaryGeoJson),
    centerLatitude: center?.latitude ?? rawCenterLatitude,
    centerLongitude: center?.longitude ?? rawCenterLongitude,
    centerPrecision: center?.precision ?? "h3_res8_approximate",
    plantingTarget: Math.max(1, toFiniteNumber(row.plantingTarget, 1)),
    isPublicExactPin,
    isPublic: row.isPublic !== false,
    createdAt,
    updatedAt,
    trees,
    bounties,
    metrics,
  };
}

function toSummary(grove: NormalizedGrove): GroveSummary {
  return {
    id: grove.id,
    slug: grove.slug,
    name: grove.name,
    orgName: grove.orgName,
    description: grove.description,
    sponsorUsername: grove.sponsorUsername,
    h3Coverage: grove.h3Coverage,
    boundaryGeoJson: grove.boundaryGeoJson,
    centerLatitude: grove.centerLatitude,
    centerLongitude: grove.centerLongitude,
    centerPrecision: grove.centerPrecision,
    plantingTarget: grove.plantingTarget,
    isPublicExactPin: grove.isPublicExactPin,
    isPublic: grove.isPublic,
    createdAt: grove.createdAt,
    updatedAt: grove.updatedAt,
    metrics: grove.metrics,
  };
}

function toDetail(grove: NormalizedGrove): GroveDetail {
  const linkedBounties = mapLinkedBounties(grove.bounties);
  const seenRolloverIds = new Set<string>();
  const rolloverBounties: GroveLinkedBounty[] = [];
  for (const bounty of linkedBounties) {
    if (!bounty.isRollover || seenRolloverIds.has(bounty.id)) continue;
    seenRolloverIds.add(bounty.id);
    rolloverBounties.push(bounty);
  }
  return {
    ...toSummary(grove),
    trees: mapPublicTreeItems(grove.trees, grove.createdAt),
    linkedBounties,
    rolloverBounties,
  };
}

export async function queryPublicGroves(
  db: GroveQueryDb,
  options: { readonly limit?: number } = {},
): Promise<GroveSummary[]> {
  const requested = options.limit ?? 60;
  const take =
    Number.isFinite(requested) && requested >= 1
      ? Math.min(200, Math.trunc(requested))
      : 60;
  const rows = await db.grove.findMany({
    where: { isPublic: true },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take,
    select: GROVE_PUBLIC_SELECT,
  });
  if (!Array.isArray(rows)) return [];
  const summaries: GroveSummary[] = [];
  for (const row of rows) {
    const grove = normalizeGroveRow(row, { publicTreesOnly: true });
    if (!grove || !grove.isPublic) continue;
    summaries.push(toSummary(grove));
  }
  return summaries;
}

export async function queryPublicGroveBySlug(
  db: GroveQueryDb,
  slug: string,
): Promise<GroveDetail | null> {
  const trimmed = slug.trim();
  if (!trimmed) return null;
  const row = await db.grove.findUnique({
    where: { slug: trimmed },
    select: GROVE_PUBLIC_SELECT,
  });
  const grove = normalizeGroveRow(row, { publicTreesOnly: true });
  if (!grove || !grove.isPublic) return null;
  return toDetail(grove);
}

export async function queryUserGroves(
  db: GroveQueryDb,
  userId: string,
): Promise<GroveSummary[]> {
  if (!userId) return [];
  const rows = await db.grove.findMany({
    where: { sponsorUserId: userId },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    select: GROVE_DASHBOARD_SELECT,
  });
  if (!Array.isArray(rows)) return [];
  const summaries: GroveSummary[] = [];
  for (const row of rows) {
    const grove = normalizeGroveRow(row);
    if (!grove) continue;
    summaries.push(toSummary(grove));
  }
  return summaries;
}

export async function querySponsorGroveDashboard(
  db: GroveQueryDb,
  slug: string,
  caller: SponsorCaller,
): Promise<GroveDetail | null> {
  const trimmed = slug.trim();
  if (!trimmed) return null;
  const row = await db.grove.findUnique({
    where: { slug: trimmed },
    select: GROVE_DASHBOARD_SELECT,
  });
  const grove = normalizeGroveRow(row);
  if (!grove) return null;
  const isAdmin = caller.role === "ADMIN" || caller.isAdmin === true;
  if (grove.sponsorUserId !== caller.id && !isAdmin) {
    return null;
  }
  return toDetail(grove);
}

export async function queryPublicGroveSitemapItems(
  db: GroveQueryDb,
  limit = 200,
): Promise<GroveSitemapItem[]> {
  const take =
    Number.isFinite(limit) && limit >= 1
      ? Math.min(200, Math.trunc(limit))
      : 200;
  const rows = await db.grove.findMany({
    where: { isPublic: true },
    orderBy: [{ updatedAt: "desc" }, { slug: "asc" }],
    take,
    select: GROVE_SITEMAP_SELECT,
  });
  if (!Array.isArray(rows)) return [];
  const items: GroveSitemapItem[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const candidate = row as { slug?: unknown; updatedAt?: unknown };
    if (typeof candidate.slug !== "string") continue;
    items.push({
      slug: candidate.slug,
      updatedAt: toIsoOrEpoch(candidate.updatedAt),
    });
  }
  return items;
}

export async function queryGroveAccessBySlug(
  db: GroveQueryDb,
  slug: string,
): Promise<GroveAccess | null> {
  const trimmed = slug.trim();
  if (!trimmed) return null;
  const row = await db.grove.findUnique({
    where: { slug: trimmed },
    select: { isPublic: true, sponsorUserId: true },
  });
  if (!row || typeof row !== "object") return null;
  const candidate = row as { isPublic?: unknown; sponsorUserId?: unknown };
  if (typeof candidate.sponsorUserId !== "string") return null;
  return {
    isPublic: candidate.isPublic !== false,
    sponsorUserId: candidate.sponsorUserId,
  };
}

export async function queryGroveAuditPackBySlug(
  db: GroveQueryDb,
  slug: string,
  generatedAt: Date = new Date(),
  options: { readonly isTestnet?: boolean } = {},
): Promise<GroveAuditPackQueryResult | null> {
  const trimmed = slug.trim();
  if (!trimmed) return null;
  const row = await db.grove.findUnique({
    where: { slug: trimmed },
    select: GROVE_PUBLIC_SELECT,
  });
  const grove = normalizeGroveRow(row, { publicTreesOnly: true });
  if (!grove) return null;
  const pack = buildGroveAuditPack({
    grove: {
      id: grove.id,
      slug: grove.slug,
      name: grove.name,
      orgName: grove.orgName,
      description: grove.description,
      h3Coverage: grove.h3Coverage,
      boundaryGeoJson: grove.boundaryGeoJson,
      centerLatitude: grove.centerLatitude,
      centerLongitude: grove.centerLongitude,
      plantingTarget: grove.plantingTarget,
      isPublicExactPin: grove.isPublicExactPin,
      isPublic: grove.isPublic,
      createdAt: grove.createdAt,
      updatedAt: grove.updatedAt,
    },
    trees: grove.trees,
    bounties: grove.bounties,
    generatedAt,
    isTestnet: options.isTestnet === true,
  });
  return {
    isPublic: grove.isPublic,
    pack,
  };
}
