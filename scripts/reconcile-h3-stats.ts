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
    if (!options.apply) {
      log(`[dry-run] ${diff.kind} ${cell}`);
    } else if (diff.kind === "missing") {
      log(`[created] ${cell}`);
    } else if (diff.kind === "mismatched") {
      log(`[updated] ${cell}`);
    } else {
      log(`[deleted] ${cell}`);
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
  return 0;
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
