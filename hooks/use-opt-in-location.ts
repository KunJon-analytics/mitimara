"use client";

import { useCallback, useState } from "react";

export type OptInLocationStatus = "idle" | "locating" | "ready" | "error";

export function useOptInLocation() {
  const [status, setStatus] = useState<OptInLocationStatus>("idle");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requestLocation = useCallback(
    (
      onSuccess?: (lat: number, lng: number) => void,
      onError?: (message: string) => void,
    ) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        const message = "Location is not supported in this browser.";
        setStatus("error");
        setError(message);
        onError?.(message);
        return;
      }

      setStatus("locating");
      setError(null);

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = position.coords.latitude;
          const lng = position.coords.longitude;
          setLatitude(lat);
          setLongitude(lng);
          setStatus("ready");
          setError(null);
          onSuccess?.(lat, lng);
        },
        (geoError) => {
          const message =
            geoError.message ||
            "Enable location permissions and try Near Me again.";
          setStatus("error");
          setError(message);
          onError?.(message);
        },
        {
          enableHighAccuracy: true,
          timeout: 10_000,
          maximumAge: 60_000,
        },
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
