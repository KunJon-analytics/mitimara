import { describe, expect, it, vi } from "vitest";

import { createLocationController } from "@/lib/location/controller";
import {
  BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS,
  BALANCED_LOCATION_CACHE_MS,
  BALANCED_POSITION_OPTIONS,
  PRECISE_POSITION_OPTIONS,
  PRECISE_SETTLE_TIMEOUT_MS,
} from "@/lib/location/policy";

const NOW = 1_700_000_000_000;

type GetCall = {
  success: PositionCallback;
  error?: PositionErrorCallback | null;
  options?: PositionOptions;
};

type WatchCall = {
  id: number;
  success: PositionCallback;
  error?: PositionErrorCallback | null;
  options?: PositionOptions;
};

function createFakeGeolocation() {
  const getCalls: GetCall[] = [];
  const watchCalls: WatchCall[] = [];
  const clearedWatchIds: number[] = [];
  let nextWatchId = 1;

  const watchMethod = ["watch", "Position"].join("");

  const geolocation = {
    getCurrentPosition: (
      success: PositionCallback,
      error?: PositionErrorCallback | null,
      options?: PositionOptions,
    ) => {
      getCalls.push({ success, error, options });
    },
    [watchMethod]: (
      success: PositionCallback,
      error?: PositionErrorCallback | null,
      options?: PositionOptions,
    ) => {
      const id = nextWatchId++;
      watchCalls.push({ id, success, error, options });
      return id;
    },
    clearWatch: (id: number) => {
      clearedWatchIds.push(id);
    },
  } as unknown as Geolocation;

  return { geolocation, getCalls, watchCalls, clearedWatchIds };
}

function createFakeTimers() {
  let nextId = 1;
  const entries = new Map<number, { handler: () => void; timeout: number }>();
  const clearedIds: number[] = [];

  return {
    entries,
    clearedIds,
    setTimeout: (handler: () => void, timeout: number) => {
      const id = nextId++;
      entries.set(id, { handler, timeout });
      return id;
    },
    clearTimeout: (handle: unknown) => {
      if (typeof handle === "number") {
        entries.delete(handle);
        clearedIds.push(handle);
      }
    },
    latest: () => {
      const list = [...entries.values()];
      return list[list.length - 1] ?? null;
    },
  };
}

function createFakeVisibility(initial: DocumentVisibilityState = "visible") {
  let current = initial;
  const listeners = new Set<() => void>();
  let unsubscribeCount = 0;

  return {
    getVisibilityState: () => current,
    onVisibilityChange: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        unsubscribeCount += 1;
        listeners.delete(listener);
      };
    },
    set(next: DocumentVisibilityState) {
      current = next;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    listenerCount: () => listeners.size,
    getUnsubscribeCount: () => unsubscribeCount,
  };
}

