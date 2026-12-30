"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MapRef } from "react-map-gl/maplibre";

import {
  DEFAULT_MAP_ZOOM,
  getPointsBounds,
  type MapCoordinate,
} from "@/config/map";
import {
  hasMovedBeyondThreshold,
  LOCATION_UPDATE_DEADBAND_METERS,
} from "@/lib/location/policy";
import { BaseMap } from "./base-map";
import { TreeMarker, UserMarker } from "./map-pin";
import { getMapAnimationDuration } from "./use-map-theme";

type TreeMapProps = {
  latitude: number;
  longitude: number;
  userLocation?: MapCoordinate;
  className?: string;
};

export default function TreeMap({
  latitude,
  longitude,
  userLocation,
  className,
}: TreeMapProps) {
  const mapRef = useRef<MapRef>(null);
  const prevCoordsRef = useRef<MapCoordinate>({ latitude, longitude });
  const [isMapLoaded, setIsMapLoaded] = useState(false);

  const handleLoad = useCallback(() => {
    setIsMapLoaded(true);

    if (!userLocation) return;

    const bounds = getPointsBounds([{ latitude, longitude }, userLocation]);
    if (!bounds) return;

    mapRef.current?.fitBounds(bounds, {
      padding: 48,
      maxZoom: 15,
      duration: 0,
    });
  }, [latitude, longitude, userLocation]);

  useEffect(() => {
    if (!isMapLoaded) return;

    const prev = prevCoordsRef.current;
    if (prev.latitude === latitude && prev.longitude === longitude) {
      return;
    }

    if (
      !hasMovedBeyondThreshold(
        prevCoordsRef.current,
        { latitude, longitude },
        LOCATION_UPDATE_DEADBAND_METERS,
      )
    ) {
      return;
    }

    prevCoordsRef.current = { latitude, longitude };
    mapRef.current?.easeTo({
      center: [longitude, latitude],
      duration: getMapAnimationDuration(600),
    });
  }, [latitude, longitude, isMapLoaded]);

  return (
    <BaseMap
      ref={mapRef}
      initialViewState={{
        latitude,
        longitude,
        zoom: DEFAULT_MAP_ZOOM,
      }}
      onLoad={handleLoad}
      className={className}
    >
      {userLocation ? <UserMarker userLocation={userLocation} /> : null}
      <TreeMarker tree={{ latitude, longitude }} />
    </BaseMap>
  );
}
