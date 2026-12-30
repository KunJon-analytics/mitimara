import { createAcquisitionRunners } from "./controller-acquisitions";
import {
  createCancelledError, createInitialState, finiteOrNull, requestedFromSample,
  resolveDependencies, sampleFromState, stateFromSample, statesEqual,
  type AcquisitionHost, type ActiveAcquisition, type ControllerPatch,
  type LocationController, type LocationControllerDependencies, type LocationSnapshot,
  type RecordedPosition, type RequestedLocation, type Waiter,
} from "./controller-helpers";
import { resolveHighestDemand, type LocationDemand, type LocationSample } from "./policy";

export type {
  GeolocationState,
  LocationController,
  LocationControllerDependencies,
  LocationSnapshot,
  RecordedPosition,
  RequestedLocation,
} from "./controller-helpers";

export function createLocationController(
  dependencies: LocationControllerDependencies = {},
): LocationController {
  const deps = resolveDependencies(dependencies);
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

  function apply(next: ControllerPatch) {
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
    for (const listener of [...listeners]) listener();
  }

  const host: AcquisitionHost = {
    isDestroyed: () => destroyed,
    getState: () => state,
    apply,
    getActive: () => activeAcquisition,
    setActive: (acquisition) => {
      activeAcquisition = acquisition;
    },
    nextToken: () => nextAcquisitionToken++,
    getGeolocation: () => deps.getGeolocation(),
    now: () => deps.now(),
    scheduleTimeout: (handler, timeout) => deps.scheduleTimeout(handler, timeout),
    cancelTimeout: (handle) => deps.cancelTimeout(handle),
  };
  const runners = createAcquisitionRunners(host);

  function reconcileDemand() {
    if (destroyed) return;
    const prevDemand = activeDemand;
    const nextDemand = resolveHighestDemand(demandTokens.values());
    apply({ activeDemand: nextDemand });

    if (nextDemand === "passive") {
      if (prevDemand !== "passive") runners.cancelActiveAcquisition("demand-drop");
      return;
    }
    if (nextDemand === "precise") {
      if (activeAcquisition?.kind === "precise") return;
      if (activeAcquisition?.kind === "balanced") {
        const transferred = runners.detachActiveAcquisition();
        runners.acquirePrecise(transferred, false);
        return;
      }
      runners.acquirePrecise([], false);
      return;
    }
    if (activeAcquisition?.kind === "balanced") return;
    if (activeAcquisition?.kind === "precise") {
      if (prevDemand === "precise") {
        runners.cancelActiveAcquisition("demand-drop");
        runners.acquireBalanced([]);
      }
      return;
    }
    runners.acquireBalanced([]);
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
      if (!demandTokens.delete(token) || destroyed) return;
      reconcileDemand();
    };
  }

  function retry() {
    if (destroyed) return;
    if (state.error !== null) apply({ state: { ...state, error: null } });
    if (activeDemand === "passive" || activeAcquisition) return;
    if (activeDemand === "precise") runners.acquirePrecise([], false);
    else runners.acquireBalanced([]);
  }

  function refresh(mode?: LocationDemand) {
    if (destroyed) return;
    const requested = mode ?? (activeDemand === "passive" ? "balanced" : activeDemand);
    const effective = resolveHighestDemand([activeDemand, requested]);
    if (effective === "passive") return;
    if (effective === "precise") {
      if (activeAcquisition?.kind === "precise") {
        activeAcquisition.explicit = true;
        return;
      }
      runners.acquirePrecise([], true);
      return;
    }
    if (activeAcquisition) return;
    runners.acquireBalanced([]);
  }

  function requestCurrentLocation(mode?: LocationDemand): Promise<RequestedLocation> {
    if (destroyed) return Promise.reject(createCancelledError());
    const requested = mode ?? (activeDemand === "passive" ? "balanced" : activeDemand);
    if (requested === "passive") {
      const current = sampleFromState(state);
      return current
        ? Promise.resolve(requestedFromSample(current))
        : Promise.reject(createCancelledError());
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
        runners.acquirePrecise([waiter], true);
        return;
      }
      if (activeAcquisition?.kind === "precise") {
        activeAcquisition.waiters.push(waiter);
        return;
      }
      runners.acquireBalanced([waiter]);
    });
  }

  function recordPosition(coords: RecordedPosition) {
    if (destroyed) return;
    if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) return;
    const sample: LocationSample = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: finiteOrNull(coords.accuracy),
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      timestamp: deps.now(),
    };
    apply({ state: stateFromSample(sample, null, false) });
  }

  function handleVisibilityChange() {
    if (destroyed) return;
    if (deps.getVisibilityState() === "hidden") {
      runners.pauseActivePreciseWatch();
      return;
    }
    runners.resumeActivePreciseWatch(activeDemand);
  }

  let removeVisibilityListener: (() => void) | null =
    deps.onVisibilityChange(handleVisibilityChange);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    runners.cancelActiveAcquisition("destroy");
    if (removeVisibilityListener) {
      const unsubscribe = removeVisibilityListener;
      removeVisibilityListener = null;
      unsubscribe();
    }
    listeners.clear();
    isRefining = false;
    if (state.loading) state = { ...state, loading: false };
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
    getSnapshot: () => snapshot,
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
