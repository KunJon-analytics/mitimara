"use client";

import useCurrentLocation from "@/components/providers/location-provider";
import { useOptInLocation } from "@/hooks/use-opt-in-location";
import type { Coords, LocationControlsState } from "./trees-filters-shared";

export function useProviderTreesFiltersLocation(): LocationControlsState {
  const {
    state: {
      latitude: deviceLat,
      longitude: deviceLng,
      loading: locationLoading,
      error: locationError,
    },
    requestCurrentLocation,
  } = useCurrentLocation();

  const requestLocation = (
    onSuccess: (coords: Coords) => void,
    onError: (message: string) => void,
  ) => {
    if (deviceLat !== null && deviceLng !== null) {
      onSuccess({ latitude: deviceLat, longitude: deviceLng });
      return;
    }
    void requestCurrentLocation("balanced")
      .then((coords) => {
        onSuccess({ latitude: coords.latitude, longitude: coords.longitude });
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error
            ? error.message
            : typeof error === "object" &&
                error !== null &&
                "message" in error &&
                typeof error.message === "string"
              ? error.message
              : "Enable location permissions and try again.";
        onError(message);
      });
  };

  return {
    locationLoading,
    hasLocationError: Boolean(locationError),
    cachedCoords:
      deviceLat !== null && deviceLng !== null
        ? { latitude: deviceLat, longitude: deviceLng }
        : null,
    requestLocation,
  };
}

export function useOptInTreesFiltersLocation(): LocationControlsState {
  const {
    status,
    latitude: deviceLat,
    longitude: deviceLng,
    error,
    requestLocation: requestOptInLocation,
  } = useOptInLocation();

  const requestLocation = (
    onSuccess: (coords: Coords) => void,
    onError: (message: string) => void,
  ) => {
    if (deviceLat !== null && deviceLng !== null) {
      onSuccess({ latitude: deviceLat, longitude: deviceLng });
      return;
    }
    requestOptInLocation(
      (lat, lng) => onSuccess({ latitude: lat, longitude: lng }),
      (message) => onError(message),
    );
  };

  return {
    locationLoading: status === "locating",
    hasLocationError: Boolean(error),
    cachedCoords:
      deviceLat !== null && deviceLng !== null
        ? { latitude: deviceLat, longitude: deviceLng }
        : null,
    requestLocation,
  };
}
