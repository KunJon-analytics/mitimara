import type { TreeEvent, TreeEventPort, TreeStepPort } from "../types";

export function createInngestTreeEvents(
  send: (event: TreeEvent) => Promise<unknown>,
): TreeEventPort {
  return {
    async send(event: TreeEvent): Promise<void> {
      await send(event);
    },
  };
}

export type InngestStepLike = {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  sendEvent(
    id: string,
    payload: TreeEvent | readonly TreeEvent[],
  ): Promise<unknown>;
  sleep?(id: string, duration: string | number): Promise<unknown>;
};

type InngestRuntimeStepLike = {
  run(id: string, fn: () => Promise<unknown>): Promise<unknown>;
  sendEvent(
    id: string,
    payload: TreeEvent | readonly TreeEvent[],
  ): Promise<unknown>;
  sleep?(id: string, duration: string | number): Promise<unknown>;
};

export function createInngestTreeStepPort(
  step: InngestStepLike,
): TreeStepPort {
  const runtime = step as unknown as InngestRuntimeStepLike;
  const port: {
    run<T>(id: string, fn: () => Promise<T>): Promise<T>;
    emit(
      stepId: string,
      eventOrEvents: TreeEvent | readonly TreeEvent[],
    ): Promise<void>;
    sleep?(stepId: string, duration: string | number): Promise<void>;
  } = {
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return (await runtime.run(id, fn)) as T;
    },
    async emit(
      stepId: string,
      eventOrEvents: TreeEvent | readonly TreeEvent[],
    ): Promise<void> {
      if (Array.isArray(eventOrEvents)) {
        await runtime.sendEvent(stepId, [...eventOrEvents]);
        return;
      }
      await runtime.sendEvent(stepId, eventOrEvents as TreeEvent);
    },
  };

  if (typeof runtime.sleep === "function") {
    const sleepStep = runtime.sleep.bind(runtime);
    port.sleep = async (stepId, duration) => {
      await sleepStep(stepId, duration);
    };
  }

  return port;
}
