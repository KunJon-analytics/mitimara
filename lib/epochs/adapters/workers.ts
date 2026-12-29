import type { EpochEvent, EpochEventPort, EpochStepPort } from "../types";

export type InngestEpochStepLike = {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  sendEvent(id: string, payload: EpochEvent): Promise<unknown>;
};

type InngestEpochRuntimeStepLike = {
  run(id: string, fn: () => Promise<unknown>): Promise<unknown>;
  sendEvent(id: string, payload: EpochEvent): Promise<unknown>;
};

export function createInngestEpochEvents(
  send: (event: EpochEvent) => Promise<unknown>,
): EpochEventPort {
  return {
    async send(event: EpochEvent): Promise<void> {
      await send(event);
    },
  };
}

export function createInngestEpochStepPort(
  step: InngestEpochStepLike,
): EpochStepPort {
  const runtime = step as InngestEpochRuntimeStepLike;
  return {
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return (await runtime.run(id, fn)) as T;
    },
    async emit(stepId: string, event: EpochEvent): Promise<void> {
      const payload = {
        id: event.id,
        name: event.name,
        data: event.data,
      } as EpochEvent;
      await runtime.sendEvent(stepId, payload);
    },
  };
}
