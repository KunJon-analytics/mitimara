import type { LocationDemand, LocationSample } from "./policy";

export type GeolocationState = {
  loading: boolean; accuracy: number | null; altitude: number | null;
  altitudeAccuracy: number | null; heading: number | null; latitude: number | null;
  longitude: number | null; speed: number | null; timestamp: number | null;
  error: GeolocationPositionError | null;
};

export type RequestedLocation = { latitude: number; longitude: number; accuracy: number | null };
export type RecordedPosition = { latitude: number; longitude: number; accuracy?: number | null };
export type LocationSnapshot = { state: GeolocationState; isRefining: boolean; activeDemand: LocationDemand };

export type LocationControllerDependencies = {
  getGeolocation?: () => Geolocation | null;
  getVisibilityState?: () => DocumentVisibilityState;
  onVisibilityChange?: (listener: () => void) => () => void;
  setTimeout?: (handler: () => void, timeout: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
  now?: () => number;
};

export type LocationController = {
  readonly state: GeolocationState; readonly isRefining: boolean; readonly activeDemand: LocationDemand;
  getSnapshot(): LocationSnapshot;
  subscribe(listener: () => void): () => void;
  registerDemand(mode: LocationDemand): () => void;
  retry(): void;
  refresh(mode?: LocationDemand): void;
  requestCurrentLocation(mode?: LocationDemand): Promise<RequestedLocation>;
  recordPosition(coords: RecordedPosition): void;
  destroy(): void;
};

export type Waiter = {
  resolve: (location: RequestedLocation) => void;
  reject: (error: GeolocationPositionError) => void;
};

export type BalancedAcquisition = {
  kind: "balanced"; token: number; geo: Geolocation;
  phase: "primary" | "fallback"; waiters: Waiter[];
};

export type PreciseAcquisition = {
  kind: "precise"; token: number; geo: Geolocation; watchId: number | null;
  timerId: unknown | null; best: LocationSample | null; waiters: Waiter[];
  paused: boolean; explicit: boolean;
};

export type ActiveAcquisition = BalancedAcquisition | PreciseAcquisition;
export type ControllerPatch = { state?: GeolocationState; isRefining?: boolean; activeDemand?: LocationDemand };

export type ResolvedLocationDependencies = {
  getGeolocation: () => Geolocation | null;
  getVisibilityState: () => DocumentVisibilityState;
  onVisibilityChange: (listener: () => void) => () => void;
  scheduleTimeout: (handler: () => void, timeout: number) => unknown;
  cancelTimeout: (handle: unknown) => void;
  now: () => number;
};

export type AcquisitionHost = {
  isDestroyed(): boolean; getState(): GeolocationState; apply(patch: ControllerPatch): void;
  getActive(): ActiveAcquisition | null; setActive(acquisition: ActiveAcquisition | null): void;
  nextToken(): number; getGeolocation(): Geolocation | null; now(): number;
  scheduleTimeout(handler: () => void, timeout: number): unknown;
  cancelTimeout(handle: unknown): void;
};

export function resolveDependencies(
  dependencies: LocationControllerDependencies = {},
): ResolvedLocationDependencies {
  return {
    getGeolocation:
      dependencies.getGeolocation ??
      (() => (typeof navigator === "undefined" || !navigator.geolocation ? null : navigator.geolocation)),
    getVisibilityState:
      dependencies.getVisibilityState ??
      (() => (typeof document === "undefined" ? "visible" : document.visibilityState)),
    onVisibilityChange:
      dependencies.onVisibilityChange ??
      ((listener: () => void) => {
        if (typeof document === "undefined") return () => {};
        document.addEventListener("visibilitychange", listener);
        return () => document.removeEventListener("visibilitychange", listener);
      }),
    scheduleTimeout:
      dependencies.setTimeout ??
      ((handler: () => void, timeout: number) => globalThis.setTimeout(handler, timeout)),
    cancelTimeout:
      dependencies.clearTimeout ??
      ((handle: unknown) => {
        globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>);
      }),
    now: dependencies.now ?? (() => Date.now()),
  };
}

export function createInitialState(): GeolocationState {
  return {
    loading: false, accuracy: null, altitude: null, altitudeAccuracy: null,
    heading: null, latitude: null, longitude: null, speed: null, timestamp: null, error: null,
  };
}

export function createUnsupportedError(): GeolocationPositionError {
  return { code: 0, message: "Location is not supported in this browser." } as GeolocationPositionError;
}

export function createTimeoutError(): GeolocationPositionError {
  return { code: 3, message: "Location request timed out." } as GeolocationPositionError;
}

export function createCancelledError(): GeolocationPositionError {
  return { code: 2, message: "Location request was cancelled." } as GeolocationPositionError;
}

export function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function sampleFromPosition(
  position: GeolocationPosition,
  fallbackTimestamp: number,
): LocationSample {
  const { coords } = position;
  const timestamp =
    typeof position.timestamp === "number" && Number.isFinite(position.timestamp)
      ? position.timestamp
      : fallbackTimestamp;
  return {
    latitude: coords.latitude, longitude: coords.longitude,
    accuracy: finiteOrNull(coords.accuracy), altitude: finiteOrNull(coords.altitude),
    altitudeAccuracy: finiteOrNull(coords.altitudeAccuracy), heading: finiteOrNull(coords.heading),
    speed: finiteOrNull(coords.speed), timestamp,
  };
}

export function sampleFromState(state: GeolocationState): LocationSample | null {
  if (state.latitude === null || state.longitude === null) return null;
  return {
    latitude: state.latitude, longitude: state.longitude, accuracy: state.accuracy,
    altitude: state.altitude, altitudeAccuracy: state.altitudeAccuracy, heading: state.heading,
    speed: state.speed, timestamp: state.timestamp ?? 0,
  };
}

export function stateFromSample(
  sample: LocationSample,
  error: GeolocationPositionError | null,
  loading: boolean,
): GeolocationState {
  return {
    loading, accuracy: sample.accuracy, altitude: sample.altitude,
    altitudeAccuracy: sample.altitudeAccuracy, heading: sample.heading,
    latitude: sample.latitude, longitude: sample.longitude, speed: sample.speed,
    timestamp: sample.timestamp, error,
  };
}

export function requestedFromSample(sample: LocationSample): RequestedLocation {
  return { latitude: sample.latitude, longitude: sample.longitude, accuracy: sample.accuracy };
}

export function statesEqual(a: GeolocationState, b: GeolocationState): boolean {
  return (
    a.loading === b.loading && a.accuracy === b.accuracy && a.altitude === b.altitude &&
    a.altitudeAccuracy === b.altitudeAccuracy && a.heading === b.heading &&
    a.latitude === b.latitude && a.longitude === b.longitude && a.speed === b.speed &&
    a.timestamp === b.timestamp && a.error === b.error
  );
}
