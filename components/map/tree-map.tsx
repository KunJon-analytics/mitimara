"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Layer,
  Source,
  type MapRef,
} from "react-map-gl/maplibre";

import {
  DEFAULT_MAP_ZOOM,
  getPointsBounds,
  type MapCoordinate,
} from "@/config/map";
import {
  hasMovedBeyondThreshold,
  LOCATION_UPDATE_DEADBAND_METERS,
} from "@/lib/location/policy";
import { treeHexPolygonToGeoJson } from "@/lib/trees/map-utils";
import { BaseMap } from "./base-map";
import { TreeMarker, UserMarker } from "./map-pin";
import {
  getMapAnimationDuration,
  useMapTheme,
} from "./use-map-theme";

type TreeMapProps = {
  latitude: number;
  longitude: number;
  userLocation?: MapCoordinate;
  className?: string;
  isPublicExactPin?: boolean;
  hexBoundary?: [number, number][];
};

export default function TreeMap({
  latitude,
  longitude,
  userLocation,
  className,
  isPublicExactPin = true,
  hexBoundary,
}: TreeMapProps) {
  const mapRef = useRef<MapRef>(null);
  const prevCoordsRef = useRef<MapCoordinate>({ latitude, longitude });
  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const { overlayColors } = useMapTheme();
  const showPrivacyHex =
    isPublicExactPin === false &&
    hexBoundary !== undefined &&
    hexBoundary.length >= 4;

  const handleLoad = useCallback(() => {
    setIsMapLoaded(true);

    if (!userLocation) return;

    const points: MapCoordinate[] = [
      { latitude, longitude },
      userLocation,
    ];
    if (showPrivacyHex && hexBoundary) {
      for (const [lng, lat] of hexBoundary) {
        if (Number.isFinite(lng) && Number.isFinite(lat)) {
          points.push({ latitude: lat, longitude: lng });
        }
      }
    }

    const bounds = getPointsBounds(points);
    if (!bounds) return;

    mapRef.current?.fitBounds(bounds, {
      padding: 48,
      maxZoom: 15,
      duration: 0,
    });
  }, [hexBoundary, latitude, longitude, showPrivacyHex, userLocation]);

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
      {showPrivacyHex && hexBoundary ? (
        <Source
          id="tree-privacy-hex"
          type="geojson"
          data={treeHexPolygonToGeoJson(hexBoundary)}
        >
          <Layer
            id="tree-privacy-hex-fill"
            type="fill"
            paint={{
              "fill-color": overlayColors.radiusFill,
              "fill-opacity": overlayColors.radiusFillOpacity,
            }}
          />
          <Layer
            id="tree-privacy-hex-line"
            type="line"
            paint={{
              "line-color": overlayColors.radiusLine,
              "line-width": 1.5,
            }}
          />
        </Source>
      ) : (
        <TreeMarker tree={{ latitude, longitude }} />
      )}
    </BaseMap>
  );
}
