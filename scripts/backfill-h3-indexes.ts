import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { bountyBoundaryGeoJsonSchema } from "@/lib/geo/boundary";
import {
  RES_ZONE,
  circleToCoverageCells,
  indexTreeLocation,
  polygonToCoverageCells,
} from "@/lib/geo/h3";

type QueryArgs = Readonly<{
  where: Record<string, unknown>;
  select: Record<string, boolean>;
  orderBy?: Record<string, "asc" | "desc">;
}>;

type UpdateManyArgs = Readonly<{
  where: Record<string, unknown>;
  data: Record<string, unknown>;
}>;

export type BackfillTreeRecord = Readonly<{
  id: string;
  latitude: number;
  longitude: number;
  h3Res6: string | null;
  h3Res7: string | null;
  h3Res8: string | null;
  h3Res9: string | null;
  h3Res10: string | null;
  updatedAt: Date;
}>;

export type BackfillMilestoneVerificationRecord = Readonly<{
  id: string;
  verifierLatitude: number | null;
  verifierLongitude: number | null;
  updatedAt: Date;
}>;

export type BackfillLocalBountyRecord = Readonly<{
  id: string;
  radius: number;
  centerLatitude: number;
  centerLongitude: number;
  boundaryGeoJson: unknown;
  updatedAt: Date;
}>;

export type BackfillH3Db = Readonly<{
  tree: Readonly<{
    findMany(args: QueryArgs): Promise<BackfillTreeRecord[]>;
    updateMany(args: UpdateManyArgs): Promise<{ count: number }>;
  }>;
  milestoneVerification: Readonly<{
    findMany(args: QueryArgs): Promise<BackfillMilestoneVerificationRecord[]>;
    updateMany(args: UpdateManyArgs): Promise<{ count: number }>;
  }>;
  localBounty: Readonly<{
    findMany(args: QueryArgs): Promise<BackfillLocalBountyRecord[]>;
    updateMany(args: UpdateManyArgs): Promise<{ count: number }>;
  }>;
}>;

export type BackfillCategorySummary = {
  scanned: number;
  planned: number;
  updated: number;
  failed: number;
};

export type BackfillBountySummary = BackfillCategorySummary & {
  skippedLargeRadius: number;
  skippedMalformedBoundary: number;
};

export type BackfillH3Summary = {
  mode: "dry-run" | "apply";
  scanned: number;
  planned: number;
  updated: number;
  skipped: number;
  skippedLargeRadius: number;
  skippedMalformedBoundary: number;
  failed: number;
  trees: BackfillCategorySummary;
  milestoneVerifications: BackfillCategorySummary;
  localBounties: BackfillBountySummary;
};

export type BackfillH3Options = Readonly<{
  apply: boolean;
  log?: (line: string) => void;
}>;

type CliOptions = Readonly<{
  apply: boolean;
}>;

