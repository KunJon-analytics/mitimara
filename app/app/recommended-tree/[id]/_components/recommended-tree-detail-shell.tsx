"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CloudSun,
  Droplets,
  EarthIcon as Soil,
  Leaf,
  MapPin,
  Ruler,
  Sun,
} from "lucide-react";
import Link from "next/link";

import {
  AuthGateCard,
  EmptyState,
  ErrorStateCard,
  PageHeader,
  StatusBadge,
} from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { buildPlantTreeRecommendationHref } from "@/lib/app/recommendation-handoff";
import type { CompletedTreeRecommendation } from "@/lib/queries/types";

type RecommendedTreeDetail = Omit<CompletedTreeRecommendation, "userId">;

type RecommendationLoadError = Error & { status?: number };

function RecommendationDetailSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Tree Recommendation"
      className="space-y-6"
    >
      <div className="space-y-2 border-b border-border pb-5">
        <Skeleton className="h-4 w-32 rounded-sm" />
        <Skeleton className="h-9 w-56 rounded-sm" />
        <Skeleton className="h-4 w-40 rounded-sm" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <Skeleton className="aspect-square w-full rounded-sm" />
          <Skeleton className="h-8 w-full rounded-sm" />
        </div>

        <div className="space-y-4 lg:col-span-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="space-y-4 rounded-sm border border-border bg-card p-6"
            >
              <Skeleton className="h-6 w-48 rounded-sm" />
              <Skeleton className="h-4 w-full rounded-sm" />
              <Skeleton className="h-4 w-5/6 rounded-sm" />
              <Skeleton className="h-4 w-2/3 rounded-sm" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Calendar;
  label: string;
  value: string | null;
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon
        className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="min-w-0 space-y-0.5">
        <dt className="text-sm font-semibold text-foreground">{label}</dt>
        <dd className="text-sm leading-relaxed text-muted-foreground">
          {value || "Not specified"}
        </dd>
      </div>
    </div>
  );
}

