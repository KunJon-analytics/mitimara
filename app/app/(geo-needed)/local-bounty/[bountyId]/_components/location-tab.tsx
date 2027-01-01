"use client";

import { LocateFixed } from "lucide-react";

import { DynamicMapWithRadius } from "@/components/map/dynamic-maps";
import useCurrentLocation from "@/components/providers/location-provider";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { BountyBoundaryGeoJson } from "@/lib/geo/boundary";
import { getGeolocationStatus } from "@/lib/location/status";
import { GetBountyHuntDetail } from "@/lib/validations/local-bounty/service";
import DistanceText from "./distance-text";

type LocationTabProps = {
  bountyHunt: GetBountyHuntDetail;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
};

export function LocationTab({
  bountyHunt,
  boundaryGeoJson,
}: LocationTabProps) {
  const {
    state: { latitude, longitude, loading, error },
    retry,
    refresh,
    isRefining,
  } = useCurrentLocation({ demand: "balanced" });
  const userFound = latitude !== null && longitude !== null;
  const user = userFound ? { lat: latitude, lng: longitude } : undefined;
  const locationStatus = getGeolocationStatus({
    loading,
    latitude,
    longitude,
    error,
  });

  if (!bountyHunt) {
    return null;
  }

  const resolvedBoundary = boundaryGeoJson ?? bountyHunt.boundaryGeoJson ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground">
          Local Bounty Location
        </CardTitle>
        <CardDescription>
          The center and territory for Tree planting and Tree Verification.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <DynamicMapWithRadius
          className="w-full"
          center={{
            lat: bountyHunt.centerLatitude,
            lng: bountyHunt.centerLongitude,
          }}
          radius={bountyHunt.radius}
          boundaryGeoJson={resolvedBoundary}
          user={user}
        />

        {user ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DistanceText
              params={{
                eventLat: bountyHunt.centerLatitude,
                eventLng: bountyHunt.centerLongitude,
                eventRadius: bountyHunt.radius,
                userLat: user.lat,
                userLng: user.lng,
              }}
              boundaryGeoJson={resolvedBoundary}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 shrink-0"
              onClick={() => refresh("balanced")}
              disabled={isRefining}
            >
              <LocateFixed className="size-4" aria-hidden="true" />
              Refresh Location
            </Button>
          </div>
        ) : (
          <div
            role={locationStatus.status === "loading" ? "status" : "alert"}
            className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex flex-col gap-0.5">
              <p className="font-medium text-foreground">
                {locationStatus.title}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {locationStatus.description}
              </p>
            </div>
            {locationStatus.retryable ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 shrink-0"
                onClick={retry}
              >
                <LocateFixed className="size-4" aria-hidden="true" />
                Retry Location
              </Button>
            ) : null}
          </div>
        )}

        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-background p-3">
            <dt className="font-sans text-xs font-bold text-muted-foreground">
              Center
            </dt>
            <dd className="mt-1 font-mono text-xs tabular-nums text-foreground">
              {bountyHunt.centerLatitude.toFixed(6)},{" "}
              {bountyHunt.centerLongitude.toFixed(6)}
            </dd>
            {bountyHunt.location ? (
              <dd className="mt-0.5 text-xs text-muted-foreground">
                {bountyHunt.location}
              </dd>
            ) : null}
          </div>
          <div className="rounded-lg border border-border bg-background p-3">
            <dt className="font-sans text-xs font-bold text-muted-foreground">
              {resolvedBoundary ? "Hex territory" : "Radius"}
            </dt>
            <dd className="mt-1 text-sm font-medium tabular-nums text-foreground">
              {resolvedBoundary
                ? bountyHunt.h3CoverageCount
                  ? `${bountyHunt.h3CoverageCount} ${
                      bountyHunt.h3CoverageCount === 1 ? "hex" : "hexes"
                    }`
                  : bountyHunt.h3Resolution
                    ? `H3 Res-${bountyHunt.h3Resolution}`
                    : "Hex boundary"
                : `${bountyHunt.radius} km`}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
