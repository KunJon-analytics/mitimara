"use client";

import Map, {
  AttributionControl,
  NavigationControl,
  type ControlPosition,
  type MapProps,
  type MapRef,
} from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";

import { resolveMapWorkerUrl, type OpenFreeMapStyle } from "@/config/map";
import { cn } from "@/lib/utils";
import { useMapTheme } from "./use-map-theme";
import "./maplibre-theme.css";

const FULL_SIZE_STYLE = { width: "100%", height: "100%" } as const;
const MAPLIBRE_WORKER_PATH = new URL(
  "maplibre-gl/dist/maplibre-gl-worker.mjs",
  import.meta.url,
).toString();

export type BaseMapProps = Omit<
  MapProps,
  "mapStyle" | "style" | "attributionControl"
> & {
  ref?: React.Ref<MapRef>;
  styleOverride?: OpenFreeMapStyle;
  showNavigation?: boolean;
  navigationPosition?: ControlPosition;
  attributionPosition?: ControlPosition;
  compactAttribution?: boolean;
  className?: string;
};

export function BaseMap({
  ref,
  styleOverride,
  showNavigation = true,
  navigationPosition = "top-left",
  attributionPosition = "bottom-right",
  compactAttribution = true,
  workerUrl,
  className,
  children,
  ...rest
}: BaseMapProps) {
  const { isHydrated, mapStyle } = useMapTheme(styleOverride);

  if (!isHydrated) {
    return (
      <div
        className={cn(
          "h-full w-full bg-muted motion-safe:animate-pulse",
          className,
        )}
        role="status"
        aria-label="Loading map"
      />
    );
  }

  const resolvedWorkerUrl =
    workerUrl ??
    resolveMapWorkerUrl(MAPLIBRE_WORKER_PATH, window.location.origin);

  return (
    <div className={cn("h-full w-full", className)}>
      <Map
        ref={ref}
        style={FULL_SIZE_STYLE}
        mapStyle={mapStyle}
        attributionControl={false}
        workerUrl={resolvedWorkerUrl}
        {...rest}
      >
        <AttributionControl
          compact={compactAttribution}
          position={attributionPosition}
        />
        {showNavigation ? (
          <NavigationControl position={navigationPosition} showCompass={false} />
        ) : null}
        {children}
      </Map>
    </div>
  );
}
