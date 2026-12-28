import { knowledgeIndexer } from "@/lib/ai";

type CliOptions = Readonly<{
  mode: "repo" | "sitemap";
  siteUrl?: string;
  dryRun: boolean;
}>;

function parseArgs(argv: readonly string[]): CliOptions | null {
  let mode: "repo" | "sitemap" = "repo";
  let siteUrl: string | undefined;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg.startsWith("--site=")) {
      const value = arg.slice("--site=".length).trim();
      if (value.length === 0) {
        console.error(
          "Invalid --site= value: expected a non-empty sitemap URL",
        );
        return null;
      }
      mode = "sitemap";
      siteUrl = value;
    } else if (/^https?:\/\//i.test(arg)) {
      mode = "sitemap";
      siteUrl = arg;
    }
  }

  return {
    mode,
    ...(siteUrl !== undefined ? { siteUrl } : {}),
    dryRun,
  };
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2));
  if (options === null) {
    return 1;
  }
  const { mode, siteUrl, dryRun } = options;

  try {
    const report = await knowledgeIndexer.reindex({
      mode,
      ...(siteUrl !== undefined ? { siteUrl } : {}),
      dryRun,
    });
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
  .catch((error) => {
    console.error("AI knowledge re-index failed unexpectedly:", error);
    process.exitCode = 1;
  });
