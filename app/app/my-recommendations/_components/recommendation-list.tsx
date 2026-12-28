"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Clock, Coins, Leaf, MapPin, RefreshCw } from "lucide-react";

import {
  AuthGateCard,
  EmptyState,
  ErrorStateCard,
} from "@/components/app/operate-primitives";
import { SupporterBadge } from "@/components/app/supporter-badge";
import useCurrentSession from "@/components/providers/session-provider";
import { RequestTreeRecommendation } from "@/components/trees/request-tree-recommendation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TREE_RECOMMENDATION_COST } from "@/config/rules";
import useProfile from "@/hooks/queries/use-profile";
import { isActiveSupporter } from "@/lib/app/status-mappers";
import RecommendationsListSkeleton from "./recommendation-list-skeleton";
import RecommendationStatusBadge from "./recommendation-status-badge";

const POLL_INTERVAL_MS = 15_000;
const MAX_POLL_ATTEMPTS = 40;

function RecommendationsList() {
  const { session, isPending: isSessionPending } = useCurrentSession();
  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useProfile();
  const pollAttemptsRef = useRef(0);

  const recommendations = data?.treeRecommendations ?? [];
  const hasPending = recommendations.some(
    (recommendation) => recommendation.status === "PENDING",
  );
  const supporterActive = isActiveSupporter(data?.supporterUntil);
  const freeRecs = supporterActive ? (data?.freeAiRecsRemaining ?? 0) : 0;
  const points = data?.points ?? 0;

  useEffect(() => {
    if (!hasPending) {
      pollAttemptsRef.current = 0;
      return;
    }

    const interval = window.setInterval(() => {
      if (pollAttemptsRef.current >= MAX_POLL_ATTEMPTS) {
        window.clearInterval(interval);
        return;
      }
      pollAttemptsRef.current += 1;
      void refetch();
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, [hasPending, refetch]);

  if (isSessionPending) {
    return <RecommendationsListSkeleton />;
  }

  if (!session.isLoggedIn) {
    return (
      <AuthGateCard
        title="Sign in to view Tree Recommendations"
        description="Sign in with Pi Browser to request and review location-based Tree Recommendations."
        redirect="/app/my-recommendations"
      />
    );
  }

  if (isLoading) {
    return <RecommendationsListSkeleton />;
  }

  if (error || !data) {
    return (
      <ErrorStateCard
        title="Unable to load your Tree Recommendations"
        description="We could not load your Tree Recommendations. Check your connection and try again."
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-sm border border-border bg-card p-3 text-sm text-card-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {supporterActive ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <SupporterBadge compact />
                <span>
                  <span className="tabular-nums">{freeRecs}</span> free AI rec
                  {freeRecs === 1 ? "" : "s"} remaining
                </span>
              </span>
              <Link
                href="/app/rewards"
                className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-primary"
              >
                Manage credits
              </Link>
            </>
          ) : (
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Coins
                  className="h-4 w-4 text-primary"
                  aria-hidden="true"
                />
                Operational points
              </span>
              <span className="tabular-nums text-muted-foreground">
                {points} pts · {TREE_RECOMMENDATION_COST} pts per recommendation
              </span>
              <Link
                href="/app/rewards"
                className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-primary"
              >
                Rewards
              </Link>
            </span>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0"
          onClick={() => {
            void refetch();
          }}
          disabled={isFetching}
        >
          <RefreshCw
            className={`h-4 w-4 ${isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
            aria-hidden="true"
          />
          Refresh Status
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">
        {hasPending
          ? "A Tree Recommendation is generating. This page checks for updates every 15 seconds."
          : "Location-based species recommendations and planting guides tailored to each request."}
      </p>

      {recommendations.length === 0 ? (
        <EmptyState
          icon={<Leaf />}
          title="No Tree Recommendations Yet"
          description="Request a location-based Tree Recommendation to get species suggestions and a planting guide tailored to your area."
          action={
            <RequestTreeRecommendation buttonLabel="Request a Recommendation" />
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {recommendations.map((recommendation) => (
            <Card key={recommendation.id} className="flex h-full flex-col">
              <CardHeader className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                    {recommendation.commonName || "Tree Recommendation"}
                  </CardTitle>
                  <RecommendationStatusBadge
                    status={recommendation.status}
                  />
                </div>
                <CardDescription>
                  {recommendation.scientificName ? (
                    <em>{recommendation.scientificName}</em>
                  ) : recommendation.status === "PENDING" ? (
                    "Our AI is analyzing your location data..."
                  ) : (
                    "No scientific name recorded."
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 space-y-3">
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="font-mono text-xs tabular-nums">
                    {recommendation.latitude.toFixed(4)},{" "}
                    {recommendation.longitude.toFixed(4)}
                  </span>
                </p>

                {recommendation.status === "PENDING" && (
                  <div className="rounded-sm border border-border bg-muted p-3 text-sm text-muted-foreground">
                    <p>
                      Your Tree Recommendation is being generated. This
                      typically takes 1–2 minutes.
                    </p>
                  </div>
                )}

                {recommendation.status === "COMPLETED" &&
                  recommendation.description && (
                    <p className="line-clamp-3 text-sm leading-relaxed text-foreground">
                      {recommendation.description}
                    </p>
                  )}

                {recommendation.status === "FAILED" && (
                  <div className="rounded-sm border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground">
                    <p>
                      This Tree Recommendation could not be generated. Request
                      a new one when you are ready.
                    </p>
                    {recommendation.error ? (
                      <p className="mt-1 font-medium">
                        Details: {recommendation.error}
                      </p>
                    ) : null}
                  </div>
                )}
              </CardContent>
              <CardFooter className="mt-auto pt-4">
                {recommendation.status === "COMPLETED" && (
                  <div className="flex w-full flex-col gap-2 sm:flex-row">
                    <Button asChild className="min-h-11 flex-1">
                      <Link href={`/app/recommended-tree/${recommendation.id}`}>
                        <Leaf className="h-4 w-4" aria-hidden="true" />
                        View Full Recommendation
                      </Link>
                    </Button>
                    {recommendation.commonName?.trim() ? (
                      <Button
                        asChild
                        variant="outline"
                        className="min-h-11 sm:shrink-0"
                      >
                        <Link
                          href={`/app/plant-tree?species=${encodeURIComponent(recommendation.commonName.trim())}`}
                        >
                          Plant
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                )}

                {recommendation.status === "PENDING" && (
                  <Button disabled className="min-h-11 w-full">
                    <Clock className="h-4 w-4" aria-hidden="true" />
                    Generating...
                  </Button>
                )}

                {recommendation.status === "FAILED" && (
                  <RequestTreeRecommendation
                    buttonLabel="Retry This Location"
                    buttonVariant="outline"
                    initialCoordinates={{
                      latitude: recommendation.latitude,
                      longitude: recommendation.longitude,
                    }}
                    className="min-h-11 w-full"
                  />
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default RecommendationsList;
