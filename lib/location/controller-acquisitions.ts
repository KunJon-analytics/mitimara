import {
  hasAchievedPrecision, pickBetterLocationSample, PRECISE_POSITION_OPTIONS,
  PRECISE_SETTLE_TIMEOUT_MS, PRECISE_TARGET_ACCURACY_METERS, shouldAcceptLocationUpdate,
  type LocationDemand, type LocationSample,
} from "./policy";
import { createBalancedAcquirer } from "./controller-balanced";
import {
  createCancelledError, createTimeoutError, createUnsupportedError, requestedFromSample,
  sampleFromPosition, sampleFromState, stateFromSample, type AcquisitionHost,
  type ActiveAcquisition, type PreciseAcquisition, type Waiter,
} from "./controller-helpers";

export function createAcquisitionRunners(host: AcquisitionHost) {
  const acquireBalanced = createBalancedAcquirer(host);

  function settleResolve(acquisition: ActiveAcquisition, sample: LocationSample) {
    const value = requestedFromSample(sample);
    for (const waiter of acquisition.waiters.splice(0)) waiter.resolve(value);
  }

  function settleReject(acquisition: ActiveAcquisition, error: GeolocationPositionError) {
    for (const waiter of acquisition.waiters.splice(0)) waiter.reject(error);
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
      host.cancelTimeout(timerId);
    }
  }

  function detachActiveAcquisition(): Waiter[] {
    const acquisition = host.getActive();
    if (!acquisition) return [];
    host.setActive(null);
    if (acquisition.kind === "precise") clearPreciseWatch(acquisition);
    return acquisition.waiters.splice(0);
  }

  function cancelActiveAcquisition(reason: "demand-drop" | "destroy") {
    const acquisition = host.getActive();
    const state = host.getState();
    const stopLoading = () => {
      if (reason === "demand-drop") {
        host.apply({ state: { ...state, loading: false }, isRefining: false });
      }
    };
    if (!acquisition) return stopLoading();

    host.setActive(null);
    const waiters = acquisition.waiters.splice(0);
    if (acquisition.kind === "precise") clearPreciseWatch(acquisition);
    const current = sampleFromState(state);
    for (const waiter of waiters) {
      if (current) waiter.resolve(requestedFromSample(current));
      else waiter.reject(createCancelledError());
    }
    stopLoading();
  }

  function handlePreciseTimeout(acquisition: PreciseAcquisition) {
    if (host.getActive() !== acquisition) return;
    const state = host.getState();
    const best = acquisition.best;
    host.setActive(null);
    clearPreciseWatch(acquisition);
    if (best) {
      settleResolve(acquisition, best);
      host.apply({ state: stateFromSample(best, null, false), isRefining: false });
      return;
    }
    const error = state.error ?? createTimeoutError();
    settleReject(acquisition, error);
    host.apply({ state: { ...state, loading: false, error }, isRefining: false });
  }

  function handlePreciseError(acquisition: PreciseAcquisition, error: GeolocationPositionError) {
    const state = host.getState();
    const captured = acquisition.best ?? sampleFromState(state);
    if (error.code === 1) {
      host.setActive(null);
      clearPreciseWatch(acquisition);
      if (captured) {
        settleResolve(acquisition, captured);
        host.apply({ state: stateFromSample(captured, null, false), isRefining: false });
      } else {
        settleReject(acquisition, error);
        host.apply({ state: { ...state, loading: false, error }, isRefining: false });
      }
      return;
    }
    if (captured) {
      const hasPosition = state.latitude !== null && state.longitude !== null;
      host.apply({ state: hasPosition ? { ...state, loading: false, error: null } : stateFromSample(captured, null, false) });
      return;
    }
    host.setActive(null);
    clearPreciseWatch(acquisition);
    settleReject(acquisition, error);
    host.apply({ state: { ...state, loading: false, error }, isRefining: false });
  }

  function handlePreciseSuccess(acquisition: PreciseAcquisition, position: GeolocationPosition) {
    const state = host.getState();
    const sample = sampleFromPosition(position, host.now());
    const accepted = shouldAcceptLocationUpdate(sampleFromState(state), sample);
    const best = pickBetterLocationSample(acquisition.best, sample);
    acquisition.best = best;
    const reachedPrecision =
      sample.accuracy !== null &&
      Number.isFinite(sample.accuracy) &&
      sample.accuracy <= PRECISE_TARGET_ACCURACY_METERS;
    if (reachedPrecision) {
      host.setActive(null);
      clearPreciseWatch(acquisition);
      settleResolve(acquisition, best);
      host.apply({ state: stateFromSample(best, null, false), isRefining: false });
      return;
    }
    if (accepted) host.apply({ state: stateFromSample(sample, null, false) });
  }

  function armPreciseWatch(acquisition: PreciseAcquisition) {
    const token = acquisition.token;
    acquisition.timerId = host.scheduleTimeout(() => {
      if (host.isDestroyed() || host.getActive() !== acquisition || acquisition.token !== token) {
        return;
      }
      handlePreciseTimeout(acquisition);
    }, PRECISE_SETTLE_TIMEOUT_MS);
    const isStale = () =>
      host.isDestroyed() || host.getActive() !== acquisition || acquisition.token !== token;

    let watchId: number;
    try {
      watchId = acquisition.geo.watchPosition(
        (position) => {
          if (isStale() || acquisition.paused) return;
          handlePreciseSuccess(acquisition, position);
        },
        (error) => {
          if (isStale() || acquisition.paused) return;
          handlePreciseError(acquisition, error);
        },
        PRECISE_POSITION_OPTIONS,
      );
    } catch {
      if (host.getActive() === acquisition && acquisition.token === token) {
        handlePreciseError(acquisition, {
          code: 2,
          message: "Unable to start watching your location.",
        } as GeolocationPositionError);
      }
      return;
    }
    if (host.getActive() === acquisition && acquisition.token === token) {
      acquisition.watchId = watchId;
    } else {
      acquisition.geo.clearWatch(watchId);
    }
  }

  function acquirePrecise(waiters: Waiter[], explicit: boolean) {
    const state = host.getState();
    const current = sampleFromState(state);
    if (current && hasAchievedPrecision(
      { accuracy: current.accuracy, timestamp: current.timestamp }, host.now())) {
      if (state.loading || state.error !== null) {
        host.apply({ state: { ...state, loading: false, error: null } });
      }
      const value = requestedFromSample(current);
      for (const waiter of waiters.splice(0)) waiter.resolve(value);
      return;
    }
    const active = host.getActive();
    if (active?.kind === "precise") {
      active.waiters.push(...waiters);
      if (explicit) active.explicit = true;
      return;
    }
    const pendingWaiters = active?.kind === "balanced"
      ? [...detachActiveAcquisition(), ...waiters] : waiters;
    const geo = host.getGeolocation();
    if (!geo) {
      const error = createUnsupportedError();
      const rejected = pendingWaiters.splice(0);
      host.apply({ state: { ...state, loading: false, error }, isRefining: false });
      for (const waiter of rejected) waiter.reject(error);
      return;
    }
    const acquisition: PreciseAcquisition = {
      kind: "precise", token: host.nextToken(), geo, watchId: null, timerId: null,
      best: null, waiters: [...pendingWaiters], paused: false, explicit,
    };
    host.setActive(acquisition);
    host.apply({ state: { ...state, loading: current === null, error: null }, isRefining: true });
    armPreciseWatch(acquisition);
  }

  function pauseActivePreciseWatch() {
    const acquisition = host.getActive();
    if (acquisition?.kind === "precise" && !acquisition.paused) {
      acquisition.paused = true;
      clearPreciseWatch(acquisition);
    }
  }

  function resumeActivePreciseWatch(activeDemand: LocationDemand) {
    const acquisition = host.getActive();
    if (
      acquisition?.kind === "precise" &&
      acquisition.paused &&
      (activeDemand === "precise" || acquisition.explicit)
    ) {
      acquisition.paused = false;
      armPreciseWatch(acquisition);
    }
  }

  return {
    acquireBalanced,
    acquirePrecise,
    cancelActiveAcquisition,
    detachActiveAcquisition,
    pauseActivePreciseWatch,
    resumeActivePreciseWatch,
  };
}
