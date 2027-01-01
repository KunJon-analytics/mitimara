"use client";

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import useCurrentLocation from "@/components/providers/location-provider";
import type { TrustTier } from "@/generated/prisma/enums";
import { useVerificationMissions } from "@/hooks/queries/use-verification-missions";

function MissionsStripInner() {
  const {
    state: { latitude, longitude },
  } = useCurrentLocation({ demand: "passive" });

  const {
    missions,
    totalPendingTrees,
    eligible,
    isLoading,
  } = useVerificationMissions({
    latitude,
    longitude,
  });

  if (latitude === null || longitude === null) {
    return null;
  }

  if (!eligible) {
    return null;
  }

  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading nearby missions"
        className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4"
      >
        <Skeleton className="h-5 w-40 rounded-md" />
        <Skeleton className="h-14 w-full rounded-lg" />
      </div>
    );
  }

  if (missions.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="missions-strip-heading"
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="missions-strip-heading"
          className="font-sans text-lg font-semibold leading-tight tracking-[-0.015em] text-foreground"
        >
          Nearby missions
        </h2>
        <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
          <span className="font-semibold text-foreground">
            {totalPendingTrees}
          </span>{" "}
          open {totalPendingTrees === 1 ? "check" : "checks"} in range
        </p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {missions.map((mission) => (
          <li
            key={mission.h3Res7}
            className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-medium text-foreground">
                {mission.zoneCode}
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                nearest {mission.nearestDistanceMeters} m
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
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
              <span className="text-xs leading-relaxed text-muted-foreground">
                {mission.nextStageLabel}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function MissionsStrip({
  trustTier,
}: {
  trustTier?: TrustTier | null;
}) {
  if (trustTier === "RESTRICTED") {
    return null;
  }
  return <MissionsStripInner />;
}
