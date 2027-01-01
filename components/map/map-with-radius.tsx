"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import circle from "@turf/circle";
import { Layer, Source, type MapRef } from "react-map-gl/maplibre";

import { DEFAULT_MAP_ZOOM, getPolygonBounds } from "@/config/map";
import {
  bountyBoundaryGeoJsonSchema,
  type BountyBoundaryGeoJson,
} from "@/lib/geo/boundary";
import { cn } from "@/lib/utils";
import { BaseMap } from "./base-map";
import { TreeMarker, UserMarker } from "./map-pin";
import { getMapAnimationDuration, useMapTheme } from "./use-map-theme";

type FocusTarget = "hunt" | "user";

interface MapWithRadiusProps extends React.HTMLAttributes<HTMLDivElement> {
  center: { lat: number; lng: number };
  user?: { lat: number; lng: number };
  radius: number;
  boundaryGeoJson?: BountyBoundaryGeoJson | null;
}

function collectBoundaryPoints(
  boundary: BountyBoundaryGeoJson,
): [number, number][] {
  const points: [number, number][] = [];
  const polygons =
    boundary.type === "Polygon" ? [boundary.coordinates] : boundary.coordinates;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const position of ring) {
        points.push(position);
      }
    }
  }
  return points;
}

export function MapWithRadius({
  center,
  radius,
  user,
  boundaryGeoJson,
  className,
  ...props
}: MapWithRadiusProps) {
  const mapRef = useRef<MapRef>(null);
  const isLoadedRef = useRef(false);
  const prevTargetKeyRef = useRef<string | null>(null);
  const { overlayColors } = useMapTheme();

  const centerLat = center.lat;
  const centerLng = center.lng;

  const parsedBoundary = useMemo(() => {
    if (boundaryGeoJson === undefined || boundaryGeoJson === null) return null;
    const parsed = bountyBoundaryGeoJsonSchema.safeParse(boundaryGeoJson);
    return parsed.success ? parsed.data : null;
  }, [boundaryGeoJson]);

  const boundaryData = useMemo(() => {
    if (!parsedBoundary) return null;
    return {
      type: "Feature" as const,
      properties: {},
      geometry: parsedBoundary,
    };
  }, [parsedBoundary]);

  const circleData = useMemo(() => {
    if (parsedBoundary) return null;
    if (!(radius > 0 && Number.isFinite(radius))) {
      return null;
    }

    return circle([centerLng, centerLat], radius, {
      steps: 64,
      units: "kilometers",
    });
  }, [centerLng, centerLat, radius, parsedBoundary]);

  const circleBounds = useMemo(
    () =>
      circleData ? getPolygonBounds(circleData.geometry.coordinates[0]) : null,
    [circleData],
  );

  const boundaryBounds = useMemo(
    () =>
      parsedBoundary
        ? getPolygonBounds(collectBoundaryPoints(parsedBoundary))
        : null,
    [parsedBoundary],
  );

  const fitBoundsTarget = boundaryBounds ?? circleBounds;

  const targetKey = parsedBoundary
    ? `boundary:${JSON.stringify(parsedBoundary)}`
    : `${centerLat},${centerLng},${radius}`;
  const [selectedFocus, setSelectedFocus] = useState<{
    targetKey: string;
    target: FocusTarget;
  }>({ targetKey, target: "hunt" });
  const activeTarget: FocusTarget =
    selectedFocus.targetKey === targetKey ? selectedFocus.target : "hunt";

  const handleLoad = useCallback(() => {
    isLoadedRef.current = true;
    prevTargetKeyRef.current = targetKey;

    if (!fitBoundsTarget) return;

    mapRef.current?.fitBounds(fitBoundsTarget, {
      padding: 32,
      maxZoom: 15,
      duration: 0,
    });
  }, [fitBoundsTarget, targetKey]);

  useEffect(() => {
    if (!isLoadedRef.current) return;
    if (prevTargetKeyRef.current === targetKey) return;

    prevTargetKeyRef.current = targetKey;
    if (!fitBoundsTarget) return;

    mapRef.current?.fitBounds(fitBoundsTarget, {
      padding: 32,
      maxZoom: 15,
      duration: getMapAnimationDuration(500),
    });
  }, [fitBoundsTarget, targetKey]);

  const handleSelectTarget = useCallback(
    (target: FocusTarget) => {
      if (!isLoadedRef.current || !mapRef.current) return;

      setSelectedFocus({ targetKey, target });

      if (target === "user" && user) {
        mapRef.current.flyTo({
          center: [user.lng, user.lat],
          zoom: 14,
          duration: getMapAnimationDuration(1000),
        });
        return;
      }

      if (fitBoundsTarget) {
        mapRef.current.fitBounds(fitBoundsTarget, {
          padding: 32,
          maxZoom: 15,
          duration: getMapAnimationDuration(1000),
        });
        return;
      }

      mapRef.current.flyTo({
        center: [centerLng, centerLat],
        zoom: DEFAULT_MAP_ZOOM,
        duration: getMapAnimationDuration(1000),
      });
    },
    [centerLat, centerLng, fitBoundsTarget, targetKey, user],
  );

  const fillPaint = useMemo(
    () => ({
      "fill-color": overlayColors.radiusFill,
      "fill-opacity": overlayColors.radiusFillOpacity,
    }),
    [overlayColors.radiusFill, overlayColors.radiusFillOpacity],
  );

  const linePaint = useMemo(
    () => ({
      "line-color": overlayColors.radiusLine,
      "line-width": 2.5,
    }),
    [overlayColors.radiusLine],
  );

  return (
    <div
      className={cn(
        "relative h-72 w-full overflow-hidden rounded-sm border border-border sm:h-80",
        className,
      )}
      {...props}
    >
      <BaseMap
        ref={mapRef}
        initialViewState={{
          longitude: centerLng,
          latitude: centerLat,
          zoom: DEFAULT_MAP_ZOOM,
        }}
        onLoad={handleLoad}
      >
        {boundaryData ? (
          <Source
            id="bounty-boundary-source"
            type="geojson"
            data={boundaryData}
          >
            <Layer id="bounty-boundary-layer" type="fill" paint={fillPaint} />
            <Layer
              id="bounty-boundary-layer-outline"
              type="line"
              paint={linePaint}
            />
          </Source>
        ) : circleData ? (
          <Source id="circle-source" type="geojson" data={circleData}>
            <Layer id="circle-layer" type="fill" paint={fillPaint} />
            <Layer id="circle-layer-outline" type="line" paint={linePaint} />
          </Source>
        ) : null}
        {user ? (
          <UserMarker
            userLocation={{ latitude: user.lat, longitude: user.lng }}
          />
        ) : null}
        <TreeMarker
          tree={{ latitude: centerLat, longitude: centerLng }}
          label="Local Bounty center"
        />
      </BaseMap>
      {user ? (
        <div
          role="group"
          aria-label="Focus map position"
          className="absolute right-2.5 top-2.5 z-10 inline-flex items-center rounded-sm border border-border bg-popover p-0.5 text-xs"
        >
          {(
            [
              { id: "hunt", label: "Bounty" },
              { id: "user", label: "You" },
            ] as const
          ).map((option) => {
            const isActive = activeTarget === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectTarget(option.id)}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-sm px-3 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
