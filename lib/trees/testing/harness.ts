import { createTestMediaHarness } from "@/lib/media/testing";

import { createTreeLifecycle, createTreePolicing } from "../core";
import { createTreeWorkers } from "../workers";
import type {
  TreeConfig,
  TreeDeps,
  TreeEvent,
  TreeEventPort,
  TreeStepPort,
} from "../types";
import { DEFAULT_TEST_TREE_CONFIG } from "./state";
import type { InMemoryTreeStoreSeed, InMemoryTreeStores } from "./state";
import { createInMemoryTreeStores } from "./stores";

export type RecordingTreeEvents = TreeEventPort & {
  sent: TreeEvent[];
  attempted: TreeEvent[];
  failNext(error?: unknown): void;
};

export function createRecordingTreeEvents(): RecordingTreeEvents {
  const sent: TreeEvent[] = [];
  const attempted: TreeEvent[] = [];
  const sentIds = new Set<string>();
  const failures: unknown[] = [];

  return {
    sent,
    attempted,
    failNext(error) {
      failures.push(error ?? new Error("Tree event send failed"));
    },
    async send(event) {
      attempted.push(event);
      if (failures.length > 0) {
        throw failures.shift();
      }
      if (sentIds.has(event.id)) {
        return;
      }
      sentIds.add(event.id);
      sent.push(event);
    },
  };
}

export class SimulatedTreeStepCrash extends Error {
  readonly stepId: string;
  readonly kind: "run" | "emit";

  constructor(stepId: string, kind: "run" | "emit") {
    super(`Simulated crash at ${kind} step "${stepId}"`);
    this.name = "SimulatedTreeStepCrash";
    this.stepId = stepId;
    this.kind = kind;
  }
}

export type SimulatedTreeStepPortOptions = {
  failAt?: string | readonly string[] | null;
  failError?: unknown;
  events?: TreeEventPort;
  sleep?: boolean;
};

export type SimulatedTreeSleepCall = Readonly<{
  stepId: string;
  duration: string | number;
}>;

export type SimulatedTreeStepPort = TreeStepPort & {
  runCounts: Record<string, number>;
  runAttempts: Record<string, number>;
  emitCounts: Record<string, number>;
  emitCalls: Array<Readonly<{ stepId: string; events: readonly TreeEvent[] }>>;
  emitted: TreeEvent[];
  sleepCalls: SimulatedTreeSleepCall[];
  lastCrashStep: string | null;
  setFailAt(failAt: string | readonly string[] | null): void;
  resetFailures(): void;
};

export function createSimulatedTreeStepPort(
  options: SimulatedTreeStepPortOptions = {},
): SimulatedTreeStepPort {
  const runMemo = new Map<string, unknown>();
  const emitMemo = new Map<string, true>();
  const runCounts: Record<string, number> = {};
  const runAttempts: Record<string, number> = {};
  const emitCounts: Record<string, number> = {};
  const emitCalls: Array<
    Readonly<{ stepId: string; events: readonly TreeEvent[] }>
  > = [];
  const emitted: TreeEvent[] = [];
  const sleepCalls: SimulatedTreeSleepCall[] = [];
  let pendingFailAt = new Set<string>(
    options.failAt == null
      ? []
      : typeof options.failAt === "string"
        ? [options.failAt]
        : options.failAt,
  );
  let lastCrashStep: string | null = null;

  function maybeCrash(stepId: string, kind: "run" | "emit"): void {
    if (!pendingFailAt.has(stepId)) return;
    pendingFailAt.delete(stepId);
    lastCrashStep = stepId;
    throw options.failError ?? new SimulatedTreeStepCrash(stepId, kind);
  }

  const sleep = options.sleep
    ? async (stepId: string, duration: string | number) => {
        sleepCalls.push({ stepId, duration });
      }
    : undefined;

  return {
    runCounts,
    runAttempts,
    emitCounts,
    emitCalls,
    emitted,
    sleepCalls,
    ...(sleep ? { sleep } : {}),
    get lastCrashStep() {
      return lastCrashStep;
    },
    setFailAt(failAt) {
      pendingFailAt = new Set<string>(
        failAt == null
          ? []
          : typeof failAt === "string"
            ? [failAt]
            : failAt,
      );
    },
    resetFailures() {
      pendingFailAt = new Set<string>();
    },
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      runAttempts[id] = (runAttempts[id] ?? 0) + 1;
      if (runMemo.has(id)) {
        return runMemo.get(id) as T;
      }
      runCounts[id] = (runCounts[id] ?? 0) + 1;
      const result = await fn();
      runMemo.set(id, result);
      maybeCrash(id, "run");
      return result;
    },
    async emit(stepId, eventOrEvents) {
      const events: readonly TreeEvent[] = Array.isArray(eventOrEvents)
        ? eventOrEvents
        : [eventOrEvents as TreeEvent];
      emitCalls.push({ stepId, events: [...events] });
      if (emitMemo.has(stepId)) {
        return;
      }
      if (options.events) {
        for (const event of events) {
          await options.events.send(event);
        }
      }
      emitted.push(...events);
      emitMemo.set(stepId, true);
      emitCounts[stepId] = (emitCounts[stepId] ?? 0) + 1;
      maybeCrash(stepId, "emit");
    },
  };
}

