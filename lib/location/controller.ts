import {
  BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS,
  BALANCED_LOCATION_CACHE_MS,
  BALANCED_POSITION_OPTIONS,
  hasAchievedPrecision,
  isLocationFresh,
  pickBetterLocationSample,
  PRECISE_POSITION_OPTIONS,
  PRECISE_SETTLE_TIMEOUT_MS,
  PRECISE_TARGET_ACCURACY_METERS,
  resolveHighestDemand,
  shouldAcceptLocationUpdate,
  type LocationDemand,
  type LocationSample,
} from "./policy";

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

export type RequestedLocation = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
};

export type RecordedPosition = {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
};

export type LocationSnapshot = {
  state: GeolocationState;
  isRefining: boolean;
  activeDemand: LocationDemand;
};

export type LocationControllerDependencies = {
  getGeolocation?: () => Geolocation | null;
  getVisibilityState?: () => DocumentVisibilityState;
  onVisibilityChange?: (listener: () => void) => () => void;
  setTimeout?: (handler: () => void, timeout: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
  now?: () => number;
};

export type LocationController = {
  readonly state: GeolocationState;
  readonly isRefining: boolean;
  readonly activeDemand: LocationDemand;
  getSnapshot(): LocationSnapshot;
  subscribe(listener: () => void): () => void;
  registerDemand(mode: LocationDemand): () => void;
  retry(): void;
  refresh(mode?: LocationDemand): void;
  requestCurrentLocation(mode?: LocationDemand): Promise<RequestedLocation>;
  recordPosition(coords: RecordedPosition): void;
  destroy(): void;
};

type Waiter = {
  resolve: (location: RequestedLocation) => void;
  reject: (error: GeolocationPositionError) => void;
};

type BalancedAcquisition = {
  kind: "balanced";
  token: number;
  geo: Geolocation;
  phase: "primary" | "fallback";
  waiters: Waiter[];
};

type PreciseAcquisition = {
  kind: "precise";
  token: number;
  geo: Geolocation;
  watchId: number | null;
  timerId: unknown | null;
  best: LocationSample | null;
  waiters: Waiter[];
  paused: boolean;
  explicit: boolean;
};

type ActiveAcquisition = BalancedAcquisition | PreciseAcquisition;

function createInitialState(): GeolocationState {
  return {
    loading: false,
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
}

function createUnsupportedError(): GeolocationPositionError {
  return {
    code: 0,
    message: "Location is not supported in this browser.",
  } as GeolocationPositionError;
}

function createTimeoutError(): GeolocationPositionError {
  return {
    code: 3,
    message: "Location request timed out.",
  } as GeolocationPositionError;
}

function createCancelledError(): GeolocationPositionError {
  return {
    code: 2,
    message: "Location request was cancelled.",
  } as GeolocationPositionError;
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sampleFromPosition(
  position: GeolocationPosition,
  fallbackTimestamp: number,
): LocationSample {
  const { coords } = position;
  const timestamp =
    typeof position.timestamp === "number" && Number.isFinite(position.timestamp)
      ? position.timestamp
      : fallbackTimestamp;

  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: finiteOrNull(coords.accuracy),
    altitude: finiteOrNull(coords.altitude),
    altitudeAccuracy: finiteOrNull(coords.altitudeAccuracy),
    heading: finiteOrNull(coords.heading),
    speed: finiteOrNull(coords.speed),
    timestamp,
  };
}

function sampleFromState(state: GeolocationState): LocationSample | null {
  if (state.latitude === null || state.longitude === null) {
    return null;
  }

  return {
    latitude: state.latitude,
    longitude: state.longitude,
    accuracy: state.accuracy,
    altitude: state.altitude,
    altitudeAccuracy: state.altitudeAccuracy,
    heading: state.heading,
    speed: state.speed,
    timestamp: state.timestamp ?? 0,
  };
}

function stateFromSample(
  sample: LocationSample,
  error: GeolocationPositionError | null,
  loading: boolean,
): GeolocationState {
  return {
    loading,
    accuracy: sample.accuracy,
    altitude: sample.altitude,
    altitudeAccuracy: sample.altitudeAccuracy,
    heading: sample.heading,
    latitude: sample.latitude,
    longitude: sample.longitude,
    speed: sample.speed,
    timestamp: sample.timestamp,
    error,
  };
}

function requestedFromSample(sample: LocationSample): RequestedLocation {
  return {
    latitude: sample.latitude,
    longitude: sample.longitude,
    accuracy: sample.accuracy,
  };
}

function statesEqual(a: GeolocationState, b: GeolocationState): boolean {
  return (
    a.loading === b.loading &&
    a.accuracy === b.accuracy &&
    a.altitude === b.altitude &&
    a.altitudeAccuracy === b.altitudeAccuracy &&
    a.heading === b.heading &&
    a.latitude === b.latitude &&
    a.longitude === b.longitude &&
    a.speed === b.speed &&
    a.timestamp === b.timestamp &&
    a.error === b.error
  );
}

export function createLocationController(
  dependencies: LocationControllerDependencies = {},
): LocationController {
  const getGeolocation =
    dependencies.getGeolocation ??
    (() => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        return null;
      }
      return navigator.geolocation;
    });

  const getVisibilityState =
    dependencies.getVisibilityState ??
    (() =>
      typeof document === "undefined"
        ? "visible"
        : document.visibilityState);

  const onVisibilityChange =
    dependencies.onVisibilityChange ??
    ((listener: () => void) => {
      if (typeof document === "undefined") {
        return () => {};
      }
      document.addEventListener("visibilitychange", listener);
      return () => {
        document.removeEventListener("visibilitychange", listener);
      };
    });

  const scheduleTimeout =
    dependencies.setTimeout ??
    ((handler: () => void, timeout: number) =>
      globalThis.setTimeout(handler, timeout));

  const cancelTimeout =
    dependencies.clearTimeout ??
    ((handle: unknown) => {
      globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>);
    });

  const now = dependencies.now ?? (() => Date.now());

  let state = createInitialState();
  let isRefining = false;
  let activeDemand: LocationDemand = "passive";
  let destroyed = false;
  let snapshot: LocationSnapshot = { state, isRefining, activeDemand };
  let activeAcquisition: ActiveAcquisition | null = null;

  const listeners = new Set<() => void>();
  const demandTokens = new Map<number, LocationDemand>();
  let nextDemandToken = 1;
  let nextAcquisitionToken = 1;

  function apply(next: {
    state?: GeolocationState;
    isRefining?: boolean;
    activeDemand?: LocationDemand;
  }) {
    if (destroyed) return;

    let changed = false;

    if (next.state !== undefined && !statesEqual(state, next.state)) {
      state = next.state;
      changed = true;
    }

    if (next.isRefining !== undefined && next.isRefining !== isRefining) {
      isRefining = next.isRefining;
      changed = true;
    }

    if (next.activeDemand !== undefined && next.activeDemand !== activeDemand) {
      activeDemand = next.activeDemand;
      changed = true;
    }

    if (!changed) return;

    snapshot = { state, isRefining, activeDemand };
    for (const listener of [...listeners]) {
      listener();
    }
  }

  function settleWaitersResolve(
    acquisition: ActiveAcquisition,
    sample: LocationSample,
  ) {
    const waiters = acquisition.waiters.splice(0);
    const value = requestedFromSample(sample);
    for (const waiter of waiters) {
      waiter.resolve(value);
    }
  }

  function settleWaitersReject(
    acquisition: ActiveAcquisition,
    error: GeolocationPositionError,
  ) {
    const waiters = acquisition.waiters.splice(0);
    for (const waiter of waiters) {
      waiter.reject(error);
    }
  }

  function clearPreciseWatch(acquisition: PreciseAcquisition) {
    if (acquisition.watchId !== null) {
      const watchId = acquisition.watchId;
      acquisition.watchId = null;
      acquisition.geo.clearWatch(watchId);
    }

    if (acquisition.timerId !== null) {
      const timerId = acquisition.timerId;
      acquisition.timerId = null;
      cancelTimeout(timerId);
    }
  }

  function detachActiveAcquisition(): Waiter[] {
    const acquisition = activeAcquisition;
    if (!acquisition) return [];
    activeAcquisition = null;

    if (acquisition.kind === "precise") {
      clearPreciseWatch(acquisition);
    }

    return acquisition.waiters.splice(0);
  }

  function cancelActiveAcquisition(reason: "demand-drop" | "destroy") {
    const acquisition = activeAcquisition;

    if (!acquisition) {
      if (reason === "demand-drop") {
        apply({
          state: { ...state, loading: false },
          isRefining: false,
        });
      }
      return;
    }

    activeAcquisition = null;
    const waiters = acquisition.waiters.splice(0);

    if (acquisition.kind === "precise") {
      clearPreciseWatch(acquisition);
    }

    const current = sampleFromState(state);
    for (const waiter of waiters) {
      if (current) {
        waiter.resolve(requestedFromSample(current));
      } else {
        waiter.reject(createCancelledError());
      }
    }

    if (reason === "demand-drop") {
      apply({
        state: { ...state, loading: false },
        isRefining: false,
      });
    }
  }

  function handlePreciseTimeout(acquisition: PreciseAcquisition) {
    if (activeAcquisition !== acquisition) return;

    const best = acquisition.best;
    activeAcquisition = null;
    clearPreciseWatch(acquisition);

    if (best) {
      settleWaitersResolve(acquisition, best);
      apply({
        state: stateFromSample(best, null, false),
        isRefining: false,
      });
      return;
    }

    const error = state.error ?? createTimeoutError();
    settleWaitersReject(acquisition, error);
    apply({
      state: { ...state, loading: false, error },
      isRefining: false,
    });
  }

  function handlePreciseError(
    acquisition: PreciseAcquisition,
    error: GeolocationPositionError,
  ) {
    const captured = acquisition.best ?? sampleFromState(state);

    if (error.code === 1) {
      activeAcquisition = null;
      clearPreciseWatch(acquisition);

      if (captured) {
        settleWaitersResolve(acquisition, captured);
        apply({
          state: stateFromSample(captured, null, false),
          isRefining: false,
        });
      } else {
        settleWaitersReject(acquisition, error);
        apply({
          state: { ...state, loading: false, error },
          isRefining: false,
        });
      }
      return;
    }

    if (captured) {
      const hasStatePosition =
        state.latitude !== null && state.longitude !== null;
      apply({
        state: hasStatePosition
          ? { ...state, loading: false, error: null }
          : stateFromSample(captured, null, false),
      });
      return;
    }

    activeAcquisition = null;
    clearPreciseWatch(acquisition);
    settleWaitersReject(acquisition, error);
    apply({
      state: { ...state, loading: false, error },
      isRefining: false,
    });
  }

  function handlePreciseSuccess(
    acquisition: PreciseAcquisition,
    position: GeolocationPosition,
  ) {
    const sample = sampleFromPosition(position, now());
    const prev = sampleFromState(state);
    const accepted = shouldAcceptLocationUpdate(prev, sample);
    const best = pickBetterLocationSample(acquisition.best, sample);
    acquisition.best = best;

    const reachedPrecision =
      sample.accuracy !== null &&
      Number.isFinite(sample.accuracy) &&
      sample.accuracy <= PRECISE_TARGET_ACCURACY_METERS;

    if (reachedPrecision) {
      activeAcquisition = null;
      clearPreciseWatch(acquisition);
      settleWaitersResolve(acquisition, best);
      apply({
        state: stateFromSample(best, null, false),
        isRefining: false,
      });
      return;
    }

    if (accepted) {
      apply({ state: stateFromSample(sample, null, false) });
    }
  }

  function armPreciseWatch(acquisition: PreciseAcquisition) {
    const token = acquisition.token;

    acquisition.timerId = scheduleTimeout(() => {
      if (
        destroyed ||
        activeAcquisition !== acquisition ||
        acquisition.token !== token
      ) {
        return;
      }
      handlePreciseTimeout(acquisition);
    }, PRECISE_SETTLE_TIMEOUT_MS);

    let watchId: number;
    try {
      watchId = acquisition.geo.watchPosition(
        (position) => {
          if (
            destroyed ||
            activeAcquisition !== acquisition ||
            acquisition.token !== token ||
            acquisition.paused
          ) {
            return;
          }
          handlePreciseSuccess(acquisition, position);
        },
        (error) => {
          if (
            destroyed ||
            activeAcquisition !== acquisition ||
            acquisition.token !== token ||
            acquisition.paused
          ) {
            return;
          }
          handlePreciseError(acquisition, error);
        },
        PRECISE_POSITION_OPTIONS,
      );
    } catch {
      if (
        activeAcquisition === acquisition &&
        acquisition.token === token
      ) {
        handlePreciseError(acquisition, {
          code: 2,
          message: "Unable to start watching your location.",
        } as GeolocationPositionError);
      }
      return;
    }

    if (activeAcquisition === acquisition && acquisition.token === token) {
      acquisition.watchId = watchId;
    } else {
      acquisition.geo.clearWatch(watchId);
    }
  }

  function acquirePrecise(waiters: Waiter[], explicit: boolean) {
    const current = sampleFromState(state);

    if (
      current &&
      hasAchievedPrecision(
        { accuracy: current.accuracy, timestamp: current.timestamp },
        now(),
      )
    ) {
      const hasChanges = state.loading || state.error !== null;
      if (hasChanges) {
        apply({ state: { ...state, loading: false, error: null } });
      }
      const settled = waiters.splice(0);
      const value = requestedFromSample(current);
      for (const waiter of settled) {
        waiter.resolve(value);
      }
      return;
    }

    if (activeAcquisition?.kind === "precise") {
      activeAcquisition.waiters.push(...waiters);
      if (explicit) {
        activeAcquisition.explicit = true;
      }
      return;
    }

    let pendingWaiters = waiters;
    if (activeAcquisition?.kind === "balanced") {
      pendingWaiters = [...detachActiveAcquisition(), ...waiters];
    }

    const geo = getGeolocation();
    if (!geo) {
      const error = createUnsupportedError();
      const rejected = pendingWaiters.splice(0);
      apply({
        state: { ...state, loading: false, error },
        isRefining: false,
      });
      for (const waiter of rejected) {
        waiter.reject(error);
      }
      return;
    }

    const acquisition: PreciseAcquisition = {
      kind: "precise",
      token: nextAcquisitionToken++,
      geo,
      watchId: null,
      timerId: null,
      best: null,
      waiters: [...pendingWaiters],
      paused: false,
      explicit,
    };
    activeAcquisition = acquisition;

    apply({
      state: { ...state, loading: current === null, error: null },
      isRefining: true,
    });
    armPreciseWatch(acquisition);
  }

  function acquireBalanced(waiters: Waiter[]) {
    const current = sampleFromState(state);

    if (
      current &&
      isLocationFresh(current.timestamp, now(), BALANCED_LOCATION_CACHE_MS)
    ) {
      if (state.loading || state.error !== null) {
        apply({ state: { ...state, loading: false, error: null } });
      }
      const settled = waiters.splice(0);
      const value = requestedFromSample(current);
      for (const waiter of settled) {
        waiter.resolve(value);
      }
      return;
    }

    if (activeAcquisition?.kind === "balanced") {
      activeAcquisition.waiters.push(...waiters);
      return;
    }

    if (activeAcquisition?.kind === "precise") {
      activeAcquisition.waiters.push(...waiters);
      return;
    }

    const geo = getGeolocation();
    if (!geo) {
      const error = createUnsupportedError();
      const rejected = waiters.splice(0);
      apply({
        state: { ...state, loading: false, error },
        isRefining: false,
      });
      for (const waiter of rejected) {
        waiter.reject(error);
      }
      return;
    }

    const acquisition: BalancedAcquisition = {
      kind: "balanced",
      token: nextAcquisitionToken++,
      geo,
      phase: "primary",
      waiters: [...waiters],
    };
    activeAcquisition = acquisition;

    apply({
      state: { ...state, loading: current === null, error: null },
      isRefining: false,
    });

    const requestPosition = (
      phase: "primary" | "fallback",
      options: Readonly<PositionOptions>,
    ) => {
      const token = acquisition.token;
      const onSuccess = (position: GeolocationPosition) => {
        if (
          destroyed ||
          activeAcquisition !== acquisition ||
          acquisition.token !== token
        ) {
          return;
        }
        const sample = sampleFromPosition(position, now());
        activeAcquisition = null;
        settleWaitersResolve(acquisition, sample);
        apply({ state: stateFromSample(sample, null, false) });
      };
      const onError = (error: GeolocationPositionError) => {
        if (
          destroyed ||
          activeAcquisition !== acquisition ||
          acquisition.token !== token
        ) {
          return;
        }

        if (
          phase === "primary" &&
          (error.code === 2 || error.code === 3)
        ) {
          acquisition.phase = "fallback";
          requestPosition("fallback", BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS);
          return;
        }

        activeAcquisition = null;
        const hasPosition = sampleFromState(state) !== null;
        if (hasPosition) {
          apply({ state: { ...state, loading: false } });
        } else {
          apply({ state: { ...state, loading: false, error } });
        }
        settleWaitersReject(acquisition, error);
      };

      try {
        acquisition.geo.getCurrentPosition(onSuccess, onError, options);
      } catch {
        onError({
          code: 2,
          message: "Unable to read your current location.",
        } as GeolocationPositionError);
      }
    };

    requestPosition("primary", BALANCED_POSITION_OPTIONS);
  }

  function reconcileDemand() {
    if (destroyed) return;

    const prevDemand = activeDemand;
    const nextDemand = resolveHighestDemand(demandTokens.values());
    apply({ activeDemand: nextDemand });

    if (nextDemand === "passive") {
      if (prevDemand !== "passive") {
        cancelActiveAcquisition("demand-drop");
      }
      return;
    }

    if (nextDemand === "precise") {
      if (activeAcquisition?.kind === "precise") return;
      if (activeAcquisition?.kind === "balanced") {
        const transferred = detachActiveAcquisition();
        acquirePrecise(transferred, false);
        return;
      }
      acquirePrecise([], false);
      return;
    }

    if (activeAcquisition?.kind === "balanced") return;
    if (activeAcquisition?.kind === "precise") {
      if (prevDemand === "precise") {
        cancelActiveAcquisition("demand-drop");
        acquireBalanced([]);
      }
      return;
    }

    acquireBalanced([]);
  }

  function registerDemand(mode: LocationDemand): () => void {
    if (destroyed) return () => {};

    const token = nextDemandToken++;
    demandTokens.set(token, mode);
    reconcileDemand();

    let unregistered = false;
    return () => {
      if (unregistered) return;
      unregistered = true;
      if (!demandTokens.delete(token)) return;
      if (destroyed) return;
      reconcileDemand();
    };
  }

  function retry() {
    if (destroyed) return;

    if (state.error !== null) {
      apply({ state: { ...state, error: null } });
    }

    if (activeDemand === "passive" || activeAcquisition) {
      return;
    }

    if (activeDemand === "precise") {
      acquirePrecise([], false);
    } else {
      acquireBalanced([]);
    }
  }

  function refresh(mode?: LocationDemand) {
    if (destroyed) return;

    const requested =
      mode ?? (activeDemand === "passive" ? "balanced" : activeDemand);
    const effective = resolveHighestDemand([activeDemand, requested]);

    if (effective === "passive") return;

    if (effective === "precise") {
      if (activeAcquisition?.kind === "precise") {
        activeAcquisition.explicit = true;
        return;
      }
      acquirePrecise([], true);
      return;
    }

    if (
      activeAcquisition?.kind === "precise" ||
      activeAcquisition?.kind === "balanced"
    ) {
      return;
    }

    acquireBalanced([]);
  }

  function requestCurrentLocation(
    mode?: LocationDemand,
  ): Promise<RequestedLocation> {
    if (destroyed) {
      return Promise.reject(createCancelledError());
    }

    const requested =
      mode ?? (activeDemand === "passive" ? "balanced" : activeDemand);

    if (requested === "passive") {
      const current = sampleFromState(state);
      if (current) {
        return Promise.resolve(requestedFromSample(current));
      }
      return Promise.reject(createCancelledError());
    }

    const effective = resolveHighestDemand([activeDemand, requested]);

    return new Promise<RequestedLocation>((resolve, reject) => {
      const waiter: Waiter = { resolve, reject };

      if (effective === "precise") {
        if (activeAcquisition?.kind === "precise") {
          activeAcquisition.waiters.push(waiter);
          activeAcquisition.explicit = true;
          return;
        }
        acquirePrecise([waiter], true);
        return;
      }

      if (activeAcquisition?.kind === "precise") {
        activeAcquisition.waiters.push(waiter);
        return;
      }

      acquireBalanced([waiter]);
    });
  }

  function recordPosition(coords: RecordedPosition) {
    if (destroyed) return;
    if (
      !Number.isFinite(coords.latitude) ||
      !Number.isFinite(coords.longitude)
    ) {
      return;
    }

    const sample: LocationSample = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: finiteOrNull(coords.accuracy),
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      timestamp: now(),
    };

    apply({ state: stateFromSample(sample, null, false) });
  }

  function handleVisibilityChange() {
    if (destroyed) return;

    const visibility = getVisibilityState();

    if (visibility === "hidden") {
      const acquisition = activeAcquisition;
      if (
        acquisition &&
        acquisition.kind === "precise" &&
        !acquisition.paused
      ) {
        acquisition.paused = true;
        clearPreciseWatch(acquisition);
      }
      return;
    }

    const acquisition = activeAcquisition;
    if (
      acquisition &&
      acquisition.kind === "precise" &&
      acquisition.paused &&
      (activeDemand === "precise" || acquisition.explicit)
    ) {
      acquisition.paused = false;
      armPreciseWatch(acquisition);
    }
  }

  let removeVisibilityListener: (() => void) | null =
    onVisibilityChange(handleVisibilityChange);

  function destroy() {
    if (destroyed) return;
    destroyed = true;

    cancelActiveAcquisition("destroy");

    if (removeVisibilityListener) {
      const unsubscribe = removeVisibilityListener;
      removeVisibilityListener = null;
      unsubscribe();
    }

    listeners.clear();
    isRefining = false;
    if (state.loading) {
      state = { ...state, loading: false };
    }
    snapshot = { state, isRefining, activeDemand };
  }

  return {
    get state() {
      return state;
    },
    get isRefining() {
      return isRefining;
    },
    get activeDemand() {
      return activeDemand;
    },
    getSnapshot() {
      return snapshot;
    },
    subscribe(listener: () => void) {
      if (destroyed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    registerDemand,
    retry,
    refresh,
    requestCurrentLocation,
    recordPosition,
    destroy,
  };
}
