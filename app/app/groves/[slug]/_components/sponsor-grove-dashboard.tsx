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
import {
  ErrorStateCard,
  MetricTile,
  PageHeader,
  StatusBadge,
} from "@/components/app/operate-primitives";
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
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/app/format";
import { getLocalBountyStatusMeta } from "@/lib/app/status-mappers";
import type { GroveDetail, GroveLinkedBounty } from "@/lib/groves/types";
import { BountyModeBadge } from "@/app/app/(geo-needed)/local-bounty/_components/bounty-mode-badge";

import { AuditPackDownloadButton } from "./audit-pack-download-button";
import { EditGroveForm } from "./edit-grove-form";
import { GroveEmbedSnippet } from "./grove-embed-snippet";

function DashboardLoading() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Grove dashboard"
        backHref="/app/groves"
        backLabel="Sponsor Groves"
        description="Loading Grove details..."
      />
      <div role="status" aria-label="Loading Grove dashboard" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[1, 2, 3, 4, 5].map((index) => (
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
}: {
  slug: string;
  baseUrl: string;
  accessToken: string;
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
                Launch Local Bounty in this Grove
              </Link>
            </Button>
            <AuditPackDownloadButton
              slug={grove.slug}
              accessToken={accessToken}
            />
            {grove.isPublic ? (
              <Button asChild variant="outline" className="min-h-11">
                <Link href={`/groves/${grove.slug}`}>
                  Public page
                  <ExternalLink className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <MetricTile
          label="Submitted Trees"
          value={grove.metrics.submittedTrees}
          sublabel="Recorded in this Grove"
        />
        <MetricTile
          label="Verified Plantings"
          value={grove.metrics.verifiedPlantings}
          sublabel={`Target ${grove.plantingTarget}`}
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
          label="Linked Bounties"
          value={grove.metrics.linkedBountiesCount}
          sublabel={`${grove.metrics.rolloverBountiesCount} auto-replant ${
            grove.metrics.rolloverBountiesCount === 1 ? "rollover" : "rollovers"
          }`}
        />
      </div>

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
              Linked Local Bounty campaigns
            </h2>
            <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
              Closing a campaign never removes it from this Grove. New rounds
              and Auto-Replant Rollovers inherit this Grove automatically.
            </p>
          </div>
          <Button asChild variant="outline" className="min-h-11">
            <Link href={`/app/local-bounty/create?groveId=${grove.id}`}>
              <Plus className="size-4" aria-hidden="true" />
              Add campaign
            </Link>
          </Button>
        </div>

        {grove.linkedBounties.length === 0 ? (
          <Empty className="border-solid bg-background">
            <EmptyHeader>
              <EmptyMedia variant="icon" aria-hidden="true">
                <Trees />
              </EmptyMedia>
              <EmptyTitle as="h2">No linked campaigns yet</EmptyTitle>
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
                      {bounty.mode === "SURVIVAL_ESCROW" ||
                      bounty.mode === "QUICK_PLANTING" ? (
                        <BountyModeBadge mode={bounty.mode} />
                      ) : null}
                      <span>π {bounty.totalBounty}</span>
                      <span>
                        {formatDate(bounty.startDate, { fallback: "—" })} –{" "}
                        {formatDate(bounty.endDate, { fallback: "—" })}
                      </span>
                    </div>
                  </div>
                  <Button asChild variant="outline" className="min-h-11 shrink-0">
                    <Link href={`/app/local-bounty/${bounty.id}`}>
                      Open campaign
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
        <h2 className="flex items-center gap-2 font-serif text-2xl font-semibold tracking-tight text-foreground">
          <RefreshCw className="size-5 text-primary" aria-hidden="true" />
          Auto-Replant Rollover tracker
        </h2>
        <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
          Empty survival tranches roll into tax-exempt Replant Local Bounties up
          to the campaign limit. Rollover children keep this Grove link.
        </p>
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

      <EditGroveForm
        key={`${grove.updatedAt}-${grove.name}-${grove.plantingTarget}`}
        grove={grove}
        accessToken={accessToken}
        onSaved={() => {
          void refetch();
        }}
      />

      <GroveEmbedSnippet slug={grove.slug} baseUrl={baseUrl} />
    </div>
  );
}

export function SponsorGroveDashboard({
  slug,
  baseUrl,
}: {
  slug: string;
  baseUrl: string;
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
        />
      )}
    </AuthGate>
  );
}