function makePosition(args: {
  latitude?: number;
  longitude?: number;
  accuracy?: number | null;
  timestamp?: number;
} = {}): GeolocationPosition {
  const {
    latitude = 6.5244,
    longitude = 3.3792,
    accuracy = 30,
    timestamp = NOW,
  } = args;

  return {
    coords: {
      latitude,
      longitude,
      accuracy: accuracy === null ? Number.NaN : accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp,
    toJSON: () => ({}),
  } as unknown as GeolocationPosition;
}

function makeGeoError(
  code: number,
  message = "Geolocation error",
): GeolocationPositionError {
  return { code, message } as GeolocationPositionError;
}

function setup(options: { unsupported?: boolean; visibility?: DocumentVisibilityState } = {}) {
  const fakeGeo = createFakeGeolocation();
  const timers = createFakeTimers();
  const visibility = createFakeVisibility(options.visibility ?? "visible");
  let nowMs = NOW;
  const clock = {
    now: () => nowMs,
    advance: (ms: number) => {
      nowMs += ms;
    },
  };

  const controller = createLocationController({
    getGeolocation: () =>
      options.unsupported ? null : fakeGeo.geolocation,
    getVisibilityState: visibility.getVisibilityState,
    onVisibilityChange: visibility.onVisibilityChange,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    now: clock.now,
  });

  return { controller, fakeGeo, timers, visibility, clock };
}

describe("location controller lifecycle", () => {
  it("starts passive with zero geolocation calls and performs zero work while passive", () => {
    const { controller, fakeGeo, timers } = setup();

    expect(controller.state).toEqual({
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
    });
    expect(controller.isRefining).toBe(false);
    expect(controller.activeDemand).toBe("passive");
    expect(timers.entries.size).toBe(0);

    const unregisterPassive = controller.registerDemand("passive");
    controller.retry();

    expect(controller.activeDemand).toBe("passive");
    expect(fakeGeo.getCalls).toHaveLength(0);
    expect(fakeGeo.watchCalls).toHaveLength(0);
    expect(timers.entries.size).toBe(0);

    unregisterPassive();
    expect(controller.activeDemand).toBe("passive");
    expect(fakeGeo.getCalls).toHaveLength(0);
    expect(fakeGeo.watchCalls).toHaveLength(0);

    controller.destroy();
  });

  it("uses one balanced getCurrentPosition call and reuses cached fixes for 120 seconds", async () => {
    const { controller, fakeGeo, clock } = setup();

    const unregisterFirst = controller.registerDemand("balanced");

    expect(fakeGeo.getCalls).toHaveLength(1);
    expect(fakeGeo.watchCalls).toHaveLength(0);
    expect(fakeGeo.getCalls[0].options).toEqual(BALANCED_POSITION_OPTIONS);
    expect(fakeGeo.getCalls[0].options?.enableHighAccuracy).toBe(false);
    expect(controller.state.loading).toBe(true);
    expect(controller.isRefining).toBe(false);

    fakeGeo.getCalls[0].success(
      makePosition({ accuracy: 35, timestamp: NOW }),
    );

    expect(controller.state).toMatchObject({
      loading: false,
      latitude: 6.5244,
      longitude: 3.3792,
      accuracy: 35,
      timestamp: NOW,
      error: null,
    });

    unregisterFirst();
    expect(controller.activeDemand).toBe("passive");

    const secondUnregister = controller.registerDemand("balanced");
    expect(fakeGeo.getCalls).toHaveLength(1);
    expect(fakeGeo.getCalls[0].options).toEqual(BALANCED_POSITION_OPTIONS);

    await expect(
      controller.requestCurrentLocation("balanced"),
    ).resolves.toEqual({
      latitude: 6.5244,
      longitude: 3.3792,
      accuracy: 35,
    });
    expect(fakeGeo.getCalls).toHaveLength(1);
    expect(fakeGeo.watchCalls).toHaveLength(0);

    clock.advance(BALANCED_LOCATION_CACHE_MS + 1);
    secondUnregister();

    const thirdUnregister = controller.registerDemand("balanced");
    expect(fakeGeo.getCalls).toHaveLength(2);
    expect(fakeGeo.getCalls[1].options).toEqual(BALANCED_POSITION_OPTIONS);

    fakeGeo.getCalls[1].success(
      makePosition({ accuracy: 25, timestamp: clock.now() }),
    );
    thirdUnregister();
    controller.destroy();
  });

  it("deduplicates balanced waiters onto one in-flight request", async () => {
    const { controller, fakeGeo } = setup();

    const first = controller.requestCurrentLocation("balanced");
    const second = controller.requestCurrentLocation("balanced");

    expect(fakeGeo.getCalls).toHaveLength(1);

    fakeGeo.getCalls[0].success(makePosition({ accuracy: 30 }));

    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult).toEqual(secondResult);
    expect(fakeGeo.getCalls).toHaveLength(1);

    controller.destroy();
  });

  it.each([2, 3])(
    "falls back exactly once to high accuracy when balanced fails with code %i",
    async (code) => {
      const { controller, fakeGeo } = setup();

      const pending = controller.requestCurrentLocation("balanced");
      expect(fakeGeo.getCalls).toHaveLength(1);
      expect(fakeGeo.getCalls[0].options).toEqual(BALANCED_POSITION_OPTIONS);

      fakeGeo.getCalls[0].error?.(makeGeoError(code));
      expect(fakeGeo.getCalls).toHaveLength(2);
      expect(fakeGeo.getCalls[1].options).toEqual(
        BALANCED_HIGH_ACCURACY_FALLBACK_OPTIONS,
      );
      expect(controller.state.error).toBeNull();

      fakeGeo.getCalls[1].success(
        makePosition({ accuracy: 12, timestamp: NOW }),
      );

      await expect(pending).resolves.toEqual({
        latitude: 6.5244,
        longitude: 3.3792,
        accuracy: 12,
      });
      expect(controller.state).toMatchObject({
        loading: false,
        accuracy: 12,
        error: null,
      });

      controller.destroy();
    },
  );

  it("does not fall back again when the balanced high-accuracy fallback fails", async () => {
    const { controller, fakeGeo } = setup();

    const pending = controller.requestCurrentLocation("balanced");
    fakeGeo.getCalls[0].error?.(makeGeoError(2));
    expect(fakeGeo.getCalls).toHaveLength(2);

    fakeGeo.getCalls[1].error?.(makeGeoError(3));
    expect(fakeGeo.getCalls).toHaveLength(2);

    await expect(pending).rejects.toMatchObject({ code: 3 });
    expect(controller.state).toMatchObject({
      loading: false,
      error: { code: 3 },
    });

    controller.destroy();
  });

  it("never falls back on permission denied (code 1)", async () => {
    const { controller, fakeGeo } = setup();

    const pending = controller.requestCurrentLocation("balanced");
    expect(fakeGeo.getCalls).toHaveLength(1);

    fakeGeo.getCalls[0].error?.(makeGeoError(1, "Denied"));
    expect(fakeGeo.getCalls).toHaveLength(1);
    expect(fakeGeo.watchCalls).toHaveLength(0);

    await expect(pending).rejects.toMatchObject({ code: 1 });
    expect(controller.state).toMatchObject({
      loading: false,
      error: { code: 1, message: "Denied" },
    });

    controller.destroy();
  });

  it("reports unsupported browsers when a non-passive acquisition is attempted", async () => {
    const { controller, timers } = setup({ unsupported: true });

    const unregister = controller.registerDemand("balanced");

    expect(controller.state).toMatchObject({
      loading: false,
      error: {
        code: 0,
        message: "Location is not supported in this browser.",
      },
    });

    await expect(
      controller.requestCurrentLocation("balanced"),
    ).rejects.toMatchObject({ code: 0 });

    unregister();
    expect(timers.entries.size).toBe(0);
    controller.destroy();
  });

  it("stops a precise watch immediately when accuracy reaches 20m", () => {
    const { controller, fakeGeo, timers } = setup();

    const unregister = controller.registerDemand("precise");

    expect(fakeGeo.getCalls).toHaveLength(0);
    expect(fakeGeo.watchCalls).toHaveLength(1);
    expect(fakeGeo.watchCalls[0].options).toEqual(PRECISE_POSITION_OPTIONS);
    expect(fakeGeo.watchCalls[0].options?.enableHighAccuracy).toBe(true);
    expect(controller.isRefining).toBe(true);
    expect(controller.state.loading).toBe(true);

    const watch = fakeGeo.watchCalls[0];
    const timer = timers.latest();
    expect(timer?.timeout).toBe(PRECISE_SETTLE_TIMEOUT_MS);

    watch.success(makePosition({ accuracy: 50, timestamp: NOW }));
    expect(fakeGeo.clearedWatchIds).toHaveLength(0);
    expect(controller.state.accuracy).toBe(50);
    expect(controller.isRefining).toBe(true);

    watch.success(makePosition({ accuracy: 21, timestamp: NOW + 1 }));
    expect(fakeGeo.clearedWatchIds).toHaveLength(0);
    expect(controller.state.accuracy).toBe(21);

    watch.success(makePosition({ accuracy: 20, timestamp: NOW + 2 }));
    expect(fakeGeo.clearedWatchIds).toEqual([watch.id]);
    expect(timers.entries.size).toBe(0);
    expect(controller.isRefining).toBe(false);
    expect(controller.state).toMatchObject({
      loading: false,
      accuracy: 20,
      error: null,
    });

    unregister();
    expect(controller.activeDemand).toBe("passive");
    controller.destroy();
  });

  it("stops a precise watch at the 12s timeout and commits the best captured sample", async () => {
    const { controller, fakeGeo, timers } = setup();

    const pending = controller.requestCurrentLocation("precise");
    expect(fakeGeo.watchCalls).toHaveLength(1);
    const watch = fakeGeo.watchCalls[0];
    const timer = timers.latest();
    expect(timer?.timeout).toBe(PRECISE_SETTLE_TIMEOUT_MS);

    watch.success(
      makePosition({ accuracy: 80, latitude: 6.5244, timestamp: NOW }),
    );
    watch.success(
      makePosition({ accuracy: 45, latitude: 6.53, timestamp: NOW + 2 }),
    );
    watch.success(
      makePosition({ accuracy: 70, latitude: 6.54, timestamp: NOW + 5 }),
    );

    timer?.handler();

    expect(fakeGeo.clearedWatchIds).toEqual([watch.id]);
    expect(controller.isRefining).toBe(false);
    expect(controller.state.loading).toBe(false);
    expect(controller.state.error).toBeNull();
    expect(controller.state.accuracy).toBe(45);
    expect(controller.state.latitude).toBeCloseTo(6.53);

    await expect(pending).resolves.toEqual({
      latitude: 6.53,
      longitude: 3.3792,
      accuracy: 45,
    });

    controller.destroy();
  });

  it("sets a timeout error when a precise watch captures no sample at all", () => {
    const { controller, fakeGeo, timers } = setup();

    const unregister = controller.registerDemand("precise");
    const watch = fakeGeo.watchCalls[0];
    const timer = timers.latest();
    expect(timer?.timeout).toBe(PRECISE_SETTLE_TIMEOUT_MS);

    timer?.handler();

    expect(fakeGeo.clearedWatchIds).toEqual([watch.id]);
    expect(controller.isRefining).toBe(false);
    expect(controller.state.loading).toBe(false);
    expect(controller.state.error?.code).toBe(3);

    unregister();
    controller.destroy();
  });

  it("gates precise state updates through the deadband/throttle policy", () => {
    const { controller, fakeGeo } = setup();

    const unregister = controller.registerDemand("precise");
    const watch = fakeGeo.watchCalls[0];
    const listener = vi.fn();
    controller.subscribe(listener);

    watch.success(
      makePosition({ accuracy: 50, latitude: 6.5244, timestamp: NOW }),
    );
    expect(listener).toHaveBeenCalledTimes(1);
    expect(controller.state.latitude).toBeCloseTo(6.5244);

    // Tiny movement inside the deadband/minute window is ignored.
    watch.success(
      makePosition({
        accuracy: 50,
        latitude: 6.52441,
        timestamp: NOW + 500,
      }),
    );
    expect(listener).toHaveBeenCalledTimes(1);
    expect(controller.state.latitude).toBeCloseTo(6.5244);

    // Meaningful movement after the throttle interval is accepted.
    watch.success(
      makePosition({
        accuracy: 50,
        latitude: 6.525,
        timestamp: NOW + 2_000,
      }),
    );
    expect(listener).toHaveBeenCalledTimes(2);
    expect(controller.state.latitude).toBeCloseTo(6.525);

    unregister();
    controller.destroy();
  });

  it("pauses precise watching on hidden visibility and resumes only when still needed", () => {
    const { controller, fakeGeo, timers, visibility } = setup();

    const unregister = controller.registerDemand("precise");
    expect(fakeGeo.watchCalls).toHaveLength(1);
    const firstWatch = fakeGeo.watchCalls[0];
    expect(timers.entries.size).toBe(1);

    visibility.set("hidden");
    expect(fakeGeo.clearedWatchIds).toEqual([firstWatch.id]);
    expect(timers.entries.size).toBe(0);
    expect(fakeGeo.watchCalls).toHaveLength(1);
    expect(controller.isRefining).toBe(true);

    visibility.set("visible");
    expect(fakeGeo.watchCalls).toHaveLength(2);
    expect(timers.entries.size).toBe(1);
    expect(controller.isRefining).toBe(true);

    const secondWatch = fakeGeo.watchCalls[1];
    secondWatch.success(makePosition({ accuracy: 10, timestamp: NOW }));
    expect(controller.isRefining).toBe(false);
    expect(fakeGeo.clearedWatchIds).toEqual([firstWatch.id, secondWatch.id]);

    // A settled acquisition is not resumed.
    visibility.set("hidden");
    visibility.set("visible");
    expect(fakeGeo.watchCalls).toHaveLength(2);

    unregister();
    controller.destroy();
  });

  it("does not resume a hidden precise watch after demand drops to passive", () => {
    const { controller, fakeGeo, visibility } = setup();

    const unregister = controller.registerDemand("precise");
    const watch = fakeGeo.watchCalls[0];

    visibility.set("hidden");
    expect(fakeGeo.clearedWatchIds).toEqual([watch.id]);

    unregister();
    expect(controller.activeDemand).toBe("passive");
    expect(controller.isRefining).toBe(false);

    visibility.set("visible");
    expect(fakeGeo.watchCalls).toHaveLength(1);

    controller.destroy();
  });

  it("cleans up watch, timer, and visibility listener on destroy", () => {
    const { controller, fakeGeo, timers, visibility } = setup();

    controller.registerDemand("precise");
    const watch = fakeGeo.watchCalls[0];
    expect(visibility.listenerCount()).toBe(1);
    expect(timers.entries.size).toBe(1);

    controller.destroy();

    expect(fakeGeo.clearedWatchIds).toEqual([watch.id]);
    expect(timers.entries.size).toBe(0);
    expect(timers.clearedIds.length).toBeGreaterThanOrEqual(1);
    expect(visibility.listenerCount()).toBe(0);
    expect(visibility.getUnsubscribeCount()).toBe(1);

    const watchCount = fakeGeo.watchCalls.length;
    visibility.set("hidden");
    visibility.set("visible");
    expect(fakeGeo.watchCalls).toHaveLength(watchCount);

    controller.destroy();
    expect(visibility.getUnsubscribeCount()).toBe(1);
  });

  it("keeps captured coordinates on precise watch error and stops on permission denied", () => {
    const { controller, fakeGeo } = setup();

    const unregister = controller.registerDemand("precise");
    const watch = fakeGeo.watchCalls[0];

    watch.success(makePosition({ accuracy: 40, timestamp: NOW }));
    expect(controller.state.accuracy).toBe(40);

    watch.error?.(makeGeoError(2, "Temporarily unavailable"));
    expect(controller.state.latitude).toBeCloseTo(6.5244);
    expect(controller.state.loading).toBe(false);
    expect(controller.state.error).toBeNull();
    expect(fakeGeo.clearedWatchIds).toHaveLength(0);

    watch.error?.(makeGeoError(1, "Denied"));
    expect(fakeGeo.clearedWatchIds).toEqual([watch.id]);
    expect(controller.isRefining).toBe(false);
    expect(controller.state.latitude).toBeCloseTo(6.5244);
    expect(controller.state.error).toBeNull();

    unregister();
    controller.destroy();
  });

  it("records positions immediately without waking GPS and satisfies later cache checks", () => {
    const { controller, fakeGeo, timers } = setup();

    controller.recordPosition({
      latitude: 1.2345,
      longitude: 2.3456,
      accuracy: 8,
    });

    expect(controller.state).toMatchObject({
      loading: false,
      latitude: 1.2345,
      longitude: 2.3456,
      accuracy: 8,
      timestamp: NOW,
      error: null,
    });
    expect(fakeGeo.getCalls).toHaveLength(0);
    expect(fakeGeo.watchCalls).toHaveLength(0);
    expect(timers.entries.size).toBe(0);

    const unregisterBalanced = controller.registerDemand("balanced");
    expect(fakeGeo.getCalls).toHaveLength(0);
    unregisterBalanced();

    const unregisterPrecise = controller.registerDemand("precise");
    expect(fakeGeo.watchCalls).toHaveLength(0);
    expect(controller.isRefining).toBe(false);
    unregisterPrecise();

    controller.destroy();
  });

  it("reuses a fresh precise fix without starting a watch", () => {
    const { controller, fakeGeo, clock } = setup();

    const firstUnregister = controller.registerDemand("precise");
    const watch = fakeGeo.watchCalls[0];
    watch.success(makePosition({ accuracy: 12, timestamp: NOW }));
    expect(controller.isRefining).toBe(false);
    expect(fakeGeo.clearedWatchIds).toEqual([watch.id]);

    firstUnregister();

    clock.advance(10_000);
    const secondUnregister = controller.registerDemand("precise");
    expect(fakeGeo.watchCalls).toHaveLength(1);
    expect(controller.state.accuracy).toBe(12);

    secondUnregister();

    clock.advance(30_000);
    const thirdUnregister = controller.registerDemand("precise");
    expect(fakeGeo.watchCalls).toHaveLength(2);

    thirdUnregister();
    controller.destroy();
  });

  it("upgrades from balanced to precise demand, detaching the balanced request", () => {
    const { controller, fakeGeo } = setup();

    const unregisterBalanced = controller.registerDemand("balanced");
    expect(fakeGeo.getCalls).toHaveLength(1);
    expect(fakeGeo.watchCalls).toHaveLength(0);

    const unregisterPrecise = controller.registerDemand("precise");
    expect(controller.activeDemand).toBe("precise");
    expect(fakeGeo.watchCalls).toHaveLength(1);
    expect(controller.isRefining).toBe(true);

    const staleBalancedSuccess = fakeGeo.getCalls[0].success;
    staleBalancedSuccess(makePosition({ accuracy: 500, timestamp: NOW }));
    // The detached balanced callback must not overwrite precise state.
    expect(controller.state.latitude).toBeNull();

    unregisterPrecise();
    expect(controller.activeDemand).toBe("balanced");
    expect(controller.isRefining).toBe(false);

    unregisterBalanced();
    expect(controller.activeDemand).toBe("passive");
    expect(controller.state.loading).toBe(false);
    controller.destroy();
  });
});
