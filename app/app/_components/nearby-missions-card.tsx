"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  HeartHandshake,
  Hexagon,
  MapPin,
  MessageCircle,
  TreePine,
} from "lucide-react";

import { OPEN_MARA_EVENT } from "@/components/chat/events";
import { useOptionalLocation } from "@/components/providers/location-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { treeLogicConfig, verificationV2Config } from "@/config/rules";
import { useVerificationMissions } from "@/hooks/queries/use-verification-missions";

type Coordinates = {
  latitude: number;
  longitude: number;
};

function geolocationErrorMessage(error: GeolocationPositionError): string {
  if (error.code === 1) {
    return "Location permission was not granted. You can still open the Verify Nearby page to try there.";
  }
  if (error.code === 3) {
    return "Finding your location took too long. Try again.";
  }
  return "We could not read your location. Try again.";
}

export default function NearbyMissionsCard() {
  const location = useOptionalLocation();
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const providerCoords: Coordinates | null =
    location &&
    typeof location.state.latitude === "number" &&
    typeof location.state.longitude === "number"
      ? {
          latitude: location.state.latitude,
          longitude: location.state.longitude,
        }
      : null;
  const activeCoords = coords ?? providerCoords;

  const {
    missions,
    totalPendingTrees,
    eligible,
    restrictionReason,
    isLoading,
    isFetching,
    error,
  } = useVerificationMissions({
    latitude: activeCoords?.latitude ?? null,
    longitude: activeCoords?.longitude ?? null,
  });

  const handleFindMissions = () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation
    ) {
      setGeoError("Location is not available in this browser.");
      return;
    }

    setRequesting(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setRequesting(false);
        setCoords({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (geoLocationError) => {
        setRequesting(false);
        setGeoError(geolocationErrorMessage(geoLocationError));
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 },
    );
  };

  return (
    <section
      aria-labelledby="nearby-missions-heading"
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground"
    >
      <div className="flex flex-col gap-1.5">
        <h2
          id="nearby-missions-heading"
          className="font-sans text-xl font-semibold leading-tight tracking-[-0.015em] text-foreground"
        >
          Nearby verification missions
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Walk to a tree within {treeLogicConfig.maxVerifierDistance} km and
          take a fresh photo from within{" "}
          {verificationV2Config.maxPhysicalVerifyMeters} m. Zones with
          survival checks come first.
        </p>
      </div>

      {!activeCoords ? (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleFindMissions}
            disabled={requesting}
            className="min-h-11 w-fit"
          >
            <MapPin className="size-4" aria-hidden="true" />
            {requesting ? "Finding your location..." : "Find nearby missions"}
          </Button>
          {geoError ? (
            <p
              role="alert"
              className="text-xs leading-relaxed text-destructive"
            >
              {geoError}
            </p>
          ) : null}
          <p className="text-xs leading-relaxed text-muted-foreground">
            Your location is only used to find open trees within{" "}
            {treeLogicConfig.maxVerifierDistance} km. Results show approximate
            zone codes, not exact tree pins.
          </p>
        </div>
      ) : !eligible || restrictionReason === "restricted_tier" ? (
        <p className="text-sm leading-relaxed text-muted-foreground">
          Your trust level is Restricted, so nearby missions are paused for
          now. Keep taking part carefully to rebuild your Trust Score.
        </p>
      ) : isLoading || isFetching ? (
        <div
          role="status"
          aria-label="Loading nearby verification missions"
          className="flex flex-col gap-2"
        >
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
        </div>
      ) : error ? (
        <p className="text-sm leading-relaxed text-muted-foreground">
          We could not load nearby missions. Check your connection and try
          again.
        </p>
      ) : missions.length === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm leading-relaxed text-muted-foreground">
            No open trees within {treeLogicConfig.maxVerifierDistance} km need
            a check right now. Plant one, adopt a tree or grid cell, or ask
            Mara for the next step.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" className="min-h-11">
              <Link href="/app/plant-tree">
                <TreePine className="size-4" aria-hidden="true" />
                Plant a Tree
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="min-h-11">
              <Link href="/donate#adopt">
                <HeartHandshake className="size-4" aria-hidden="true" />
                Adopt a Tree
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="min-h-11">
              <Link href="/app/trees?view=map&mode=adopt-hex">
                <Hexagon className="size-4" aria-hidden="true" />
                Claim a Grid Cell
              </Link>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11"
              onClick={() =>
                window.dispatchEvent(new Event(OPEN_MARA_EVENT))
              }
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              Ask Mara
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground">
              {totalPendingTrees}
            </span>{" "}
            open {totalPendingTrees === 1 ? "check" : "checks"} across the top{" "}
            {missions.length === 1 ? "zone" : "zones"} near you.
          </p>
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {missions.map((mission) => (
              <li
                key={mission.h3Res7}
                className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-medium text-foreground">
                      {mission.zoneCode}
                    </span>
                    {mission.pendingSurvivalCount > 0 ? (
                      <Badge variant="pi" className="tabular-nums">
                        Survival {mission.pendingSurvivalCount}
                      </Badge>
                    ) : null}
                    {mission.pendingPlantingCount > 0 ? (
                      <Badge variant="neutral" className="tabular-nums">
                        Planting {mission.pendingPlantingCount}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                    {mission.totalPending} open{" "}
                    {mission.totalPending === 1 ? "check" : "checks"} · nearest{" "}
                    <span className="tabular-nums">
                      {mission.nearestDistanceMeters} m
                    </span>{" "}
                    · {mission.nextStageLabel}
                  </p>
                </div>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="min-h-11 w-fit shrink-0"
                >
                  <Link href="/app/verify-tree">
                    Start verifying
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
