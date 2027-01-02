import type { Metadata } from "next";
import Link from "next/link";
import {
  ExternalLink,
  ShieldCheck,
  TreeDeciduous,
  TriangleAlert,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { getPublicGroveBySlug } from "@/lib/queries";
import { isStagingRuntime } from "@/lib/seo/environment";
import { cn } from "@/lib/utils";

export const revalidate = 300;

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ theme?: string | string[] }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  let grove = null;
  try {
    grove = await getPublicGroveBySlug(slug);
  } catch (error) {
    console.error("EMBED_GROVE_META_ERROR", error);
  }
  return {
    title: grove ? `${grove.name} — Verified Grove Impact` : "Grove Impact",
    description:
      "Verified reforestation ledger. Does not represent certified carbon credits or legal land ownership.",
    robots: { index: false, follow: false },
  };
}

export default async function EmbedGrovePage({
  params,
  searchParams,
}: PageProps) {
  const { slug } = await params;
  const query = await searchParams;
  const rawTheme = Array.isArray(query.theme) ? query.theme[0] : query.theme;
  const theme = rawTheme === "dark" ? "dark" : "light";
  const isStaging = isStagingRuntime();

  let grove = null;
  try {
    grove = await getPublicGroveBySlug(slug);
  } catch (error) {
    console.error("EMBED_GROVE_LOAD_ERROR", error);
  }

  if (!grove) {
    return (
      <main
        className={cn(
          "flex min-h-screen items-center justify-center bg-background p-4 text-foreground",
          theme === "dark" ? "dark" : "light",
        )}
      >
        <p className="text-sm text-muted-foreground">Grove not found.</p>
      </main>
    );
  }

  const targetPercent =
    grove.plantingTarget > 0
      ? Math.min(
          100,
          Math.round(
            (grove.metrics.verifiedPlantings / grove.plantingTarget) * 100,
          ),
        )
      : 0;

  return (
    <main
      className={cn(
        "flex min-h-screen flex-col bg-background p-4 text-foreground",
        theme === "dark" ? "dark" : "light",
      )}
    >
      <section className="mx-auto flex w-full max-w-md flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        {isStaging ? (
          <div className="flex items-center gap-1.5 border-b border-warning/40 bg-warning/15 px-3 py-1.5 text-xs font-medium text-foreground">
            <TriangleAlert
              className="size-3.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            Testnet Preview — Simulated data, not Pi Mainnet impact
          </div>
        ) : null}

        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="font-serif text-2xl font-semibold leading-tight tracking-tight text-card-foreground">
                {grove.name}
              </h1>
              {grove.orgName ? (
                <p className="text-xs font-medium text-muted-foreground">
                  {grove.orgName}
                </p>
              ) : null}
            </div>
            <span
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-primary"
              aria-hidden="true"
            >
              <TreeDeciduous className="size-4" />
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-end justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Verified plantings
              </p>
              <p className="text-sm font-semibold text-foreground tabular-nums">
                {grove.metrics.verifiedPlantings} / {grove.plantingTarget}
              </p>
            </div>
            <Progress
              value={targetPercent}
              aria-label={`${grove.name} planting target progress`}
            />
          </div>

          <dl className="grid grid-cols-2 gap-2 border-t border-border pt-3">
            <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
              <dt className="text-xs text-muted-foreground">
                90-day survival
              </dt>
              <dd className="font-serif text-2xl font-semibold leading-none text-foreground tabular-nums">
                {grove.metrics.survived90Days}
              </dd>
            </div>
            <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
              <dt className="text-xs text-muted-foreground">
                1-year matured
              </dt>
              <dd className="font-serif text-2xl font-semibold leading-none text-foreground tabular-nums">
                {grove.metrics.survived365Days}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck
                className="size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span>
                Verified reforestation ledger — not certified carbon credits.
              </span>
            </div>
            {isStaging ? <Badge variant="warning">Testnet</Badge> : null}
          </div>

          <Link
            href={`/groves/${grove.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            View full Grove ledger
            <ExternalLink className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
