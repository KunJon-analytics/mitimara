"use client";

import Link from "next/link";
import { ArrowRight, Info } from "lucide-react";

import { AuthGate } from "@/components/app/auth-gate";
import { MapWithRadius } from "@/components/map/map-with-radius";
import TreeMap from "@/components/map/tree-map";
import useCurrentLocation from "@/components/providers/location-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDistanceKm } from "@/lib/app/status-mappers";
import { isWithinEvent } from "@/lib/local-bounty/utils";
import type { BountyHuntModalParam } from "@/lib/validations/local-bounty/service";
import LocationErrorCard from "../../_components/location-error-card";

type TreeLocationContainerProps = { localBounty?: BountyHuntModalParam };

function CoordinateBar({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-sm border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
      <span className="font-display font-bold uppercase tracking-[0.06em]">
        Your GPS Coordinates
      </span>
      <span className="tabular-nums text-foreground">
        Lat {latitude.toFixed(6)}
      </span>
      <span className="tabular-nums text-foreground">
        Lng {longitude.toFixed(6)}
      </span>
    </div>
  );
}

const TreeLocationContainer = ({ localBounty }: TreeLocationContainerProps) => {
  const {
    state: { latitude, longitude, error, loading },
  } = useCurrentLocation();

  return (
    <AuthGate
      title="Sign in to plant a tree"
      description="Sign in with Pi Browser to pin your tree, add a photo and tree code, and earn points."
      loadingFallback={<Skeleton className="h-72 w-full rounded-sm sm:h-80" />}
    >
      {() => {
        if (loading) {
          return <LocationErrorCard className="w-full" />;
        }

        if (error) {
          return <LocationErrorCard error={error.message} className="w-full" />;
        }

        if (latitude === null || longitude === null) {
          return <Skeleton className="h-72 w-full rounded-sm sm:h-80" />;
        }

        if (localBounty) {
          const withinBounty = isWithinEvent({
            eventLat: localBounty.centerLatitude,
            eventLng: localBounty.centerLongitude,
            eventRadius: localBounty.radius,
            userLat: latitude,
            userLng: longitude,
          });
          const distanceLabel = formatDistanceKm(
            withinBounty.distanceFromEventCenter,
          );

          return (
            <div className="w-full space-y-3">
              <div className="flex flex-wrap items-start gap-2 rounded-sm border border-info/40 bg-info/10 px-3 py-2.5 text-sm text-foreground">
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-info"
                  aria-hidden="true"
                />
                <p className="min-w-0 flex-1 leading-relaxed">
                  Here to check trees? Visit{" "}
                  <Link
                    href="/app/verify-tree"
                    className="inline-flex items-center gap-1 font-semibold underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    Verify Tree
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>{" "}
                  to add a check near you.
                </p>
              </div>

              <div className="h-72 w-full overflow-hidden rounded-sm border border-border sm:h-80">
                <MapWithRadius
                  className="relative h-full w-full rounded-none border-0"
                  center={{
                    lat: localBounty.centerLatitude,
                    lng: localBounty.centerLongitude,
                  }}
                  radius={localBounty.radius}
                  user={{ lat: latitude, lng: longitude }}
                />
              </div>

              <CoordinateBar latitude={latitude} longitude={longitude} />

              <div className="space-y-2 rounded-sm border border-border bg-card p-3 text-sm text-card-foreground">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {withinBounty.withinEvent
                    ? "You are inside this Local Bounty area. Trees planted here count toward this drive."
                    : `You are ${distanceLabel ?? "—"} from the drive center. Move within ${localBounty.radius} km to join this drive.`}
                </p>
                <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-sm border border-border bg-muted/40 p-2">
                    <dt className="font-display font-bold uppercase tracking-[0.06em] text-muted-foreground">
                      Drive Center
                    </dt>
                    <dd className="mt-1 tabular-nums text-foreground">
                      {localBounty.centerLatitude.toFixed(6)},{" "}
                      {localBounty.centerLongitude.toFixed(6)}
                    </dd>
                  </div>
                  <div className="rounded-sm border border-border bg-muted/40 p-2">
                    <dt className="font-display font-bold uppercase tracking-[0.06em] text-muted-foreground">
                      Radius
                    </dt>
                    <dd className="mt-1 tabular-nums text-foreground">
                      {localBounty.radius} km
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
          <div className="w-full space-y-3">
            <div className="h-72 w-full overflow-hidden rounded-sm border border-border sm:h-80">
              <TreeMap latitude={latitude} longitude={longitude} />
            </div>
            <CoordinateBar latitude={latitude} longitude={longitude} />
          </div>
        );
      }}
    </AuthGate>
  );
};

export default TreeLocationContainer;
