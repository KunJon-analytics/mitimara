"use client";

import { Suspense } from "react";
import Link from "next/link";
import { Archive, ArrowRight } from "lucide-react";

import {
  AuthGateCard,
  ErrorStateCard,
  PageHeader,
} from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { epochEconomyConfig } from "@/config/rules";
import useProfileRewards from "@/hooks/queries/use-profile-rewards";
import { ExchangeDataTable } from "./_components/exchange-data-table";

function PointExchangeContent() {
  const { session, isPending } = useCurrentSession();
  const { data, isLoading, error, refetch } = useProfileRewards();

  if (isPending) {
    return <PointExchangeSkeleton />;
  }

  if (!session.isLoggedIn) {
    return (
      <AuthGateCard
        title="Sign in to view your exchange archive"
        description="Sign in with Pi Browser to see your old Points Exchange records. This archive is read-only."
        redirect="/app/exchange/ecosystem"
      />
    );
  }

  if (isLoading) {
    return <PointExchangeSkeleton />;
  }

  if (error || !data) {
    return (
      <ErrorStateCard
        title="Unable to load your exchange archive"
        description="We could not load your old Points Exchange records. Check your connection and try again."
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  const { points, exchangeHistory } = data;
  const epochDays = epochEconomyConfig.epochDurationDays;
  const potReleasePct = Math.round(
    epochEconomyConfig.potReleaseFraction * 100,
  );

  return (
    <div className="space-y-4">
      <section
        aria-labelledby="legacy-exchange-banner-heading"
        className="flex flex-col gap-4 rounded-sm border border-primary/40 bg-card p-5 text-card-foreground sm:flex-row sm:items-start sm:justify-between"
      >
        <div className="flex items-start gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-muted text-primary"
            aria-hidden="true"
          >
            <Archive className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-1.5">
            <h2
              id="legacy-exchange-banner-heading"
              className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground"
            >
              Read-only legacy archive
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              The old Points Exchange has ended, so no new exchanges can be
              made. Pi rewards now pay out through {epochDays}-day cycles: each
              cycle uses up to {potReleasePct}% of each active pool, plus
              staged payouts for Local Bounties. Read the{" "}
              <Link
                href="/docs/points-and-rewards"
                className="font-medium text-foreground underline underline-offset-2"
              >
                points and rewards rules
              </Link>{" "}
              for details.
            </p>
          </div>
        </div>
        <Button asChild className="min-h-11 shrink-0">
          <Link href="/app/rewards">
            Open Rewards
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      </section>

      <section
        aria-labelledby="legacy-balance-heading"
        className="space-y-4 rounded-sm border border-border bg-card p-5 text-card-foreground"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h2
              id="legacy-balance-heading"
              className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground"
            >
              Operational Points Balance
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
              Points are now used for planting, checking trees, creating Local
              Bounties, and asking for tree tips. They no longer convert
              directly to Pi through the old Points Exchange.
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="font-display text-3xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
              {points}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Operational points
            </p>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="exchange-history-heading"
        className="space-y-4 rounded-sm border border-border bg-card p-5 text-card-foreground"
      >
        <div className="space-y-1">
          <h2
            id="exchange-history-heading"
            className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground"
          >
            Points Exchange History
          </h2>
          <p className="text-sm text-muted-foreground">
            Old Points Exchange records are kept here as a read-only record.
          </p>
        </div>
        <ExchangeDataTable data={exchangeHistory} />
      </section>
    </div>
  );
}

export default function PointExchangeArchivePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Points Exchange Archive"
        backHref="/app/rewards"
        backLabel="Rewards"
        description="A read-only look back at old Points Exchange records. New Pi rewards pay out through 28-day cycles."
      />
      <Suspense fallback={<PointExchangeSkeleton />}>
        <PointExchangeContent />
      </Suspense>
    </div>
  );
}

function PointExchangeSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Points Exchange Archive"
      className="space-y-4"
    >
      <div className="space-y-3 rounded-sm border border-border bg-card p-5">
        <Skeleton className="h-6 w-56 rounded-sm" />
        <Skeleton className="h-4 w-full max-w-xl rounded-sm" />
      </div>
      <div className="space-y-3 rounded-sm border border-border bg-card p-5">
        <Skeleton className="h-6 w-48 rounded-sm" />
        <Skeleton className="h-4 w-72 max-w-full rounded-sm" />
      </div>
      <div className="space-y-3 rounded-sm border border-border bg-card p-5">
        <Skeleton className="h-6 w-44 rounded-sm" />
        <Skeleton className="h-40 w-full rounded-sm" />
      </div>
    </div>
  );
}
