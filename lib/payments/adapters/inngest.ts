import type {
  PaymentEvent,
  PaymentEventPort,
  StepPort,
} from "../types";

export function createInngestPaymentEvents(
  send: (payload: PaymentEvent) => Promise<unknown>,
): PaymentEventPort {
  return {
    async send(event: PaymentEvent): Promise<void> {
      await send(event);
    },
  };
}

export type InngestStepLike = {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  sendEvent(id: string, payload: PaymentEvent): Promise<unknown>;
};

export type InngestRuntimeStepLike = {
  run(id: string, fn: () => Promise<unknown>): Promise<unknown>;
  sendEvent(id: string, payload: PaymentEvent): Promise<unknown>;
};

export function createInngestStepPort(
  step: InngestStepLike | InngestRuntimeStepLike,
): StepPort {
  const runtime = step as InngestRuntimeStepLike;
  return {
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      return (await runtime.run(id, fn)) as T;
    },
    async emit(stepId: string, event: PaymentEvent): Promise<void> {
      const payload = {
        id: event.id,
        name: event.name,
        data: event.data,
      } as PaymentEvent;
      await runtime.sendEvent(stepId, payload);
    },
  };
}
