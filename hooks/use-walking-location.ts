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
const SUPPORTED_ERROR = "Location is not supported in this browser.";
const READ_ERROR = "Unable to read your location.";

export type WalkingStopReason = "arrived" | "timeout";

export type WalkingLocationCoords = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null;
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

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function positionToSample(position: GeolocationPosition): LocationSample {
  const { coords } = position;
  const accuracy = finiteOrNull(coords.accuracy);
  const timestamp =
    typeof position.timestamp === "number" && Number.isFinite(position.timestamp)
      ? position.timestamp
      : Date.now();
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy,
    altitude: finiteOrNull(coords.altitude),
    altitudeAccuracy: finiteOrNull(coords.altitudeAccuracy),
    heading: finiteOrNull(coords.heading),
    speed: finiteOrNull(coords.speed),
    timestamp,
  };
}

function queueStateUpdate(update: () => void) {
  let cancelled = false;
  queueMicrotask(() => {
    if (!cancelled) update();
  });
  return () => {
    cancelled = true;
  };
}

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
  const targetRef = useRef({ latitude: targetLatitude, longitude: targetLongitude });
  const autoStoppedRef = useRef(false);

  useEffect(() => {
    onPositionRef.current = onPosition;
  }, [onPosition]);
  useEffect(() => {
    onAutoStopRef.current = onAutoStop;
  }, [onAutoStop]);
  useEffect(() => {
    targetRef.current = { latitude: targetLatitude, longitude: targetLongitude };
  }, [targetLatitude, targetLongitude]);

  useEffect(() => {
    if (!enabled) {
      return queueStateUpdate(() => {
        setIsActive(false);
        setIsPausedInBackground(false);
        setError(null);
        if (!autoStoppedRef.current) {
          setStopReason(null);
        }
      });
    }
    autoStoppedRef.current = false;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      return queueStateUpdate(() => {
        setIsActive(false);
        setIsPausedInBackground(false);
        setStopReason(null);
        setError(SUPPORTED_ERROR);
      });
    }

    const geo = navigator.geolocation;
    const hasDocument = typeof document !== "undefined";
    let stopped = false;
    let paused = false;
    let watchId: number | null = null;
    let session = 0;
    let lastSample: LocationSample | null = null;
    let maxTimer: ReturnType<typeof setTimeout> | null = null;
    let remainingMs = WALKING_WATCH_MAX_DURATION_MS;
    let timerStartedAt: number | null = null;
    let cancellationRequested = false;
    let errorOccurred = false;

    const clearMaxTimer = () => {
      if (maxTimer !== null) {
        clearTimeout(maxTimer);
        maxTimer = null;
      }
      if (timerStartedAt !== null) {
        remainingMs = Math.max(0, remainingMs - (Date.now() - timerStartedAt));
        timerStartedAt = null;
      }
    };
    const armMaxTimer = () => {
      clearMaxTimer();
      if (stopped) return;
      if (remainingMs <= 0) {
        autoStop("timeout");
        return;
      }
      timerStartedAt = Date.now();
      maxTimer = setTimeout(() => autoStop("timeout"), remainingMs);
    };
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
      autoStoppedRef.current = true;
      clearActiveWatch();
      clearMaxTimer();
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
        const sample = positionToSample(position);
        const coords: WalkingLocationCoords = {
          latitude: sample.latitude,
          longitude: sample.longitude,
          accuracy: sample.accuracy,
          altitude: sample.altitude,
          speed: sample.speed,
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
          onPositionRef.current(coords);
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
        onPositionRef.current(coords);
      };
      const onError = (geoError: GeolocationPositionError) => {
        if (stopped || currentSession !== session) return;
        errorOccurred = true;
        setError(geoError.message || READ_ERROR);
      };
      try {
        watchId = geo.watchPosition(onSuccess, onError, WALKING_POSITION_OPTIONS);
      } catch {
        errorOccurred = true;
        setError(READ_ERROR);
      }
    };
    const handleVisibilityChange = () => {
      if (stopped) return;
      const hidden =
        typeof document !== "undefined" && document.visibilityState === "hidden";
      if (hidden) {
        if (!paused) {
          paused = true;
          clearActiveWatch();
          clearMaxTimer();
          setIsPausedInBackground(true);
        }
        return;
      }
      if (paused) {
        paused = false;
        setIsPausedInBackground(false);
        if (remainingMs <= 0) {
          autoStop("timeout");
          return;
        }
        armMaxTimer();
        startWatch();
      }
    };

    if (hasDocument) document.addEventListener("visibilitychange", handleVisibilityChange);
    if (hasDocument && document.visibilityState === "hidden") paused = true;
    else {
      armMaxTimer();
      startWatch();
    }

    queueMicrotask(() => {
      if (cancellationRequested || stopped) return;
      setStopReason(null);
      if (!errorOccurred) setError(null);
      setIsActive(true);
      setIsPausedInBackground(paused);
    });

    return () => {
      cancellationRequested = true;
      stopped = true;
      clearActiveWatch();
      clearMaxTimer();
      if (hasDocument) {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }, [enabled]);

  return { isActive, isPausedInBackground, stopReason, error };
}
