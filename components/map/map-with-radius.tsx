"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import circle from "@turf/circle";
import { Layer, Source, type MapRef } from "react-map-gl/maplibre";

import { DEFAULT_MAP_ZOOM, getPolygonBounds } from "@/config/map";
import { cn } from "@/lib/utils";
import { BaseMap } from "./base-map";
import { TreeMarker, UserMarker } from "./map-pin";
import { getMapAnimationDuration, useMapTheme } from "./use-map-theme";

type FocusTarget = "hunt" | "user";

interface MapWithRadiusProps extends React.HTMLAttributes<HTMLDivElement> {
  center: { lat: number; lng: number };
  user?: { lat: number; lng: number };
  radius: number;
}

export function MapWithRadius({
  center,
  radius,
  user,
  className,
  ...props
}: MapWithRadiusProps) {
  const mapRef = useRef<MapRef>(null);
  const isLoadedRef = useRef(false);
  const prevTargetKeyRef = useRef<string | null>(null);
  const { overlayColors } = useMapTheme();

  const centerLat = center.lat;
  const centerLng = center.lng;

  const circleData = useMemo(() => {
    if (!(radius > 0 && Number.isFinite(radius))) {
      return null;
    }

    return circle([centerLng, centerLat], radius, {
      steps: 64,
      units: "kilometers",
    });
  }, [centerLng, centerLat, radius]);

  const circleBounds = useMemo(
    () =>
      circleData ? getPolygonBounds(circleData.geometry.coordinates[0]) : null,
    [circleData],
  );

  const targetKey = `${centerLat},${centerLng},${radius}`;
  const [selectedFocus, setSelectedFocus] = useState<{
    targetKey: string;
    target: FocusTarget;
  }>({ targetKey, target: "hunt" });
  const activeTarget: FocusTarget =
    selectedFocus.targetKey === targetKey ? selectedFocus.target : "hunt";

  const handleLoad = useCallback(() => {
    isLoadedRef.current = true;
    prevTargetKeyRef.current = targetKey;

    if (!circleBounds) return;

    mapRef.current?.fitBounds(circleBounds, {
      padding: 32,
      maxZoom: 15,
      duration: 0,
    });
  }, [circleBounds, targetKey]);

  useEffect(() => {
    if (!isLoadedRef.current) return;
    if (prevTargetKeyRef.current === targetKey) return;

    prevTargetKeyRef.current = targetKey;
    if (!circleBounds) return;

    mapRef.current?.fitBounds(circleBounds, {
      padding: 32,
      maxZoom: 15,
      duration: getMapAnimationDuration(500),
    });
  }, [circleBounds, targetKey]);

  const handleSelectTarget = useCallback(
    (target: FocusTarget) => {
      if (!isLoadedRef.current || !mapRef.current) return;
      const point = target === "user" && user ? user : center;
      setSelectedFocus({ targetKey, target });
      mapRef.current.flyTo({
        center: [point.lng, point.lat],
        duration: getMapAnimationDuration(1000),
      });
    },
    [center, targetKey, user],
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
        "relative w-full h-64 rounded-lg overflow-hidden border",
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
        {circleData ? (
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
          label="Bounty hunt center"
        />
      </BaseMap>
      {user ? (
        <div
          role="group"
          aria-label="Focus map position"
          className="absolute top-2.5 right-2.5 z-10 inline-flex items-center rounded-md border bg-popover/90 p-0.5 text-xs shadow-sm backdrop-blur-sm"
        >
          {(
            [
              { id: "hunt", label: "Hunt" },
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
                  "rounded-sm px-2.5 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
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
