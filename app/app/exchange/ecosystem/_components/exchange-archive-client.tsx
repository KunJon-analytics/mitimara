"use client";

import Link from "next/link";
import { Archive, ArrowRight } from "lucide-react";

import { ErrorStateCard } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { epochEconomyConfig } from "@/config/rules";
import useProfileRewards from "@/hooks/queries/use-profile-rewards";
import { ExchangeDataTable } from "./exchange-data-table";

export function PointExchangeSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Points Exchange Archive"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col rounded-xl border border-border bg-card p-5 gap-3">
        <Skeleton className="h-6 w-56 rounded-md" />
        <Skeleton className="h-4 w-full max-w-xl rounded-md" />
      </div>
      <div className="flex flex-col rounded-xl border border-border bg-card p-5 gap-3">
        <Skeleton className="h-6 w-48 rounded-md" />
        <Skeleton className="h-4 w-72 max-w-full rounded-md" />
      </div>
      <div className="flex flex-col rounded-xl border border-border bg-card p-5 gap-3">
        <Skeleton className="h-6 w-44 rounded-md" />
        <Skeleton className="h-40 w-full rounded-md" />
      </div>
    </div>
  );
}

export function ExchangeArchiveClient() {
  const { data, isLoading, error, refetch } = useProfileRewards();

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
    <div className="flex flex-col gap-4">
      <section
        aria-labelledby="legacy-exchange-banner-heading"
        className="flex flex-col gap-4 rounded-xl border border-primary/40 bg-card p-5 text-card-foreground sm:flex-row sm:items-start sm:justify-between"
      >
        <div className="flex items-start gap-3">
          <div
            className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-primary"
            aria-hidden="true"
          >
            <Archive className="size-5" />
          </div>
          <div className="flex flex-col min-w-0 gap-1.5">
            <h2
              id="legacy-exchange-banner-heading"
              className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground"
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
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
      </section>

      <section
        aria-labelledby="legacy-balance-heading"
        className="flex flex-col rounded-xl border border-border bg-card p-5 text-card-foreground gap-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <h2
              id="legacy-balance-heading"
              className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground"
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
            <p className="font-sans text-3xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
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
        className="flex flex-col rounded-xl border border-border bg-card p-5 text-card-foreground gap-4"
      >
        <div className="flex flex-col gap-1">
          <h2
            id="exchange-history-heading"
            className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground"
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

export default ExchangeArchiveClient;
