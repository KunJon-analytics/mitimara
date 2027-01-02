export type PublicAdoptionGuardian = {
  id: string;
  displayName: string;
  isFirstGuardian: boolean;
  amountPi: number;
  dedication: string | null;
  activatedAt: string | null;
};

export type TreePublicAdoptionSummary = {
  activeCount: number;
  totalBackedPi: number;
  totalSurvivalBonusPi: number;
  guardians: PublicAdoptionGuardian[];
};

export type HexPublicAdoptionSummary = {
  activeCount: number;
  totalBackedPi: number;
  guardians: PublicAdoptionGuardian[];
};

export type AdoptionsQueryDb = {
  treeAdoption: {
    findMany(args?: unknown): Promise<readonly unknown[]>;
  };
  hexAdoption: {
    findMany(args?: unknown): Promise<readonly unknown[]>;
  };
};

const ANONYMOUS_DISPLAY_NAME = "Anonymous Guardian";
const FALLBACK_DISPLAY_NAME = "Pi Guardian";
const STROOP_SCALE = 1e7;

const TREE_ADOPTION_PUBLIC_SELECT = {
  id: true,
  amountPi: true,
  potSharePi: true,
  escrowSharePi: true,
  dedication: true,
  isAnonymous: true,
  activatedAt: true,
  adopter: { select: { username: true } },
} as const;

const HEX_ADOPTION_PUBLIC_SELECT = {
  id: true,
  amountPi: true,
  dedication: true,
  isAnonymous: true,
  activatedAt: true,
  adopter: { select: { username: true } },
} as const;

const ADOPTION_GUARDIAN_ORDER_BY = [
  { activatedAt: "asc" },
  { createdAt: "asc" },
  { id: "asc" },
] as const;

type AdoptionRowLike = {
  id?: unknown;
  amountPi?: unknown;
  escrowSharePi?: unknown;
  dedication?: unknown;
  isAnonymous?: unknown;
  activatedAt?: unknown;
  adopter?: { username?: unknown } | null;
};

type NormalizedAdoption = {
  id: string;
  displayName: string;
  amountPi: number;
  escrowSharePi: number;
  dedication: string | null;
  activatedAt: string | null;
};

function toFiniteNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function roundPi(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * STROOP_SCALE) / STROOP_SCALE;
}

function roundPiSum(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round((value + Number.EPSILON) * STROOP_SCALE) / STROOP_SCALE;
}

function toIsoDateString(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
  }
  return null;
}

function normalizeDedication(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveDisplayName(row: AdoptionRowLike): string {
  if (row.isAnonymous === true) {
    return ANONYMOUS_DISPLAY_NAME;
  }
  const rawUsername =
    typeof row.adopter?.username === "string" ? row.adopter.username : "";
  const username = rawUsername.trim().replace(/^@+/, "");
  return username.length > 0 ? `@${username}` : FALLBACK_DISPLAY_NAME;
}

function normalizeAdoptionRows(
  rows: readonly unknown[],
): NormalizedAdoption[] {
  const normalized: NormalizedAdoption[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as AdoptionRowLike;
    if (typeof row.id !== "string" || row.id.trim().length === 0) continue;
    normalized.push({
      id: row.id,
      displayName: resolveDisplayName(row),
      amountPi: roundPi(toFiniteNumber(row.amountPi)),
      escrowSharePi: roundPi(toFiniteNumber(row.escrowSharePi)),
      dedication: normalizeDedication(row.dedication),
      activatedAt: toIsoDateString(row.activatedAt),
    });
  }
  return normalized;
}

function toPublicGuardians(
  rows: readonly NormalizedAdoption[],
): PublicAdoptionGuardian[] {
  return rows.map((row, index) => ({
    id: row.id,
    displayName: row.displayName,
    isFirstGuardian: index === 0,
    amountPi: row.amountPi,
    dedication: row.dedication,
    activatedAt: row.activatedAt,
  }));
}

export function mapPublicAdoptionGuardians(
  rows: readonly unknown[],
): PublicAdoptionGuardian[] {
  return toPublicGuardians(normalizeAdoptionRows(rows));
}

export async function queryTreePublicAdoptionSummary(
  db: AdoptionsQueryDb,
  treeId: string,
): Promise<TreePublicAdoptionSummary> {
  const rows = await db.treeAdoption.findMany({
    where: { treeId, status: "ACTIVE" },
    orderBy: ADOPTION_GUARDIAN_ORDER_BY,
    select: TREE_ADOPTION_PUBLIC_SELECT,
  });
  const normalized = normalizeAdoptionRows(rows);
  const totalBackedPi = roundPiSum(
    normalized.reduce((sum, row) => sum + row.amountPi, 0),
  );
  const totalSurvivalBonusPi = roundPiSum(
    normalized.reduce((sum, row) => sum + row.escrowSharePi, 0),
  );
  return {
    activeCount: normalized.length,
    totalBackedPi,
    totalSurvivalBonusPi,
    guardians: toPublicGuardians(normalized),
  };
}

export async function queryHexPublicAdoptionSummary(
  db: AdoptionsQueryDb,
  h3Res8: string,
): Promise<HexPublicAdoptionSummary> {
  const rows = await db.hexAdoption.findMany({
    where: { h3Res8, status: "ACTIVE", badgeActive: true },
    orderBy: ADOPTION_GUARDIAN_ORDER_BY,
    select: HEX_ADOPTION_PUBLIC_SELECT,
  });
  const normalized = normalizeAdoptionRows(rows);
  const totalBackedPi = roundPiSum(
    normalized.reduce((sum, row) => sum + row.amountPi, 0),
  );
  return {
    activeCount: normalized.length,
    totalBackedPi,
    guardians: toPublicGuardians(normalized),
  };
}

// Aliases for callers that use the public summary naming directly with an
// injected database handle (the composition root binds prisma in index.ts).
export const getTreePublicAdoptionSummary = queryTreePublicAdoptionSummary;
export const getHexPublicAdoptionSummary = queryHexPublicAdoptionSummary;
