import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, MapPinned, Sprout, Target } from "lucide-react";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { groveConfig } from "@/config/rules";
import { env } from "@/env.mjs";
import { getPublicGroves } from "@/lib/queries";
import type { GroveSummary } from "@/lib/groves/types";
import { buildGrovesDirectoryJsonLd } from "@/lib/seo/json-ld";

export const revalidate = 300;

const title = "Sponsor Groves";
const description =
  "Explore persistent sponsor Groves on Pi Mainnet: verified plantings, 90-day and 1-year survival counts, linked Local Bounties, and privacy-safe audit packs with standard map data (GeoJSON).";
const ogImage = {
  url: `/api/og?title=${encodeURIComponent(title)}&description=${encodeURIComponent(description)}`,
  width: 1200,
  height: 630,
  alt: title,
};

export const metadata: Metadata = {
  ...defaultMetadata,
  title,
  description,
  alternates: {
    canonical: "/groves",
  },
  openGraph: {
    ...ogMetadata,
    title,
    description,
    url: new URL("/groves", env.NEXT_PUBLIC_APP_URL).toString(),
    images: [ogImage],
  },
  twitter: {
    ...twitterMetadata,
    title,
    description,
    images: [ogImage],
  },
};

function progressPercent(grove: GroveSummary): number {
  if (grove.plantingTarget <= 0) return 0;
  return Math.min(
    100,
    Math.round((grove.metrics.verifiedPlantings / grove.plantingTarget) * 100),
  );
}

export default async function PublicGrovesPage() {
  let groves: GroveSummary[] = [];
  let grovesLoaded = false;
  try {
    groves = await getPublicGroves(60);
    grovesLoaded = true;
  } catch (error) {
    console.error("PUBLIC_GROVES_LOAD_ERROR", error);
  }

  return (
    <div className="flex w-full flex-col">
      <JsonLd
        data={buildGrovesDirectoryJsonLd(
          env.NEXT_PUBLIC_APP_URL,
          grovesLoaded ? groves.length : undefined,
        )}
      />
      <section className="border-b border-border bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
          <Breadcrumbs
            items={[{ label: "Home", href: "/" }, { label: "Sponsor Groves" }]}
          />
          <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex max-w-[62ch] flex-col gap-3">
              <h1 className="font-serif text-[clamp(2.5rem,7vw,4rem)] font-semibold leading-[1.04] tracking-[-0.025em] text-foreground">
                Sponsor Groves
              </h1>
              <p className="text-base leading-relaxed text-muted-foreground">
                Persistent reforestation pages that keep their Trees, Local
                Bounties, and replant rollovers together in one verifiable
                ledger.
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Verified reforestation ledger — not certified carbon credits or
                legal land ownership.
              </p>
            </div>
            <div className="flex flex-col gap-2 lg:items-end">
              <p className="max-w-[36ch] text-xs leading-relaxed text-muted-foreground lg:text-right">
                Sponsor eligibility: Trust Score ≥{" "}
                {groveConfig.minCreatorTrustScore} or Admin. No Pi creation fee.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button asChild className="min-h-11">
                  <Link href="/app/groves">
                    <Sprout className="size-4" aria-hidden="true" />
                    Sponsor a Grove
                  </Link>
                </Button>
                <Button asChild variant="outline" className="min-h-11">
                  <Link href="/trees">
                    Explore Trees
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-secondary/35">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          {groves.length === 0 ? (
            <Empty className="border-solid bg-card">
              <EmptyHeader>
                <EmptyMedia variant="icon" aria-hidden="true">
                  <Target />
                </EmptyMedia>
                <EmptyTitle as="h2">No public Groves yet</EmptyTitle>
                <EmptyDescription>
                  Sponsor Groves appear here once a sponsor with a Trust Score of
                  at least {groveConfig.minCreatorTrustScore} publishes one and
                  links verified Trees or Local Bounties.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild variant="outline" className="min-h-11">
                  <Link href="/app/groves">Open Sponsor Groves</Link>
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {groves.map((grove) => {
                const percent = progressPercent(grove);
                return (
                  <Link
                    key={grove.id}
                    href={`/groves/${grove.slug}`}
                    className="group block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <Card className="flex h-full flex-col gap-4 p-5 transition-colors group-hover:border-primary/60 group-hover:bg-muted/40">
                      <div className="flex flex-col gap-1.5">
                        <h2 className="font-serif text-2xl font-semibold leading-tight tracking-tight text-card-foreground">
                          {grove.name}
                        </h2>
                        {grove.orgName ? (
                          <p className="text-xs font-medium text-muted-foreground">
                            {grove.orgName}
                          </p>
                        ) : null}
                        {grove.description ? (
                          <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                            {grove.description}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground tabular-nums">
                            {grove.metrics.verifiedPlantings} /{" "}
                            {grove.plantingTarget} verified
                          </span>
                          <span className="tabular-nums">{percent}%</span>
                        </div>
                        <Progress
                          value={percent}
                          aria-label={`${grove.name} planting target progress`}
                        />
                      </div>

                      <dl className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs">
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-muted-foreground">
                            90-day survival
                          </dt>
                          <dd className="font-semibold text-foreground tabular-nums">
                            {grove.metrics.survived90Days}
                          </dd>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-muted-foreground">
                            1-year matured
                          </dt>
                          <dd className="font-semibold text-foreground tabular-nums">
                            {grove.metrics.survived365Days}
                          </dd>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-muted-foreground">
                            Neighborhood areas
                          </dt>
                          <dd className="font-semibold text-foreground tabular-nums">
                            {grove.metrics.h3CellCount}{" "}
                            {grove.metrics.h3CellCount === 1
                              ? "area"
                              : "areas"}
                          </dd>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-muted-foreground">
                            Linked bounties
                          </dt>
                          <dd className="font-semibold text-foreground tabular-nums">
                            {grove.metrics.linkedBountiesCount}
                          </dd>
                        </div>
                      </dl>

                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
                        <Badge variant="neutral" className="tabular-nums">
                          <MapPinned className="size-3.5" aria-hidden="true" />
                          {grove.metrics.h3CellCount} neighborhood{" "}
                          {grove.metrics.h3CellCount === 1 ? "area" : "areas"}
                        </Badge>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                          View Grove
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
