"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  createLocationController,
  type GeolocationState,
  type RequestedLocation,
} from "@/lib/location/controller";
import type { LocationDemand } from "@/lib/location/policy";

export type { GeolocationState } from "@/lib/location/controller";

// A "provider" is used to encapsulate only the
// components that needs the state in this context

export type LocationContextType = {
  state: GeolocationState;
  retry: () => void;
  refresh: (mode?: "balanced" | "precise") => void;
  requestCurrentLocation: (
    mode?: "balanced" | "precise",
  ) => Promise<RequestedLocation>;
  recordPosition: (coords: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
  }) => void;
  isRefining: boolean;
  activeDemand: LocationDemand;
  registerDemand: (mode: LocationDemand) => () => void;
};

type LocationProviderProps = {
  children: ReactNode;
  locationTimeout?: number;
};

export const LocationContext = createContext<LocationContextType | null>(null);

export function LocationProvider({
  children,
}: LocationProviderProps) {
  const [controller] = useState(() => createLocationController());
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const pendingDestroyRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (pendingDestroyRef.current !== null) {
      clearTimeout(pendingDestroyRef.current);
      pendingDestroyRef.current = null;
    }

    return () => {
      // Defer one tick so React Strict Mode's mount/unmount/mount cycle does
      // not leave the provider bound to a destroyed controller.
      pendingDestroyRef.current = setTimeout(() => {
        pendingDestroyRef.current = null;
        controller.destroy();
      }, 0);
    };
  }, [controller]);

  const retry = useCallback(() => {
    controller.retry();
  }, [controller]);

  const refresh = useCallback(
    (mode?: "balanced" | "precise") => {
      controller.refresh(mode);
    },
    [controller],
  );

  const requestCurrentLocation = useCallback(
    (mode?: "balanced" | "precise") => controller.requestCurrentLocation(mode),
    [controller],
  );

  const recordPosition = useCallback(
    (coords: {
      latitude: number;
      longitude: number;
      accuracy?: number | null;
    }) => {
      controller.recordPosition(coords);
    },
    [controller],
  );

  const value = useMemo<LocationContextType>(
    () => ({
      state: snapshot.state,
      retry,
      refresh,
      requestCurrentLocation,
      recordPosition,
      isRefining: snapshot.isRefining,
      activeDemand: snapshot.activeDemand,
      registerDemand: controller.registerDemand,
    }),
    [
      snapshot,
      retry,
      refresh,
      requestCurrentLocation,
      recordPosition,
      controller,
    ],
  );

  return (
    <LocationContext.Provider value={value}>
      {children}
    </LocationContext.Provider>
  );
}

export function useOptionalLocation(): LocationContextType | null {
  return useContext(LocationContext);
}

const useCurrentLocation = (options?: { demand?: LocationDemand }) => {
  const locationContext = useContext(LocationContext);

  if (!locationContext) {
    throw new Error(
      "useClient has to be used within <LocationContext.Provider>",
    );
  }

  const demand = options?.demand ?? "passive";
  const { registerDemand } = locationContext;

  useEffect(() => {
    if (demand === "passive") return;
    return registerDemand(demand);
  }, [demand, registerDemand]);

  return locationContext;
};

export default useCurrentLocation;
