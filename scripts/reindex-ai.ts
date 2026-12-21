import { knowledgeIndexer } from "@/lib/ai";

const DEFAULT_SITE_URL = "https://mitimara.com";

type CliOptions = Readonly<{
  siteUrl: string;
  dryRun: boolean;
}>;

function parseArgs(argv: readonly string[]): CliOptions {
  let siteUrl = DEFAULT_SITE_URL;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg.startsWith("--site=")) {
      const value = arg.slice("--site=".length).trim();
      if (value.length > 0) {
        siteUrl = value;
      }
    } else if (/^https?:\/\//i.test(arg)) {
      siteUrl = arg;
    }
  }

  return { siteUrl, dryRun };
}

async function main(): Promise<number> {
  const { siteUrl, dryRun } = parseArgs(process.argv.slice(2));

  try {
    const report = await knowledgeIndexer.reindex({ siteUrl, dryRun });
    console.log(JSON.stringify(report, null, 2));
    return report.outcome === "no_chunks" ? 1 : 0;
  } catch (error) {
    console.error("AI knowledge re-index failed:", error);
    return 1;
  }
}

main()
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch(() => {
    process.exitCode = 1;
  });
