import { env } from "@/env.mjs";
import {
  createLocationIqGeocoder,
  normalizeIsoCountryCode,
} from "@/lib/payments/adapters/pi-http";
import { prisma } from "@/lib/prisma";

const RATE_LIMIT_MS = 1000;
const REQUEST_TIMEOUT_MS = 2000;

type CliOptions = Readonly<{
  apply: boolean;
}>;

function parseArgs(argv: readonly string[]): CliOptions | null {
  let apply = false;
  for (const arg of argv) {
    if (arg === "--apply") {
      apply = true;
    } else if (arg === "--dry-run") {
      apply = false;
    } else {
      console.error(`Unknown argument: ${arg}`);
      console.error(
        "Usage: pnpm exec tsx --env-file=.env scripts/backfill-tree-countries.ts [--apply]",
      );
      return null;
    }
  }
  return { apply };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2));
  if (options === null) {
    return 1;
  }
  const { apply } = options;

  const geocoder = createLocationIqGeocoder({
    token: env.LOCATIONIQ_ACCESS_TOKEN,
    timeoutMs: REQUEST_TIMEOUT_MS,
  });

  let scanned = 0;
  let updated = 0;
  let planned = 0;
  let skipped = 0;
  let failed = 0;

  try {
    const trees = await prisma.tree.findMany({
      where: { countryCode: null, archivedAt: null },
      select: { id: true, latitude: true, longitude: true },
      orderBy: { createdAt: "asc" },
    });
    scanned = trees.length;

    let requestsMade = 0;
    for (const tree of trees) {
      if (requestsMade > 0) {
        await sleep(RATE_LIMIT_MS);
      }
      requestsMade += 1;

      let countryCode: string | null = null;
      try {
        const raw =
          (await geocoder.reverseCountryCode?.({
            latitude: tree.latitude,
            longitude: tree.longitude,
          })) ?? null;
        countryCode = normalizeIsoCountryCode(raw);
      } catch (error) {
        failed += 1;
        console.error(
          `[failed] ${tree.id} (${tree.latitude}, ${tree.longitude}): reverse geocode failed`,
          error,
        );
        continue;
      }

      if (countryCode === null) {
        skipped += 1;
        console.log(
          `[skipped] ${tree.id} (${tree.latitude}, ${tree.longitude}): no ISO-2 country code`,
        );
        continue;
      }

      if (!apply) {
        planned += 1;
        console.log(
          `[dry-run] ${tree.id} (${tree.latitude}, ${tree.longitude}) -> ${countryCode}`,
        );
        continue;
      }

      try {
        const result = await prisma.tree.updateMany({
          where: { id: tree.id, countryCode: null, archivedAt: null },
          data: { countryCode },
        });
        if (result.count === 1) {
          updated += 1;
          console.log(
            `[updated] ${tree.id} (${tree.latitude}, ${tree.longitude}) -> ${countryCode}`,
          );
        } else {
          skipped += 1;
          console.log(
            `[skipped] ${tree.id}: row changed or already populated`,
          );
        }
      } catch (error) {
        failed += 1;
        console.error(`[failed] ${tree.id}: database update failed`, error);
      }
    }
  } finally {
    await prisma.$disconnect();
  }

  console.log(
    JSON.stringify(
      {
        mode: apply ? "apply" : "dry-run",
        scanned,
        updated,
        planned,
        skipped,
        failed,
      },
      null,
      2,
    ),
  );
  return failed > 0 ? 1 : 0;
}

main()
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch((error) => {
    console.error("Tree country backfill failed unexpectedly:", error);
    process.exitCode = 1;
  });
