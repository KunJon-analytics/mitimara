"use client";

import { Crosshair, LocateFixed, MapPinOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { WalkingStopReason } from "@/hooks/use-walking-location";
import { cn } from "@/lib/utils";

type VerifyDistanceBannerProps = {
  withinRadius: boolean;
  maxMeters: number;
  accuracy?: number | null;
  distanceMeters: number;
  isRefining: boolean;
  onRefreshLocation?: (mode?: "balanced" | "precise") => void;
  liveDistanceEnabled: boolean;
  onToggleLiveDistance: () => void;
  isWalkingPaused: boolean;
  walkingStopReason: WalkingStopReason | null;
  walkingError: string | null;
};

export function VerifyDistanceBanner({
  withinRadius,
  maxMeters,
  accuracy,
  distanceMeters,
  isRefining,
  onRefreshLocation,
  liveDistanceEnabled,
  onToggleLiveDistance,
  isWalkingPaused,
  walkingStopReason,
  walkingError,
}: VerifyDistanceBannerProps) {
  return (
    <>
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-sm border px-3 py-2.5 text-sm",
          withinRadius
            ? "border-success/40 bg-success/10 text-success"
            : "border-destructive/40 bg-destructive/10 text-destructive",
        )}
      >
        <span className="flex min-w-0 items-center gap-2 font-medium">
          {withinRadius ? (
            <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <MapPinOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className="tabular-nums">
            {withinRadius
              ? `You are within ${maxMeters} m of the tree`
              : `Too far away. Move within ${maxMeters} m`}
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {accuracy !== null &&
          accuracy !== undefined &&
          Number.isFinite(accuracy) ? (
            <span className="whitespace-nowrap font-mono text-xs tabular-nums">
              ±{Math.round(accuracy)} m
            </span>
          ) : null}
          <span className="whitespace-nowrap font-mono text-xs tabular-nums">
            {Math.round(distanceMeters)} m away
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 gap-1.5 text-foreground"
            onClick={() => onRefreshLocation?.("precise")}
            disabled={isRefining}
          >
            <LocateFixed className="h-4 w-4" aria-hidden="true" />
            Refresh GPS
          </Button>
        </div>
      </div>

      {!withinRadius ||
      isWalkingPaused ||
      walkingStopReason !== null ||
      walkingError ? (
        <div className="flex flex-wrap items-center gap-2">
          {!withinRadius ? (
            <Button
              type="button"
              variant={liveDistanceEnabled ? "default" : "outline"}
              size="sm"
              aria-pressed={liveDistanceEnabled}
              className="min-h-11 gap-1.5"
              onClick={onToggleLiveDistance}
            >
              <Crosshair className="h-4 w-4" aria-hidden="true" />
              Live distance
            </Button>
          ) : null}
          {isWalkingPaused ? (
            <span role="status" className="text-xs text-muted-foreground">
              Paused in background
            </span>
          ) : null}
          {walkingStopReason === "arrived" ? (
            <span role="status" className="text-xs text-muted-foreground">
              Auto-stopped within 120 m
            </span>
          ) : null}
          {walkingStopReason === "timeout" ? (
            <span role="status" className="text-xs text-muted-foreground">
              Auto-stopped after 3 min
            </span>
          ) : null}
          {walkingError ? (
            <span role="alert" className="text-xs text-destructive">
              {walkingError}
            </span>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
