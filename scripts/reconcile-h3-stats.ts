import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  reconcileAllH3CellStats,
  type H3StatsDb,
  type H3StatsReconcileResult,
} from "@/lib/geo/stats";

export type ReconcileH3StatsSummary = H3StatsReconcileResult;

export type ReconcileH3StatsOptions = Readonly<{
  apply: boolean;
  now?: Date;
  log?: (line: string) => void;
}>;

type CliOptions = Readonly<{
  apply: boolean;
}>;

export function parseReconcileArgs(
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
        "Usage: pnpm exec tsx --env-file=.env scripts/reconcile-h3-stats.ts [--apply]",
      );
      return null;
    }
  }
  return { apply };
}

export function resolveReconcileExitCode(
  summary: Pick<ReconcileH3StatsSummary, "mismatched" | "missing" | "stale">,
  apply: boolean,
): number {
  if (apply) {
    return 0;
  }
  return summary.mismatched + summary.missing + summary.stale > 0 ? 1 : 0;
}

function formatCounts(counts: unknown): string {
  return counts === null || counts === undefined
    ? String(counts ?? null)
    : JSON.stringify(counts);
}

export async function runReconcileH3Stats(
  db: H3StatsDb,
  options: ReconcileH3StatsOptions,
): Promise<ReconcileH3StatsSummary> {
  const log = options.log ?? ((line: string) => console.log(line));
  const summary = await reconcileAllH3CellStats(db, {
    apply: options.apply,
    now: options.now,
  });

  for (const diff of summary.diffs) {
    const cell = `res ${diff.resolution} ${diff.h3Index}`;
    const counts = `expected=${formatCounts(diff.expected)} actual=${formatCounts(diff.actual)}`;
    if (!options.apply) {
      log(`[dry-run] ${diff.kind} ${cell} ${counts}`);
    } else if (diff.kind === "missing") {
      log(`[created] ${cell} ${counts}`);
    } else if (diff.kind === "mismatched") {
      log(`[updated] ${cell} ${counts}`);
    } else {
      log(`[deleted] ${cell} ${counts}`);
    }
  }

  return summary;
}

async function main(): Promise<number> {
  const options = parseReconcileArgs(process.argv.slice(2));
  if (options === null) {
    return 1;
  }

  const { prisma } = await import("@/lib/prisma");
  let summary: ReconcileH3StatsSummary;
  try {
    summary = await runReconcileH3Stats(prisma as unknown as H3StatsDb, {
      apply: options.apply,
    });
  } finally {
    await prisma.$disconnect();
  }

  console.log(JSON.stringify(summary, null, 2));
  const exitCode = resolveReconcileExitCode(summary, options.apply);
  if (!options.apply) {
    process.exitCode = exitCode;
  }
  return exitCode;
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
      console.error("H3 stats reconciliation failed unexpectedly:", error);
      process.exitCode = 1;
    });
}
