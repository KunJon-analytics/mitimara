"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ExternalLink,
  Plus,
  RefreshCw,
  Trees,
} from "lucide-react";

import { AuthGate } from "@/components/app/auth-gate";
import { InfoPopover } from "@/components/app/info-surface";
import {
  ErrorStateCard,
  MetricTile,
  PageHeader,
  StatusBadge,
} from "@/components/app/operate-primitives";
import { ShareGroveButton } from "@/components/groves/share-grove-button";
import { GroveTerritoryMap } from "@/components/groves/grove-territory-map";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/app/format";
import { getLocalBountyStatusMeta } from "@/lib/app/status-mappers";
import type { GroveDetail, GroveLinkedBounty } from "@/lib/groves/types";
import { BountyModeBadge } from "@/app/app/(geo-needed)/local-bounty/_components/bounty-mode-badge";

import { AuditPackDownloadButton } from "./audit-pack-download-button";
import { EditGroveForm } from "./edit-grove-form";
import { GroveEmbedSnippet } from "./grove-embed-snippet";

const RECENT_TREES_LIMIT = 12;

function DashboardLoading() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Grove dashboard"
        backHref="/app/groves"
        backLabel="Sponsor Groves"
        description="Loading Grove details..."
      />
      <Skeleton className="h-28 w-full rounded-xl" />
      <div
        role="status"
        aria-label="Loading Grove dashboard"
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        {[1, 2, 3, 4].map((index) => (
          <Skeleton key={index} className="h-28 w-full rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

function bountyStatusMeta(bounty: GroveLinkedBounty) {
  return getLocalBountyStatusMeta({
    startDate: new Date(bounty.startDate),
    endDate: new Date(bounty.endDate),
    paymentId: bounty.paymentId,
  });
}

function SponsorGroveContent({
  slug,
  baseUrl,
  accessToken,
  isStaging,
}: {
  slug: string;
  baseUrl: string;
  accessToken: string;
  isStaging: boolean;
}) {
  const { data, isPending, error, refetch } = useQuery<GroveDetail>({
    queryKey: ["sponsor-grove", slug],
    queryFn: async () => {
      const response = await fetch(`/api/me/groves/${slug}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) {
        throw new Error("Grove not found or you do not sponsor it");
      }
      return (await response.json()) as GroveDetail;
    },
  });

  if (isPending) {
    return <DashboardLoading />;
  }

  if (error || !data) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          title="Grove dashboard"
          backHref="/app/groves"
          backLabel="Sponsor Groves"
        />
        <ErrorStateCard
          title="Unable to load this Grove"
          description="The Grove does not exist, is private to another sponsor, or could not be loaded. Check the link and try again."
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const grove = data;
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
  const recentTrees = [...grove.trees]
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
    .slice(0, RECENT_TREES_LIMIT);
  const totalTrees = grove.trees.length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={grove.name}
        backHref="/app/groves"
        backLabel="Sponsor Groves"
        description={
          grove.orgName
            ? `${grove.orgName} · Sponsor dashboard`
            : "Sponsor dashboard"
        }
        actions={
          <>
            <Button asChild className="min-h-11">
              <Link href={`/app/local-bounty/create?groveId=${grove.id}`}>
                <Plus className="size-4" aria-hidden="true" />
                Launch Local Bounty
              </Link>
            </Button>
            <AuditPackDownloadButton
              slug={grove.slug}
              accessToken={accessToken}
            />
            {grove.isPublic ? (
              <ShareGroveButton
                slug={grove.slug}
                name={grove.name}
                label="Share public link"
                className="min-h-11"
              />
            ) : null}
            {grove.isPublic ? (
              <Button asChild variant="outline" className="min-h-11">
                <Link href={`/groves/${grove.slug}`}>
                  View public page
                  <ExternalLink className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="-mt-3 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={grove.isPublic ? "success" : "neutral"}>
            {grove.isPublic ? "Public" : "Private"}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {grove.isPublic
              ? "Listed on the public Grove page and available for embeds."
              : "Visible only to you and Admins."}
          </span>
        </div>
        {grove.description ? (
          <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
            {grove.description}
          </p>
        ) : null}
      </div>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-lg border border-border bg-card p-1 sm:inline-grid sm:w-auto">
          <TabsTrigger
            value="overview"
            className="min-h-11 rounded-lg px-3 data-[state=active]:shadow-none"
          >
            Overview
          </TabsTrigger>
          <TabsTrigger
            value="settings"
            className="min-h-11 rounded-lg px-3 data-[state=active]:shadow-none"
          >
            Settings
          </TabsTrigger>
          <TabsTrigger
            value="embed"
            className="min-h-11 rounded-lg px-3 data-[state=active]:shadow-none"
          >
            Embed &amp; Audit
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <div className="flex flex-col gap-4">
            <Card className="flex flex-col gap-3 p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                    Planting target
                  </h2>
                  <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
                    {grove.metrics.verifiedPlantings} /{" "}
                    {grove.plantingTarget} verified plantings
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

            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <MetricTile
                label="Submitted trees"
                value={grove.metrics.submittedTrees}
                sublabel="Recorded in this Grove"
              />
              <MetricTile
                label="90-day survival"
                value={grove.metrics.survived90Days}
                sublabel="Passed the 90-day check"
                accent="success"
              />
              <MetricTile
                label="1-year matured"
                value={grove.metrics.survived365Days}
                sublabel="Passed the 1-year check"
                accent="success"
              />
              <MetricTile
                label="Linked Local Bounties"
                value={grove.metrics.linkedBountiesCount}
                sublabel={`${grove.metrics.rolloverBountiesCount} auto-replant ${
                  grove.metrics.rolloverBountiesCount === 1
                    ? "rollover"
                    : "rollovers"
                }`}
              />
            </div>

            <Card className="flex flex-col gap-4 p-5">
              <div className="flex flex-col gap-1">
                <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  Territory map
                </h2>
                <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                  Read-only preview of this Grove&apos;s target area and
                  coverage. Private Trees stay at approximate privacy zones.
                </p>
              </div>
              <GroveTerritoryMap grove={grove} />
            </Card>

            <Card className="flex flex-col gap-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                    Linked Local Bounties
                  </h2>
                  <InfoPopover
                    label="About linked Local Bounties"
                    title="Linked Local Bounties"
                    align="start"
                  >
                    <p>
                      Closing a Local Bounty never removes it from this Grove.
                      New rounds and Auto-Replant Rollovers inherit this Grove
                      automatically.
                    </p>
                  </InfoPopover>
                </div>
                <Button asChild variant="outline" className="min-h-11">
                  <Link href={`/app/local-bounty/create?groveId=${grove.id}`}>
                    <Plus className="size-4" aria-hidden="true" />
                    Add Local Bounty
                  </Link>
                </Button>
              </div>

              {grove.linkedBounties.length === 0 ? (
                <Empty className="border-solid bg-background">
                  <EmptyHeader>
                    <EmptyMedia variant="icon" aria-hidden="true">
                      <Trees />
                    </EmptyMedia>
                    <EmptyTitle as="h3">
                      No linked Local Bounties yet
                    </EmptyTitle>
                    <EmptyDescription>
                      Launch a Local Bounty inside this Grove so planters and
                      verifiers can grow its verified ledger.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <ul className="flex flex-col gap-3">
                  {grove.linkedBounties.map((bounty) => {
                    const statusMeta = bountyStatusMeta(bounty);
                    return (
                      <li
                        key={bounty.id}
                        className="flex flex-col gap-3 rounded-lg border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 flex-col gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/app/local-bounty/${bounty.id}`}
                              className="text-sm font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                            >
                              {bounty.title}
                            </Link>
                            <StatusBadge tone={statusMeta.tone}>
                              {statusMeta.label}
                            </StatusBadge>
                            {bounty.isRollover ? (
                              <Badge variant="pi" className="tabular-nums">
                                Replant #{bounty.rolloverCycle}
                              </Badge>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                            <BountyModeBadge
                              mode={
                                bounty.mode === "SURVIVAL_ESCROW"
                                  ? "SURVIVAL_ESCROW"
                                  : "QUICK_PLANTING"
                              }
                            />
                            <span>π {bounty.totalBounty}</span>
                            <span>
                              {formatDate(bounty.startDate, { fallback: "—" })} –{" "}
                              {formatDate(bounty.endDate, { fallback: "—" })}
                            </span>
                          </div>
                        </div>
                        <Button
                          asChild
                          variant="outline"
                          className="min-h-11 shrink-0"
                        >
                          <Link href={`/app/local-bounty/${bounty.id}`}>
                            Open Local Bounty
                            <ArrowRight className="size-4" aria-hidden="true" />
                          </Link>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card className="flex flex-col gap-3 p-5">
              <div className="flex items-center gap-1.5">
                <h2 className="flex items-center gap-2 font-serif text-2xl font-semibold tracking-tight text-foreground">
                  <RefreshCw className="size-5 text-primary" aria-hidden="true" />
                  Auto-Replant Rollovers
                </h2>
                <InfoPopover
                  label="About Auto-Replant Rollovers"
                  title="Auto-Replant Rollovers"
                  align="start"
                >
                  <p>
                    Empty survival tranches roll into tax-exempt Replant Local
                    Bounties up to the Local Bounty limit. Rollover rounds keep
                    this Grove link.
                  </p>
                </InfoPopover>
              </div>
              {grove.rolloverBounties.length === 0 ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  No Auto-Replant Rollover rounds yet for this Grove.
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-background text-sm">
                  {grove.rolloverBounties.map((bounty) => (
                    <li
                      key={bounty.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="font-medium text-foreground">
                          {bounty.title}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          Cycle {bounty.rolloverCycle} of{" "}
                          {bounty.maxRolloverCycles} · from{" "}
                          {bounty.rolledFromStage ?? "stage"}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-foreground tabular-nums">
                        π {bounty.totalBounty}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="flex flex-col gap-4 p-5">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                    Recent Trees
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                    {totalTrees > recentTrees.length
                      ? `Showing the ${recentTrees.length} newest of ${totalTrees} Trees in this Grove.`
                      : `${totalTrees} ${totalTrees === 1 ? "Tree" : "Trees"} in this Grove.`}
                  </p>
                </div>
              </div>
              {recentTrees.length === 0 ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Trees planted in a Local Bounty linked to this Grove will
                  appear here.
                </p>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {recentTrees.map((tree) => (
                    <li key={tree.id}>
                      <Link
                        href={`/app/tree/${tree.id}`}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-3 transition-colors hover:border-primary/60 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      >
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {tree.speciesName?.trim() || "Tree"}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {tree.zoneCode}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {formatDate(tree.createdAt, { fallback: "—" })}
                          </span>
                        </span>
                        <Badge
                          variant={tree.isAuthentic ? "success" : "neutral"}
                          className="shrink-0"
                        >
                          {tree.isAuthentic ? "Verified" : tree.status}
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </TabsContent>

        <TabsContent
          value="settings"
          forceMount
          className="mt-4 data-[state=inactive]:hidden"
        >
          <EditGroveForm
            grove={grove}
            accessToken={accessToken}
            onSaved={() => {
              void refetch();
            }}
          />
        </TabsContent>

        <TabsContent
          value="embed"
          forceMount
          className="mt-4 data-[state=inactive]:hidden"
        >
          <div className="flex flex-col gap-4">
            <GroveEmbedSnippet
              slug={grove.slug}
              baseUrl={baseUrl}
              isPublic={grove.isPublic}
              isStaging={isStaging}
            />
            <Card className="flex flex-col gap-3 p-5">
              <div className="flex flex-col gap-1">
                <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  Audit pack
                </h2>
                <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                  Download Grove metrics, verified milestone photos, and a
                  standard map data file (GeoJSON). Private Trees are exported
                  as approximate privacy zones, never exact coordinates.
                </p>
              </div>
              <div>
                <AuditPackDownloadButton
                  slug={grove.slug}
                  accessToken={accessToken}
                />
              </div>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function SponsorGroveDashboard({
  slug,
  baseUrl,
  isStaging,
}: {
  slug: string;
  baseUrl: string;
  isStaging: boolean;
}) {
  return (
    <AuthGate
      title="Sign in to open this Grove dashboard"
      description="Sign in with Pi Browser to manage your Grove, launch Local Bounties, and download audit packs."
      redirect={`/app/groves/${slug}`}
      loadingFallback={<DashboardLoading />}
    >
      {({ accessToken }) => (
        <SponsorGroveContent
          slug={slug}
          baseUrl={baseUrl}
          accessToken={accessToken}
          isStaging={isStaging}
        />
      )}
    </AuthGate>
  );
}
