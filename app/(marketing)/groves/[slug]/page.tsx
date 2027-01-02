import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  Coins,
  Download,
  Hexagon,
  MapPinned,
  Target,
  TreeDeciduous,
} from "lucide-react";

import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import { MetricTile, StatusBadge } from "@/components/app/operate-primitives";
import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { ShareGroveButton } from "@/components/groves/share-grove-button";
import { DynamicMapWithRadius } from "@/components/map/dynamic-maps";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { env } from "@/env.mjs";
import { formatDate } from "@/lib/app/format";
import { getLocalBountyStatusMeta } from "@/lib/app/status-mappers";
import {
  cellsToGeoJsonBoundary,
  computeGeoJsonBoundsSummary,
  resolvePublicGroveCenter,
} from "@/lib/geo/h3";
import type { GroveDetail, GroveLinkedBounty } from "@/lib/groves/types";
import { getPublicGroveBySlug } from "@/lib/queries";
import { buildGroveJsonLd } from "@/lib/seo/json-ld";
import { BountyModeBadge } from "@/app/app/(geo-needed)/local-bounty/_components/bounty-mode-badge";

export const revalidate = 300;

type PageProps = {
  params: Promise<{ slug: string }>;
};

function resolveGroveBoundary(grove: GroveDetail) {
  if (grove.boundaryGeoJson) return grove.boundaryGeoJson;
  if (grove.h3Coverage.length === 0) return null;
  try {
    return cellsToGeoJsonBoundary(grove.h3Coverage);
  } catch {
    return null;
  }
}

