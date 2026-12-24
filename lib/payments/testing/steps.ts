import type {
  PaymentEvent,
  PaymentEventPort,
  StepPort,
} from "../types";

export type RecordingPaymentEvents = PaymentEventPort & {
  sent: PaymentEvent[];
  attempted: PaymentEvent[];
  failNext(error?: unknown): void;
};

export function createRecordingPaymentEvents(): RecordingPaymentEvents {
  const sent: PaymentEvent[] = [];
  const attempted: PaymentEvent[] = [];
  const sentIds = new Set<string>();
  const failures: unknown[] = [];

  return {
    sent,
    attempted,
    failNext(error) {
      failures.push(error ?? new Error("Event send failed"));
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

export class SimulatedStepCrash extends Error {
  readonly stepId: string;
  readonly kind: "run" | "emit";

  constructor(stepId: string, kind: "run" | "emit") {
    super(`Simulated crash at ${kind} step "${stepId}"`);
    this.name = "SimulatedStepCrash";
    this.stepId = stepId;
    this.kind = kind;
  }
}

export type SimulatedStepPortOptions = {
  failAt?: string | readonly string[] | null;
  failError?: unknown;
  events?: PaymentEventPort;
};

export type SimulatedStepPort = StepPort & {
  runCounts: Record<string, number>;
  runAttempts: Record<string, number>;
  emitCounts: Record<string, number>;
  emitted: PaymentEvent[];
  lastCrashStep: string | null;
  setFailAt(failAt: string | readonly string[] | null): void;
  resetFailures(): void;
};

export function createSimulatedStepPort(
  options: SimulatedStepPortOptions = {},
): SimulatedStepPort {
  const runMemo = new Map<string, unknown>();
  const emitMemo = new Map<string, true>();
  const runCounts: Record<string, number> = {};
  const runAttempts: Record<string, number> = {};
  const emitCounts: Record<string, number> = {};
  const emitted: PaymentEvent[] = [];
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
    throw options.failError ?? new SimulatedStepCrash(stepId, kind);
  }

  const port: SimulatedStepPort = {
    runCounts,
    runAttempts,
    emitCounts,
    emitted,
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
    async emit(stepId, event) {
      if (emitMemo.has(stepId)) {
        return;
      }
      if (options.events) {
        await options.events.send(event);
      }
      emitted.push(event);
      emitMemo.set(stepId, true);
      emitCounts[stepId] = (emitCounts[stepId] ?? 0) + 1;
      maybeCrash(stepId, "emit");
    },
  };

  return port;
}
