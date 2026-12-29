"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type GeolocationState = {
  loading: boolean;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  heading: number | null;
  latitude: number | null;
  longitude: number | null;
  speed: number | null;
  timestamp: number | null;
  error: GeolocationPositionError | null;
};

// A "provider" is used to encapsulate only the
// components that needs the state in this context

export type LocationContextType = {
  state: GeolocationState;
  retry: () => void;
};

type LocationProviderProps = {
  children: ReactNode;
  locationTimeout?: number;
};

const defaultTimeout = 10 * 1000; // defaults to a 10s timeout

const initialLocationState: GeolocationState = {
  loading: true,
  accuracy: null,
  altitude: null,
  altitudeAccuracy: null,
  heading: null,
  latitude: null,
  longitude: null,
  speed: null,
  timestamp: null,
  error: null,
};

function createUnsupportedError(): GeolocationPositionError {
  return {
    code: 0,
    message: "Location is not supported in this browser.",
  } as GeolocationPositionError;
}

export const LocationContext = createContext<LocationContextType | null>(null);

export function LocationProvider({
  children,
  locationTimeout,
}: LocationProviderProps) {
  const timeout = locationTimeout || defaultTimeout;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<GeolocationState>(initialLocationState);

  useEffect(() => {
    let cancelled = false;

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      queueMicrotask(() => {
        if (cancelled) return;
        setState({
          ...initialLocationState,
          loading: false,
          error: createUnsupportedError(),
        });
      });

      return () => {
        cancelled = true;
      };
    }

    const options: PositionOptions = {
      enableHighAccuracy: true,
      timeout,
      maximumAge: 0,
    };

    const onSuccess = (position: GeolocationPosition) => {
      if (cancelled) return;

      const { coords } = position;
      setState({
        loading: false,
        accuracy: coords.accuracy,
        altitude: coords.altitude,
        altitudeAccuracy: coords.altitudeAccuracy,
        heading: coords.heading,
        latitude: coords.latitude,
        longitude: coords.longitude,
        speed: coords.speed,
        timestamp: position.timestamp,
        error: null,
      });
    };

    const onError = (error: GeolocationPositionError) => {
      if (cancelled) return;

      setState((previous) => {
        const hasPosition =
          previous.latitude !== null && previous.longitude !== null;

        if (hasPosition) {
          return { ...previous, loading: false };
        }

        return { ...previous, loading: false, error };
      });
    };

    navigator.geolocation.getCurrentPosition(onSuccess, onError, options);
    const watchId = navigator.geolocation.watchPosition(
      onSuccess,
      onError,
      options,
    );

    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [attempt, timeout]);

  const retry = useCallback(() => {
    setState({ ...initialLocationState });
    setAttempt((current) => current + 1);
  }, []);

  const value = useMemo(() => ({ state, retry }), [state, retry]);

  return (
    <LocationContext.Provider value={value}>
      {children}
    </LocationContext.Provider>
  );
}

export function useOptionalLocation(): LocationContextType | null {
  return useContext(LocationContext);
}

const useCurrentLocation = () => {
  const locationContext = useContext(LocationContext);

  if (!locationContext) {
    throw new Error(
      "useClient has to be used within <LocationContext.Provider>",
    );
  }

  return locationContext;
};

export default useCurrentLocation;