export function RecommendedTreeDetailShell({ id }: { id: string }) {
  const { session, accessToken, isPending: isSessionPending } =
    useCurrentSession();

  const queryKey = ["recommended-tree-detail", id, session.id] as const;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey,
    enabled: Boolean(accessToken && session.isLoggedIn),
    retry: false,
    queryFn: async () => {
      const response = await fetch(
        `/api/recommended-tree/${encodeURIComponent(id)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!response.ok) {
        const loadError = new Error(
          response.status === 404
            ? "Recommendation not found"
            : "Unable to load recommendation",
        ) as RecommendationLoadError;
        loadError.status = response.status;
        throw loadError;
      }
      return (await response.json()) as RecommendedTreeDetail;
    },
  });

  if (isSessionPending) {
    return <RecommendationDetailSkeleton />;
  }

  if (!session.isLoggedIn) {
    return (
      <AuthGateCard
        title="Sign in to view this Tree Recommendation"
        description="Sign in with Pi Browser to see the planting guide for this Tree Recommendation."
        redirect={`/app/recommended-tree/${encodeURIComponent(id)}`}
      />
    );
  }

  if (isLoading) {
    return <RecommendationDetailSkeleton />;
  }

  if (error) {
    const status = (error as RecommendationLoadError).status;
    if (status === 404) {
      return (
        <EmptyState
          icon={<AlertCircle />}
          title="Recommendation not found"
          description="This Tree Recommendation was not found, is still generating, or is not available to your account."
          action={
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/app/my-recommendations">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Tree Recommendations
              </Link>
            </Button>
          }
        />
      );
    }

    return (
      <ErrorStateCard
        title="Unable to load your Tree Recommendation"
        description="We could not load this Tree Recommendation. Check your connection and try again."
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  if (!data) {
    return (
      <EmptyState
        icon={<AlertCircle />}
        title="Recommendation not found"
        description="This Tree Recommendation was not found or is not available to your account."
        action={
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/app/my-recommendations">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Tree Recommendations
            </Link>
          </Button>
        }
      />
    );
  }

  const tree = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={tree.commonName ?? "Tree Recommendation"}
        description={tree.scientificName ?? undefined}
        backHref="/app/my-recommendations"
        backLabel="Tree Recommendations"
        actions={
          <Button asChild className="min-h-11">
            <Link
              href={buildPlantTreeRecommendationHref({
                species: tree.commonName,
                latitude: tree.latitude,
                longitude: tree.longitude,
              })}
            >
              Plant This Tree
            </Link>
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          {tree.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={tree.imageUrl}
              alt={tree.commonName || "Your Recommended Tree"}
              className="aspect-square w-full rounded-sm border border-border bg-muted object-cover"
            />
          ) : (
            <div
              className="flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-sm border border-border bg-muted text-muted-foreground"
              role="img"
              aria-label="No reference image available"
            >
              <Leaf className="h-16 w-16" aria-hidden="true" />
              <span className="text-xs font-medium uppercase tracking-[0.06em]">
                No reference image
              </span>
            </div>
          )}

          <StatusBadge
            tone={tree.nativeToRegion ? "success" : "info"}
            className="w-full justify-center py-2"
          >
            {tree.nativeToRegion
              ? "Native to Your Region"
              : "Adapted to Your Region"}
          </StatusBadge>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                Overview
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed text-foreground">
                {tree.description || "No overview was provided."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                Why This Tree Fits Your Location
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm leading-relaxed text-muted-foreground">
                {tree.recommendationReason ||
                  "No location rationale was provided."}
              </p>
              <p className="flex items-center gap-1.5 text-muted-foreground">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-mono text-xs tabular-nums">
                  {tree.latitude.toFixed(4)},{" "}
                  {tree.longitude.toFixed(4)}
                </span>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                Planting Guide
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-4">
                <DetailRow
                  icon={CloudSun}
                  label="Recommended Climate"
                  value={tree.recommendedClimate}
                />
                <DetailRow
                  icon={Calendar}
                  label="Best Planting Season"
                  value={tree.plantingSeason}
                />
                <DetailRow
                  icon={Ruler}
                  label="Planting Depth & Spacing"
                  value={
                    tree.plantingDepth || tree.spacing
                      ? `Plant ${tree.plantingDepth || "at the recommended depth"} deep with ${tree.spacing || "the recommended spacing"} spacing`
                      : null
                  }
                />
                <DetailRow
                  icon={Droplets}
                  label="Watering Needs"
                  value={tree.wateringNeeds}
                />
                <DetailRow
                  icon={Sun}
                  label="Sunlight Requirements"
                  value={tree.sunlightNeeds}
                />
                <DetailRow
                  icon={Soil}
                  label="Soil Requirements"
                  value={tree.soilRequirements}
                />
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
                Growth &amp; Benefits
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-0.5">
                  <dt className="text-sm font-semibold text-foreground">
                    Growth Rate
                  </dt>
                  <dd className="text-sm text-muted-foreground">
                    {tree.growthRate || "Not specified"}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-sm font-semibold text-foreground">
                    Mature Size
                  </dt>
                  <dd className="text-sm text-muted-foreground">
                    {tree.matureHeight || tree.matureWidth
                      ? `${tree.matureHeight || "Not specified"} tall, ${tree.matureWidth || "not specified"} wide`
                      : "Not specified"}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-sm font-semibold text-foreground">
                    Carbon Sequestration
                  </dt>
                  <dd className="text-sm text-muted-foreground">
                    {tree.carbonSequestration || "Not specified"}
                  </dd>
                </div>
                <div className="space-y-0.5">
                  <dt className="text-sm font-semibold text-foreground">
                    Wildlife Value
                  </dt>
                  <dd className="text-sm text-muted-foreground">
                    {tree.wildlifeValue || "Not specified"}
                  </dd>
                </div>
              </dl>

              {tree.indigenousUses ? (
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Indigenous Uses
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {tree.indigenousUses}
                  </p>
                </div>
              ) : null}

              {tree.otherBenefits ? (
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Additional Benefits
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {tree.otherBenefits}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
