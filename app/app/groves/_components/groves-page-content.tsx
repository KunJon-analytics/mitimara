"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Plus, Sprout, Trees } from "lucide-react";

import { AuthGate } from "@/components/app/auth-gate";
import { InfoPopover } from "@/components/app/info-surface";
import {
  ErrorStateCard,
  PageHeader,
} from "@/components/app/operate-primitives";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Skeleton } from "@/components/ui/skeleton";
import { groveConfig } from "@/config/rules";
import type { GroveSummary } from "@/lib/groves/types";

type MyGrovesResponse = {
  groves: GroveSummary[];
  trustScore: number;
  canCreate: boolean;
};

const TRUST_SCORE_ALERT_ID = "groves-trust-score-alert";

function GrovesListSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Groves"
      className="grid gap-4 md:grid-cols-2"
    >
      {[1, 2].map((index) => (
        <Card key={index} className="flex flex-col gap-3 p-5">
          <Skeleton className="h-6 w-44 rounded-md" />
          <Skeleton className="h-4 w-full max-w-xs rounded-md" />
          <Skeleton className="h-16 w-full rounded-md" />
        </Card>
      ))}
    </div>
  );
}

function GrovesListContent({ accessToken }: { accessToken: string }) {
  const { data, isPending, error, refetch } = useQuery<MyGrovesResponse>({
    queryKey: ["my-groves"],
    queryFn: async () => {
      const response = await fetch("/api/me/groves", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) {
        throw new Error("Failed to load Groves");
      }
      return (await response.json()) as MyGrovesResponse;
    },
  });

  if (isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Sponsor Groves"
          description="Group Local Bounty rounds under a persistent reforestation ledger."
        />
        <GrovesListSkeleton />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Sponsor Groves"
          description="Group Local Bounty rounds under a persistent reforestation ledger."
        />
        <ErrorStateCard
          title="Unable to load your Groves"
          description="We could not load your sponsor Groves. Check your connection and try again."
          retryLabel="Reload Groves"
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const { groves, trustScore, canCreate } = data;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Sponsor Groves"
        description="Group Local Bounty rounds under a persistent reforestation ledger."
        actions={
          <>
            <InfoPopover
              label="What Sponsor Groves include"
              title="Sponsor Groves"
              triggerLabel="What Groves include"
              align="end"
            >
              <p>
                Each Grove tracks verified metrics, Auto-Replant Rollover
                history, a privacy-safe audit pack, and an embeddable impact
                widget under one persistent public ledger.
              </p>
            </InfoPopover>
            {canCreate ? (
              <Button asChild className="min-h-11">
                <Link href="/app/groves/create">
                  <Plus className="size-4" aria-hidden="true" />
                  Create Grove
                </Link>
              </Button>
            ) : (
              <Button
                type="button"
                className="min-h-11"
                disabled
                aria-describedby={TRUST_SCORE_ALERT_ID}
              >
                <Plus className="size-4" aria-hidden="true" />
                Create Grove
              </Button>
            )}
          </>
        }
      />

      {!canCreate ? (
        <Alert variant="warning" id={TRUST_SCORE_ALERT_ID}>
          <AlertTitle>A higher Trust Score is needed to create a Grove</AlertTitle>
          <AlertDescription>
            Grove creation requires a Trust Score of at least{" "}
            {groveConfig.minCreatorTrustScore}. Your current Trust Score is{" "}
            <span className="font-semibold tabular-nums">{trustScore}</span>.
            Verify and plant Trees to raise your Trust Score, then return here.
          </AlertDescription>
        </Alert>
      ) : null}

      {groves.length === 0 ? (
        <Empty className="border-solid bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon" aria-hidden="true">
              <Trees />
            </EmptyMedia>
            <EmptyTitle as="h2">No Groves yet</EmptyTitle>
            <EmptyDescription>
              Create a Grove to gather Local Bounty rounds, Trees, and
              Auto-Replant Rollovers under one persistent public ledger.
            </EmptyDescription>
          </EmptyHeader>
          {canCreate ? (
            <EmptyContent>
              <Button asChild className="min-h-11">
                <Link href="/app/groves/create">
                  <Plus className="size-4" aria-hidden="true" />
                  Create Grove
                </Link>
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {groves.map((grove) => (
            <Card key={grove.id} className="flex flex-col gap-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 className="font-serif text-2xl font-semibold leading-tight tracking-tight text-card-foreground">
                    {grove.name}
                  </h2>
                  <p className="font-mono text-xs text-muted-foreground">
                    /groves/{grove.slug}
                  </p>
                </div>
                <Badge variant={grove.isPublic ? "success" : "neutral"}>
                  {grove.isPublic ? "Public" : "Private"}
                </Badge>
              </div>

              {grove.description ? (
                <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                  {grove.description}
                </p>
              ) : null}

              <dl className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs">
                <div className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">
                    Verified / target
                  </dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {grove.metrics.verifiedPlantings} / {grove.plantingTarget}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">H3 territory</dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {grove.metrics.h3CellCount}{" "}
                    {grove.metrics.h3CellCount === 1 ? "cell" : "cells"}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">
                    90-day / 1-year
                  </dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {grove.metrics.survived90Days} /{" "}
                    {grove.metrics.survived365Days}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">Linked bounties</dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {grove.metrics.linkedBountiesCount}
                  </dd>
                </div>
              </dl>

              <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <Button asChild className="min-h-11">
                  <Link href={`/app/groves/${grove.slug}`}>
                    Open dashboard
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" className="min-h-11">
                  <Link href={`/app/local-bounty/create?groveId=${grove.id}`}>
                    <Sprout className="size-4" aria-hidden="true" />
                    Launch Local Bounty
                  </Link>
                </Button>
                {grove.isPublic ? (
                  <Button asChild variant="outline" className="min-h-11">
                    <Link href={`/groves/${grove.slug}`}>Public page</Link>
                  </Button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function GrovesPageContent() {
  return (
    <AuthGate
      title="Sign in to manage Sponsor Groves"
      description="Sign in with Pi Browser to create Groves, link Local Bounty rounds, and download audit packs."
      redirect="/app/groves"
      loadingFallback={<GrovesListSkeleton />}
    >
      {({ accessToken }) => <GrovesListContent accessToken={accessToken} />}
    </AuthGate>
  );
}