export type TreeEventErrorRecord = {
  error: unknown;
  eventName: TreeEvent["name"];
};

export type TestTreeHarnessOverrides = {
  seed?: InMemoryTreeStoreSeed;
  stores?: InMemoryTreeStores;
  events?: RecordingTreeEvents;
  config?: Partial<TreeConfig>;
  media?: TreeDeps["media"];
  visionScreener?: TreeDeps["visionScreener"];
  geocoder?: TreeDeps["geocoder"];
  random?: TreeDeps["random"];
  now?: Date;
  revalidateApp?: () => void | Promise<void>;
  onEventError?: TreeDeps["onEventError"];
};

export function createTestTreeHarness(
  overrides: TestTreeHarnessOverrides = {},
) {
  let currentNow = new Date(
    (overrides.now ?? new Date("2026-12-21T12:00:00.000Z")).getTime(),
  );
  const now = () => new Date(currentNow.getTime());
  const setNow = (date: Date) => {
    currentNow = new Date(date.getTime());
  };

  const config: TreeConfig = {
    ...DEFAULT_TEST_TREE_CONFIG,
    ...overrides.config,
  };
  const stores = overrides.stores ?? createInMemoryTreeStores(overrides.seed);
  const events = overrides.events ?? createRecordingTreeEvents();
  const revalidatedPaths: string[] = [];
  const eventErrors: TreeEventErrorRecord[] = [];
  const customRevalidate = overrides.revalidateApp;
  const customOnEventError = overrides.onEventError;

  const revalidateApp = async () => {
    revalidatedPaths.push("/app");
    await customRevalidate?.();
  };
  const onEventError = (
    error: unknown,
    eventName: TreeEvent["name"],
  ) => {
    eventErrors.push({ error, eventName });
    customOnEventError?.(error, eventName);
  };

  const media =
    overrides.media ??
    createTestMediaHarness({ config: { cloudinaryCloudName: "demo" } })
      .storage;

  const deps: TreeDeps = {
    stores: stores.ports,
    events,
    config,
    media,
    visionScreener: overrides.visionScreener,
    geocoder: overrides.geocoder,
    random: overrides.random,
    now,
    revalidateApp,
    onEventError,
  };

  const lifecycle = createTreeLifecycle(deps);
  const policing = createTreePolicing(deps);
  const workers = createTreeWorkers(deps);

  return {
    lifecycle,
    policing,
    workers,
    stores,
    events,
    config,
    now,
    setNow,
    revalidatedPaths,
    eventErrors,
    deps,
  };
}

export type TestTreeHarness = ReturnType<typeof createTestTreeHarness>;
