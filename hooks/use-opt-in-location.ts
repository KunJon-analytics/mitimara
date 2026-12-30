"use client";

import { useCallback, useRef, useState } from "react";

import {
  BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS,
  BALANCED_LOCATION_CACHE_MS,
  BALANCED_POSITION_OPTIONS,
  isLocationFresh,
} from "@/lib/location/policy";

export type OptInLocationStatus = "idle" | "locating" | "ready" | "error";

type CachedFix = {
  latitude: number;
  longitude: number;
  timestamp: number;
};

export function useOptInLocation() {
  const [status, setStatus] = useState<OptInLocationStatus>("idle");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cachedFixRef = useRef<CachedFix | null>(null);
  const locatingRef = useRef(false);

  const requestLocation = useCallback(
    (
      onSuccess?: (lat: number, lng: number) => void,
      onError?: (message: string) => void,
    ) => {
      const cached = cachedFixRef.current;
      if (
        cached &&
        isLocationFresh(cached.timestamp, Date.now(), BALANCED_LOCATION_CACHE_MS)
      ) {
        setLatitude(cached.latitude);
        setLongitude(cached.longitude);
        setStatus("ready");
        setError(null);
        onSuccess?.(cached.latitude, cached.longitude);
        return;
      }

      if (
        typeof navigator === "undefined" ||
        !navigator.geolocation ||
        typeof navigator.geolocation.getCurrentPosition !== "function"
      ) {
        const message = "Location is not supported in this browser.";
        setStatus("error");
        setError(message);
        onError?.(message);
        return;
      }

      if (locatingRef.current) {
        return;
      }

      const geo = navigator.geolocation;
      locatingRef.current = true;
      setStatus("locating");
      setError(null);

      const handleSuccess = (position: GeolocationPosition) => {
        locatingRef.current = false;
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        cachedFixRef.current = {
          latitude: lat,
          longitude: lng,
          timestamp: Date.now(),
        };
        setLatitude(lat);
        setLongitude(lng);
        setStatus("ready");
        setError(null);
        onSuccess?.(lat, lng);
      };

      const handleError = (
        geoError: GeolocationPositionError,
        allowFallback: boolean,
      ) => {
        if (allowFallback && (geoError.code === 2 || geoError.code === 3)) {
          geo.getCurrentPosition(
            handleSuccess,
            (fallbackError) => {
              handleError(fallbackError, false);
            },
            BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS,
          );
          return;
        }

        locatingRef.current = false;
        const message =
          geoError.message ||
          "Enable location permissions and try Near Me again.";
        setStatus("error");
        setError(message);
        onError?.(message);
      };

      geo.getCurrentPosition(
        handleSuccess,
        (geoError) => {
          handleError(geoError, true);
        },
        BALANCED_POSITION_OPTIONS,
      );
    },
    [],
  );

  return {
    status,
    latitude,
    longitude,
    error,
    requestLocation,
  };
}
