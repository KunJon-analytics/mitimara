"use client";

import Link from "next/link";
import { ArrowRight, Info, LocateFixed } from "lucide-react";

import { AuthGate } from "@/components/app/auth-gate";
import {
  DynamicMapWithRadius,
  DynamicTreeMap,
} from "@/components/map/dynamic-maps";
import useCurrentLocation from "@/components/providers/location-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDistanceKm } from "@/lib/app/status-mappers";
import { isPointWithinBountyBoundary } from "@/lib/geo/boundary";
import type { BountyHuntModalParam } from "@/lib/validations/local-bounty/service";
import LocationErrorCard from "../../_components/location-error-card";

type TreeLocationContainerProps = { localBounty?: BountyHuntModalParam };

function CoordinateBar({
  latitude,
  longitude,
  accuracy,
  isRefining,
  onRefresh,
}: {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  isRefining: boolean;
  onRefresh: () => void;
}) {
  const accuracyLabel =
    accuracy !== null && Number.isFinite(accuracy)
      ? `±${Math.round(accuracy)} m`
      : null;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
      <span className="font-sans font-bold">
        Your GPS Coordinates
      </span>
      <span className="inline-flex items-baseline gap-1 text-foreground">
        <span>Lat</span>
        <span className="font-mono tabular-nums">
          {latitude.toFixed(6)}
        </span>
      </span>
      <span className="inline-flex items-baseline gap-1 text-foreground">
        <span>Lng</span>
        <span className="font-mono tabular-nums">
          {longitude.toFixed(6)}
        </span>
      </span>
      {isRefining ? (
        <span role="status" className="text-muted-foreground">
          Refining GPS...
        </span>
      ) : accuracyLabel ? (
        <span className="tabular-nums text-muted-foreground">
          {accuracyLabel}
        </span>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ml-auto min-h-11 shrink-0"
        onClick={onRefresh}
        disabled={isRefining}
      >
        <LocateFixed className="size-4" aria-hidden="true" />
        Refresh GPS
      </Button>
    </div>
  );
}

const TreeLocationContainer = ({ localBounty }: TreeLocationContainerProps) => {
  const {
    state: { latitude, longitude, accuracy, error, loading },
    isRefining,
    refresh,
  } = useCurrentLocation({ demand: "precise" });
  const refreshGps = () => refresh("precise");

  return (
    <AuthGate
      title="Sign in to plant a tree"
      description="Sign in with Pi Browser to pin your tree, add a photo and tree code, and earn points."
      loadingFallback={<Skeleton className="h-72 w-full rounded-md sm:h-80" />}
    >
      {() => {
        if (loading) {
          return <LocationErrorCard className="w-full" />;
        }

        if (error) {
          return <LocationErrorCard error={error.message} className="w-full" />;
        }

        if (latitude === null || longitude === null) {
          return <Skeleton className="h-72 w-full rounded-md sm:h-80" />;
        }

        if (localBounty) {
          const withinBounty = isPointWithinBountyBoundary({
            lat: latitude,
            lng: longitude,
            centerLatitude: localBounty.centerLatitude,
            centerLongitude: localBounty.centerLongitude,
            radius: localBounty.radius,
            boundaryGeoJson: localBounty.boundaryGeoJson,
          });
          const distanceLabel = formatDistanceKm(
            withinBounty.distanceFromCenterKm,
          );

          return (
            <div className="flex flex-col w-full gap-3">
              <div className="flex flex-wrap items-start gap-2 rounded-lg border border-info/40 bg-info/10 px-3 py-2.5 text-sm text-foreground">
                <Info
                  className="mt-0.5 size-4 shrink-0 text-info"
                  aria-hidden="true"
                />
                <p className="min-w-0 flex-1 leading-relaxed">
                  Here to check trees? Visit{" "}
                  <Link
                    href="/app/verify-tree"
                    className="inline-flex items-center gap-1 font-semibold underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    Verify Tree
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>{" "}
                  to add a check near you.
                </p>
              </div>

              <div className="h-72 w-full overflow-hidden rounded-xl border border-border sm:h-80">
                <DynamicMapWithRadius
                  className="relative h-full w-full rounded-none border-0"
                  center={{
                    lat: localBounty.centerLatitude,
                    lng: localBounty.centerLongitude,
                  }}
                  radius={localBounty.radius}
                  boundaryGeoJson={localBounty.boundaryGeoJson}
                  user={{ lat: latitude, lng: longitude }}
                />
              </div>

              <CoordinateBar
                latitude={latitude}
                longitude={longitude}
                accuracy={accuracy}
                isRefining={isRefining}
                onRefresh={refreshGps}
              />

              <div className="flex flex-col rounded-xl border border-border bg-card p-3 text-sm text-card-foreground gap-2">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {withinBounty.withinBoundary
                    ? "You are inside this Local Bounty. Trees planted here count toward this Local Bounty."
                    : `You are ${distanceLabel ?? "—"} from the Local Bounty center. Move inside this Local Bounty's boundary to count toward this Local Bounty.`}
                </p>
                <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-lg border border-border bg-muted/40 p-2">
                    <dt className="font-sans font-bold text-muted-foreground">
                      Local Bounty Center
                    </dt>
                    <dd className="mt-1 font-mono tabular-nums text-foreground">
                      {localBounty.centerLatitude.toFixed(6)},{" "}
                      {localBounty.centerLongitude.toFixed(6)}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/40 p-2">
                    <dt className="font-sans font-bold text-muted-foreground">
                      {localBounty.boundaryGeoJson ? "Hex territory" : "Radius"}
                    </dt>
                    <dd className="mt-1 tabular-nums text-foreground">
                      {localBounty.boundaryGeoJson
                        ? localBounty.h3CoverageCount
                          ? `${localBounty.h3CoverageCount} ${
                              localBounty.h3CoverageCount === 1
                                ? "hex"
                                : "hexes"
                            }`
                          : localBounty.h3Resolution
                            ? `H3 Res-${localBounty.h3Resolution}`
                            : "Hex boundary"
                        : `${localBounty.radius} km`}
                    </dd>
                  </div>
                </dl>
                {localBounty.location ? (
                  <p className="text-xs text-muted-foreground">
                    {localBounty.location}
                  </p>
                ) : null}
              </div>
            </div>
          );
        }

        return (
          <div className="flex flex-col w-full gap-3">
            <div className="h-72 w-full overflow-hidden rounded-xl border border-border sm:h-80">
              <DynamicTreeMap latitude={latitude} longitude={longitude} />
            </div>
            <CoordinateBar
              latitude={latitude}
              longitude={longitude}
              accuracy={accuracy}
              isRefining={isRefining}
              onRefresh={refreshGps}
            />
          </div>
        );
      }}
    </AuthGate>
  );
};

export default TreeLocationContainer;
