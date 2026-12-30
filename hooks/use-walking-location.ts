"use client";

import { useEffect, useRef, useState } from "react";

import {
  shouldAcceptLocationUpdate,
  WALKING_AUTO_STOP_METERS,
  WALKING_MIN_UPDATE_INTERVAL_MS,
  WALKING_UPDATE_DEADBAND_METERS,
  WALKING_WATCH_MAX_DURATION_MS,
  type LocationSample,
} from "@/lib/location/policy";
import { calculateDistance } from "@/lib/utils";

const WALKING_POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 10_000,
  maximumAge: 5_000,
};

export type WalkingStopReason = "arrived" | "timeout";

export type WalkingLocationCoords = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
};

type UseWalkingLocationOptions = {
  enabled: boolean;
  targetLatitude: number;
  targetLongitude: number;
  onPosition: (coords: WalkingLocationCoords) => void;
  onAutoStop?: (reason: WalkingStopReason) => void;
};

type UseWalkingLocationResult = {
  isActive: boolean;
  isPausedInBackground: boolean;
  stopReason: WalkingStopReason | null;
  error: string | null;
};

export function useWalkingLocation({
  enabled,
  targetLatitude,
  targetLongitude,
  onPosition,
  onAutoStop,
}: UseWalkingLocationOptions): UseWalkingLocationResult {
  const [isActive, setIsActive] = useState(false);
  const [isPausedInBackground, setIsPausedInBackground] = useState(false);
  const [stopReason, setStopReason] = useState<WalkingStopReason | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onPositionRef = useRef(onPosition);
  const onAutoStopRef = useRef(onAutoStop);
  const targetRef = useRef({
    latitude: targetLatitude,
    longitude: targetLongitude,
  });

  useEffect(() => {
    onPositionRef.current = onPosition;
  }, [onPosition]);

  useEffect(() => {
    onAutoStopRef.current = onAutoStop;
  }, [onAutoStop]);

  useEffect(() => {
    targetRef.current = {
      latitude: targetLatitude,
      longitude: targetLongitude,
    };
  }, [targetLatitude, targetLongitude]);

  useEffect(() => {
    if (!enabled) {
      let cancelled = false;
      queueMicrotask(() => {
        if (cancelled) return;
        setIsActive(false);
        setIsPausedInBackground(false);
        setError(null);
      });
      return () => {
        cancelled = true;
      };
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      let cancelled = false;
      queueMicrotask(() => {
        if (cancelled) return;
        setIsActive(false);
        setIsPausedInBackground(false);
        setStopReason(null);
        setError("Location is not supported in this browser.");
      });
      return () => {
        cancelled = true;
      };
    }

    const geo = navigator.geolocation;
    const hasDocument = typeof document !== "undefined";
    let stopped = false;
    let paused = false;
    let watchId: number | null = null;
    let session = 0;
    let lastSample: LocationSample | null = null;
    let maxTimer: ReturnType<typeof setTimeout> | null = null;
    let cancellationRequested = false;
    let errorOccurred = false;

    const clearActiveWatch = () => {
      session += 1;
      if (watchId !== null) {
        geo.clearWatch(watchId);
        watchId = null;
      }
    };

    const autoStop = (reason: WalkingStopReason) => {
      if (stopped) return;
      stopped = true;
      clearActiveWatch();
      if (maxTimer !== null) {
        clearTimeout(maxTimer);
        maxTimer = null;
      }
      setIsActive(false);
      setIsPausedInBackground(false);
      setStopReason(reason);
      onAutoStopRef.current?.(reason);
    };

    const startWatch = () => {
      if (stopped) return;
      const currentSession = ++session;

      const onSuccess = (position: GeolocationPosition) => {
        if (stopped || currentSession !== session) return;

        const { coords } = position;
        const accuracy =
          typeof coords.accuracy === "number" &&
          Number.isFinite(coords.accuracy)
            ? coords.accuracy
            : null;
        const timestamp =
          typeof position.timestamp === "number" &&
          Number.isFinite(position.timestamp)
            ? position.timestamp
            : Date.now();
        const sample: LocationSample = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          timestamp,
        };

        const target = targetRef.current;
        const distanceMeters =
          calculateDistance(
            coords.latitude,
            coords.longitude,
            target.latitude,
            target.longitude,
          ) * 1000;

        if (distanceMeters <= WALKING_AUTO_STOP_METERS) {
          lastSample = sample;
          setError(null);
          onPositionRef.current({
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracy,
          });
          autoStop("arrived");
          return;
        }

        if (
          !shouldAcceptLocationUpdate(lastSample, sample, {
            deadbandMeters: WALKING_UPDATE_DEADBAND_METERS,
            minIntervalMs: WALKING_MIN_UPDATE_INTERVAL_MS,
          })
        ) {
          return;
        }

        lastSample = sample;
        setError(null);
        onPositionRef.current({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy,
        });
      };

      const onError = (geoError: GeolocationPositionError) => {
        if (stopped || currentSession !== session) return;
        errorOccurred = true;
        setError(geoError.message || "Unable to read your location.");
      };

      try {
        watchId = geo.watchPosition(
          onSuccess,
          onError,
          WALKING_POSITION_OPTIONS,
        );
      } catch {
        errorOccurred = true;
        setError("Unable to read your location.");
      }
    };

    const handleVisibilityChange = () => {
      if (stopped) return;

      const hidden =
        typeof document !== "undefined" &&
        document.visibilityState === "hidden";

      if (hidden) {
        if (!paused) {
          paused = true;
          clearActiveWatch();
          setIsPausedInBackground(true);
        }
        return;
      }

      if (paused) {
        paused = false;
        setIsPausedInBackground(false);
        startWatch();
      }
    };

    if (hasDocument) {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    maxTimer = setTimeout(() => {
      autoStop("timeout");
    }, WALKING_WATCH_MAX_DURATION_MS);

    const startsHidden =
      hasDocument && document.visibilityState === "hidden";
    if (startsHidden) {
      paused = true;
    } else {
      startWatch();
    }

    queueMicrotask(() => {
      if (cancellationRequested || stopped) return;
      setStopReason(null);
      if (!errorOccurred) {
        setError(null);
      }
      setIsActive(true);
      setIsPausedInBackground(paused);
    });

    return () => {
      cancellationRequested = true;
      stopped = true;
      clearActiveWatch();
      if (maxTimer !== null) {
        clearTimeout(maxTimer);
        maxTimer = null;
      }
      if (hasDocument) {
        document.removeEventListener(
          "visibilitychange",
          handleVisibilityChange,
        );
      }
    };
  }, [enabled]);

  return {
    isActive,
    isPausedInBackground,
    stopReason,
    error,
  };
}
