import {
  BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS,
  BALANCED_LOCATION_CACHE_MS,
  BALANCED_POSITION_OPTIONS,
  isLocationFresh,
} from "./policy";
import {
  createUnsupportedError,
  requestedFromSample,
  sampleFromPosition,
  sampleFromState,
  stateFromSample,
  type AcquisitionHost,
  type BalancedAcquisition,
  type Waiter,
} from "./controller-helpers";

export function createBalancedAcquirer(host: AcquisitionHost) {
  return function acquireBalanced(waiters: Waiter[]) {
    const state = host.getState();
    const current = sampleFromState(state);
    if (current && isLocationFresh(current.timestamp, host.now(), BALANCED_LOCATION_CACHE_MS)) {
      if (state.loading || state.error !== null) {
        host.apply({ state: { ...state, loading: false, error: null } });
      }
      const value = requestedFromSample(current);
      for (const waiter of waiters.splice(0)) waiter.resolve(value);
      return;
    }

    const active = host.getActive();
    if (active?.kind === "balanced" || active?.kind === "precise") {
      active.waiters.push(...waiters);
      return;
    }
    const geo = host.getGeolocation();
    if (!geo) {
      const error = createUnsupportedError();
      const rejected = waiters.splice(0);
      host.apply({ state: { ...state, loading: false, error }, isRefining: false });
      for (const waiter of rejected) waiter.reject(error);
      return;
    }

    const acquisition: BalancedAcquisition = {
      kind: "balanced",
      token: host.nextToken(),
      geo,
      phase: "primary",
      waiters: [...waiters],
    };
    host.setActive(acquisition);
    host.apply({
      state: { ...state, loading: current === null, error: null },
      isRefining: false,
    });

    const requestPosition = (
      phase: "primary" | "fallback",
      options: Readonly<PositionOptions>,
    ) => {
      const token = acquisition.token;
      const isStale = () =>
        host.isDestroyed() ||
        host.getActive() !== acquisition ||
        acquisition.token !== token;
      const onSuccess = (position: GeolocationPosition) => {
        if (isStale()) return;
        const sample = sampleFromPosition(position, host.now());
        host.setActive(null);
        const waitersToResolve = acquisition.waiters.splice(0);
        const value = requestedFromSample(sample);
        for (const waiter of waitersToResolve) waiter.resolve(value);
        host.apply({ state: stateFromSample(sample, null, false) });
      };
      const onError = (error: GeolocationPositionError) => {
        if (isStale()) return;
        if (phase === "primary" && (error.code === 2 || error.code === 3)) {
          acquisition.phase = "fallback";
          requestPosition("fallback", BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS);
          return;
        }
        host.setActive(null);
        const currentState = host.getState();
        const hasPosition = sampleFromState(currentState) !== null;
        host.apply({
          state: hasPosition
            ? { ...currentState, loading: false }
            : { ...currentState, loading: false, error },
        });
        const waitersToReject = acquisition.waiters.splice(0);
        for (const waiter of waitersToReject) waiter.reject(error);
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
  };
}
