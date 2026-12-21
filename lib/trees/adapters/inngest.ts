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
  sendEvent(id: string, payload: TreeEvent): Promise<unknown>;
};

type InngestRuntimeStepLike = {
  run(id: string, fn: () => Promise<unknown>): Promise<unknown>;
  sendEvent(id: string, payload: TreeEvent): Promise<unknown>;
};

export function createInngestTreeStepPort(
  step: InngestStepLike,
): TreeStepPort {
  const runtime = step as InngestRuntimeStepLike;
  return {
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return (await runtime.run(id, fn)) as T;
    },
    async emit(stepId: string, event: TreeEvent): Promise<void> {
      await runtime.sendEvent(stepId, event);
    },
  };
}