function bountyStatusMeta(bounty: GroveLinkedBounty) {
  return getLocalBountyStatusMeta({
    startDate: new Date(bounty.startDate),
    endDate: new Date(bounty.endDate),
    paymentId: bounty.paymentId,
  });
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  let grove = null;
  try {
    grove = await getPublicGroveBySlug(slug);
  } catch (error) {
    console.error("PUBLIC_GROVE_META_ERROR", error);
  }

  if (!grove || !grove.isPublic) {
    return {
      ...defaultMetadata,
      title: "Grove Not Found",
      robots: { index: false, follow: false },
    };
  }

  const title = `${grove.name} | Sponsor Grove`;
  const description = `${
    grove.orgName ? `${grove.orgName} — ` : ""
  }${grove.metrics.verifiedPlantings} verified plantings toward a ${
    grove.plantingTarget
  } tree target, with ${
    grove.metrics.survived90Days
  } 90-day survivors and ${
    grove.metrics.survived365Days
  } 1-year matured Trees. Verified reforestation ledger, not certified carbon credits.`;
  const ogImage = `/api/og?title=${encodeURIComponent(
    grove.name,
  )}&description=${encodeURIComponent(description)}`;

  return {
    ...defaultMetadata,
    title,
    description,
    alternates: { canonical: `/groves/${grove.slug}` },
    openGraph: {
      ...ogMetadata,
      title,
      description,
      images: [ogImage],
    },
    twitter: {
      ...twitterMetadata,
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function PublicGroveDetailPage({ params }: PageProps) {
  const { slug } = await params;
  let grove = null;
  try {
    grove = await getPublicGroveBySlug(slug);
  } catch (error) {
    console.error("PUBLIC_GROVE_LOAD_ERROR", error);
  }

  if (!grove || !grove.isPublic) notFound();

  const boundary = resolveGroveBoundary(grove);
  const bounds = boundary ? computeGeoJsonBoundsSummary(boundary) : null;
  const publicCenter = resolvePublicGroveCenter({
    centerLatitude: grove.centerLatitude,
    centerLongitude: grove.centerLongitude,
    h3Coverage: grove.h3Coverage,
    isPublicExactPin: grove.isPublicExactPin,
  });
  const mapCenter = {
    lat:
      bounds?.centerLatitude ??
      publicCenter?.latitude ??
      grove.centerLatitude,
    lng:
      bounds?.centerLongitude ??
      publicCenter?.longitude ??
      grove.centerLongitude,
  };
  const mapRadius = bounds?.radiusKm ?? 1;
  const targetPercent =
    grove.plantingTarget > 0
      ? Math.min(
          100,
          Math.round(
            (grove.metrics.verifiedPlantings / grove.plantingTarget) * 100,
          ),
        )
      : 0;
  const remainingToTarget = Math.max(
    0,
    grove.plantingTarget - grove.metrics.verifiedPlantings,
  );

  return (
    <div className="flex w-full flex-col">
      {grove.isPublic ? (
        <JsonLd
          data={buildGroveJsonLd(
            {
              slug: grove.slug,
              name: grove.name,
              orgName: grove.orgName,
              description: grove.description,
              plantingTarget: grove.plantingTarget,
              centerLatitude: publicCenter?.latitude ?? grove.centerLatitude,
              centerLongitude: publicCenter?.longitude ?? grove.centerLongitude,
              h3Coverage: grove.h3Coverage,
              isPublicExactPin: grove.isPublicExactPin,
              metrics: grove.metrics,
            },
            env.NEXT_PUBLIC_APP_URL,
          )}
        />
      ) : null}
      <section className="border-b border-border bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
          <Breadcrumbs
            items={[
              { label: "Home", href: "/" },
              { label: "Sponsor Groves", href: "/groves" },
              { label: grove.name },
            ]}
          />

          <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex max-w-[62ch] flex-col gap-3">
              <h1 className="font-serif text-[clamp(2.5rem,7vw,4rem)] font-semibold leading-[1.04] tracking-[-0.025em] text-foreground">
                {grove.name}
              </h1>
              {grove.orgName ? (
                <p className="text-sm font-medium text-muted-foreground">
                  {grove.orgName}
                </p>
              ) : null}
              {grove.description ? (
                <p className="text-base leading-relaxed text-muted-foreground">
                  {grove.description}
                </p>
              ) : null}
              <p className="text-xs leading-relaxed text-muted-foreground">
                Verified reforestation ledger — not certified carbon credits.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant="outline" className="min-h-11">
                <a
                  href={`/api/groves/${grove.slug}/audit-pack`}
                  download={`mitimara-grove-${grove.slug}-audit-pack.json`}
                >
                  <Download className="size-4" aria-hidden="true" />
                  Download Audit Pack (JSON)
                </a>
              </Button>
              <ShareGroveButton slug={grove.slug} name={grove.name} />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="tabular-nums">
              <Hexagon className="size-4" aria-hidden="true" />
              {grove.metrics.h3CellCount} H3{" "}
              {grove.metrics.h3CellCount === 1 ? "cell" : "cells"}
            </Badge>
            <Badge variant="neutral" className="tabular-nums">
              <Target className="size-4" aria-hidden="true" />
              {grove.metrics.linkedBountiesCount} linked{" "}
              {grove.metrics.linkedBountiesCount === 1
                ? "campaign"
                : "campaigns"}
            </Badge>
            {grove.metrics.rolloverBountiesCount > 0 ? (
              <Badge variant="pi" className="tabular-nums">
                {grove.metrics.rolloverBountiesCount} Auto-Replant{" "}
                {grove.metrics.rolloverBountiesCount === 1
                  ? "rollover"
                  : "rollovers"}
              </Badge>
            ) : null}
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
            <MetricTile
              label="Submitted Trees"
              value={grove.metrics.submittedTrees}
              sublabel="Recorded in this Grove"
            />
            <MetricTile
              label="Verified Plantings"
              value={grove.metrics.verifiedPlantings}
              sublabel="Passed planting verification"
              accent="success"
            />
            <MetricTile
              label="90-Day Survival"
              value={grove.metrics.survived90Days}
              sublabel="Passed the 90-day check"
              accent="success"
            />
            <MetricTile
              label="1-Year Matured"
              value={grove.metrics.survived365Days}
              sublabel="Passed the 1-year check"
              accent="success"
            />
            <MetricTile
              label="Active Participants"
              value={grove.metrics.activeParticipants}
              sublabel="Planters in this Grove"
            />
          </div>

          <Card className="mt-6 flex flex-col gap-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  Planting target
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
                  {grove.metrics.verifiedPlantings} verified of{" "}
                  {grove.plantingTarget} target
                </p>
              </div>
              <span className="font-serif text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                {targetPercent}%
              </span>
            </div>
            <Progress
              value={targetPercent}
              aria-label={`${grove.name} planting target progress`}
            />
            <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
              {remainingToTarget > 0
                ? `${remainingToTarget} verified plantings remaining to reach the target.`
                : "Planting target reached."}
            </p>
          </Card>
        </div>
      </section>

      <section className="border-b border-border bg-secondary/35">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="flex flex-col gap-4 p-5 sm:p-6">
              <div className="flex flex-col gap-1">
                <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  H3 territory map
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Grove coverage is drawn from its Res-8 territory cells. Private
                  Trees appear only at approximate H3 Res-9 zones, and the Grove
                  center stays approximate unless public exact pin is enabled.
                </p>
              </div>
              <div className="h-72 w-full overflow-hidden rounded-lg border border-border sm:h-80">
                <DynamicMapWithRadius
                  center={mapCenter}
                  radius={mapRadius}
                  boundaryGeoJson={boundary}
                />
              </div>
            </Card>

            <Card className="flex flex-col gap-4 p-5 sm:p-6">
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
                  <dt className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPinned className="size-3.5" aria-hidden="true" />
                    Grove slug
                  </dt>
                  <dd className="font-mono text-xs text-foreground">
                    /groves/{grove.slug}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
                  <dt className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <TreeDeciduous className="size-3.5" aria-hidden="true" />
                    Public Trees listed
                  </dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {grove.trees.length}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
                  <dt className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Calendar className="size-3.5" aria-hidden="true" />
                    Created
                  </dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {formatDate(grove.createdAt, { fallback: "—" })}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3">
                  <dt className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Coins className="size-3.5" aria-hidden="true" />
                    Linked bounties
                  </dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {grove.linkedBounties.length}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3">
                <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Download className="size-4 text-primary" aria-hidden="true" />
                  Privacy-safe audit pack
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Export Grove metrics, verified milestone photos, and RFC 7946
                  GeoJSON features. Private Trees are exported as H3 Res-9
                  polygons, never exact coordinates.
                </p>
                <div>
                  <Button asChild variant="outline" className="min-h-11">
                    <a
                      href={`/api/groves/${grove.slug}/audit-pack`}
                      download={`mitimara-grove-${grove.slug}-audit-pack.json`}
                    >
                      Download Audit Pack (JSON)
                    </a>
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="mb-6 flex flex-col gap-1">
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Local Bounty campaigns
            </h2>
            <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
              Campaigns attached to this Grove stay linked across closes and
              Auto-Replant Rollovers.
            </p>
          </div>

          {grove.linkedBounties.length === 0 ? (
            <Empty className="border-solid bg-card">
              <EmptyHeader>
                <EmptyTitle as="h2">No linked campaigns yet</EmptyTitle>
                <EmptyDescription>
                  This Grove does not have a Local Bounty round attached yet.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {grove.linkedBounties.map((bounty) => {
                const statusMeta = bountyStatusMeta(bounty);
                return (
                  <Card key={bounty.id} className="flex flex-col gap-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <Link
                        href={`/app/local-bounty/${bounty.id}`}
                        className="text-lg font-semibold leading-tight tracking-tight text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      >
                        {bounty.title}
                      </Link>
                      <StatusBadge tone={statusMeta.tone}>
                        {statusMeta.label}
                      </StatusBadge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {bounty.mode === "SURVIVAL_ESCROW" ||
                      bounty.mode === "QUICK_PLANTING" ? (
                        <BountyModeBadge mode={bounty.mode} className="w-fit" />
                      ) : null}
                      {bounty.isRollover ? (
                        <Badge variant="pi" className="tabular-nums">
                          Auto-Replant #{bounty.rolloverCycle}
                        </Badge>
                      ) : null}
                    </div>
                    <dl className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs">
                      <div className="flex flex-col gap-0.5">
                        <dt className="text-muted-foreground">Pi pool</dt>
                        <dd className="font-medium text-foreground tabular-nums">
                          π {bounty.totalBounty}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <dt className="text-muted-foreground">Dates</dt>
                        <dd className="text-foreground tabular-nums">
                          {formatDate(bounty.startDate, { fallback: "—" })} –{" "}
                          {formatDate(bounty.endDate, { fallback: "—" })}
                        </dd>
                      </div>
                      {bounty.rolledFromBountyId ? (
                        <div className="col-span-2 flex flex-col gap-0.5">
                          <dt className="text-muted-foreground">
                            Rollover source
                          </dt>
                          <dd className="text-foreground">
                            {bounty.rolledFromStage ?? "stage"} from{" "}
                            <Link
                              href={`/app/local-bounty/${bounty.rolledFromBountyId}`}
                              className="font-medium underline underline-offset-2"
                            >
                              parent round
                            </Link>
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </Card>
                );
              })}
            </div>
          )}

          {grove.rolloverBounties.length > 0 ? (
            <div className="mt-6 flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
              <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
                Auto-Replant Rollover history
              </h3>
              <ul className="flex flex-col divide-y divide-border text-sm">
                {grove.rolloverBounties.map((bounty) => (
                  <li
                    key={bounty.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <span className="font-medium text-foreground">
                      {bounty.title}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Replant #{bounty.rolloverCycle} ·{" "}
                      {bounty.rolledFromStage ?? "stage"} · π{" "}
                      {bounty.totalBounty}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>

      <section className="border-b border-border bg-secondary/35">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <div className="mb-6 flex flex-col gap-1">
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Trees in this Grove
            </h2>
            <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
              Every Tree location is filtered through H3 Res-9 privacy. Private
              Trees show only their approximate zone.
            </p>
          </div>

          {grove.trees.length === 0 ? (
            <Empty className="border-solid bg-card">
              <EmptyHeader>
                <EmptyTitle as="h2">No public Trees yet</EmptyTitle>
                <EmptyDescription>
                  Trees planted inside this Grove will appear here once
                  recorded.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {grove.trees.map((tree) => (
                <li key={tree.id}>
                  <Link
                    href={`/trees/${tree.id}`}
                    className="group block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <Card className="flex h-full flex-col gap-2 p-4 transition-colors group-hover:border-primary/60 group-hover:bg-muted/40">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-card-foreground">
                          {tree.speciesName?.trim() || "Tree"}
                        </h3>
                        <Badge
                          variant={tree.isAuthentic ? "success" : "neutral"}
                        >
                          {tree.isAuthentic ? "Verified" : tree.status}
                        </Badge>
                      </div>
                      <p className="font-mono text-xs text-muted-foreground tabular-nums">
                        {tree.zoneCode}
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {tree.coordinatePrecision === "exact"
                          ? "Public exact pin"
                          : "Approximate H3 Res-9 zone"}
                      </p>
                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-2 text-xs text-muted-foreground tabular-nums">
                        <span>
                          {formatDate(tree.createdAt, { fallback: "—" })}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-primary">
                          View Tree
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </Card>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="border-b border-border bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-1">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
              Sponsor your own Grove
            </h2>
            <p className="max-w-[58ch] text-sm leading-relaxed text-muted-foreground">
              Group Local Bounty rounds under a persistent ledger with a
              sponsor dashboard and privacy-safe audit pack.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild className="min-h-11">
              <Link href="/app/groves">
                Sponsor Groves
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/groves">All Groves</Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