export function parseBackfillArgs(
  argv: readonly string[],
): CliOptions | null {
  let apply = false;
  for (const arg of argv) {
    if (arg === "--apply") {
      apply = true;
    } else if (arg === "--dry-run") {
      apply = false;
    } else {
      console.error(`Unknown argument: ${arg}`);
      console.error(
        "Usage: pnpm exec tsx --env-file=.env scripts/backfill-h3-indexes.ts [--apply]",
      );
      return null;
    }
  }
  return { apply };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function emptyCategory(): BackfillCategorySummary {
  return { scanned: 0, planned: 0, updated: 0, failed: 0 };
}

export async function runBackfillH3Indexes(
  db: BackfillH3Db,
  options: BackfillH3Options,
): Promise<BackfillH3Summary> {
  const { apply } = options;
  const log = options.log ?? ((line: string) => console.log(line));

  const trees = emptyCategory();
  const milestoneVerifications = emptyCategory();
  const localBounties: BackfillBountySummary = {
    ...emptyCategory(),
    skippedLargeRadius: 0,
    skippedMalformedBoundary: 0,
  };

  // 1. Trees: backfill all five H3 resolutions from authoritative coordinates.
  const treeRows = await db.tree.findMany({
    where: {
      OR: [
        { h3Res6: null },
        { h3Res7: null },
        { h3Res8: null },
        { h3Res9: null },
        { h3Res10: null },
      ],
    },
    select: {
      id: true,
      latitude: true,
      longitude: true,
      h3Res6: true,
      h3Res7: true,
      h3Res8: true,
      h3Res9: true,
      h3Res10: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "asc" },
  });
  trees.scanned = treeRows.length;

  for (const tree of treeRows) {
    try {
      const indexes = indexTreeLocation(tree.latitude, tree.longitude);
      if (!apply) {
        trees.planned += 1;
        log(`[dry-run] tree ${tree.id} -> ${indexes.h3Res10}`);
        continue;
      }

      const result = await db.tree.updateMany({
        where: { id: tree.id },
        data: {
          h3Res6: indexes.h3Res6,
          h3Res7: indexes.h3Res7,
          h3Res8: indexes.h3Res8,
          h3Res9: indexes.h3Res9,
          h3Res10: indexes.h3Res10,
          updatedAt: tree.updatedAt,
        },
      });
      if (result.count === 1) {
        trees.updated += 1;
        log(`[updated] tree ${tree.id} -> ${indexes.h3Res10}`);
      } else {
        log(`[skipped] tree ${tree.id}: row changed or already populated`);
      }
    } catch (error) {
      trees.failed += 1;
      log(`[failed] tree ${tree.id}: ${errorMessage(error)}`);
    }
  }

  // 2. Milestone verifier coordinates -> Res-7 discovery cell.
  const verificationRows = await db.milestoneVerification.findMany({
    where: {
      verifierH3Res7: null,
      verifierLatitude: { not: null },
      verifierLongitude: { not: null },
    },
    select: {
      id: true,
      verifierLatitude: true,
      verifierLongitude: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "asc" },
  });
  milestoneVerifications.scanned = verificationRows.length;

  for (const verification of verificationRows) {
    try {
      if (
        verification.verifierLatitude === null ||
        verification.verifierLongitude === null
      ) {
        continue;
      }
      const verifierH3Res7 = indexTreeLocation(
        verification.verifierLatitude,
        verification.verifierLongitude,
      ).h3Res7;
      if (!apply) {
        milestoneVerifications.planned += 1;
        log(
          `[dry-run] milestoneVerification ${verification.id} -> ${verifierH3Res7}`,
        );
        continue;
      }

      const result = await db.milestoneVerification.updateMany({
        where: { id: verification.id, verifierH3Res7: null },
        data: { verifierH3Res7, updatedAt: verification.updatedAt },
      });
      if (result.count === 1) {
        milestoneVerifications.updated += 1;
        log(
          `[updated] milestoneVerification ${verification.id} -> ${verifierH3Res7}`,
        );
      } else {
        log(
          `[skipped] milestoneVerification ${verification.id}: row changed or already populated`,
        );
      }
    } catch (error) {
      milestoneVerifications.failed += 1;
      log(
        `[failed] milestoneVerification ${verification.id}: ${errorMessage(error)}`,
      );
    }
  }

  // 3. Local bounties: H3 candidate coverage with exact-boundary authority.
  const bountyRows = await db.localBounty.findMany({
    where: {
      h3Resolution: null,
      h3Coverage: { equals: [] },
    },
    select: {
      id: true,
      radius: true,
      centerLatitude: true,
      centerLongitude: true,
      boundaryGeoJson: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "asc" },
  });
  localBounties.scanned = bountyRows.length;

  for (const bounty of bountyRows) {
    try {
      let resolution: number;
      let cells: string[];

      if (
        bounty.boundaryGeoJson !== null &&
        bounty.boundaryGeoJson !== undefined
      ) {
        const parsed = bountyBoundaryGeoJsonSchema.safeParse(
          bounty.boundaryGeoJson,
        );
        if (!parsed.success) {
          localBounties.skippedMalformedBoundary += 1;
          log(
            `[skipped-malformed-boundary] localBounty ${bounty.id}: invalid boundaryGeoJson`,
          );
          continue;
        }
        cells = polygonToCoverageCells(parsed.data, RES_ZONE);
        resolution = RES_ZONE;
      } else {
        const circle = circleToCoverageCells(
          bounty.centerLatitude,
          bounty.centerLongitude,
          bounty.radius,
        );
        if (circle.resolution === null || circle.cells.length === 0) {
          localBounties.skippedLargeRadius += 1;
          log(
            `[skipped-large-radius] localBounty ${bounty.id}: radius ${bounty.radius} km has no H3 coverage`,
          );
          continue;
        }
        resolution = circle.resolution;
        cells = circle.cells;
      }

      if (!apply) {
        localBounties.planned += 1;
        log(
          `[dry-run] localBounty ${bounty.id} -> res ${resolution} (${cells.length} cells)`,
        );
        continue;
      }

      const result = await db.localBounty.updateMany({
        where: {
          id: bounty.id,
          h3Resolution: null,
          h3Coverage: { equals: [] },
        },
        data: {
          h3Coverage: cells,
          h3Resolution: resolution,
          updatedAt: bounty.updatedAt,
        },
      });
      if (result.count === 1) {
        localBounties.updated += 1;
        log(
          `[updated] localBounty ${bounty.id} -> res ${resolution} (${cells.length} cells)`,
        );
      } else {
        log(
          `[skipped] localBounty ${bounty.id}: row changed or already populated`,
        );
      }
    } catch (error) {
      localBounties.failed += 1;
      log(`[failed] localBounty ${bounty.id}: ${errorMessage(error)}`);
    }
  }

  const skipped =
    localBounties.skippedLargeRadius + localBounties.skippedMalformedBoundary;
  return {
    mode: apply ? "apply" : "dry-run",
    scanned:
      trees.scanned +
      milestoneVerifications.scanned +
      localBounties.scanned,
    planned:
      trees.planned +
      milestoneVerifications.planned +
      localBounties.planned,
    updated:
      trees.updated +
      milestoneVerifications.updated +
      localBounties.updated,
    skipped,
    skippedLargeRadius: localBounties.skippedLargeRadius,
    skippedMalformedBoundary: localBounties.skippedMalformedBoundary,
    failed:
      trees.failed +
      milestoneVerifications.failed +
      localBounties.failed,
    trees,
    milestoneVerifications,
    localBounties,
  };
}

async function main(): Promise<number> {
  const options = parseBackfillArgs(process.argv.slice(2));
  if (options === null) {
    return 1;
  }

  const { prisma } = await import("@/lib/prisma");
  let summary: BackfillH3Summary;
  try {
    summary = await runBackfillH3Indexes(
      prisma as unknown as BackfillH3Db,
      { apply: options.apply },
    );
  } finally {
    await prisma.$disconnect();
  }

  console.log(JSON.stringify(summary, null, 2));
  return summary.failed > 0 ? 1 : 0;
}

const isDirectRun =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  main()
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch((error) => {
      console.error("H3 index backfill failed unexpectedly:", error);
      process.exitCode = 1;
    });
}
