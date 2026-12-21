import { describe, expect, it, vi } from "vitest";

import {
  createInngestPaymentEvents,
  createInngestStepPort,
} from "@/lib/payments/adapters";
import type { PaymentEvent } from "@/lib/payments/types";

describe("createInngestStepPort and createInngestPaymentEvents", () => {
  it("passes two arguments to step.sendEvent and delegates step.run", async () => {
    const run = vi.fn(async (...args: [string, () => Promise<unknown>]) =>
      args[1](),
    );
    const sendEvent = vi.fn(async (...args: [string, PaymentEvent]) => {
      void args;
      return {};
    });
    const port = createInngestStepPort({
      run: <T,>(id: string, fn: () => Promise<T>) =>
        run(id, fn) as Promise<T>,
      sendEvent: (id, payload) => sendEvent(id, payload),
    });
    const event: PaymentEvent = {
      id: "payments/payment-completed:pay-1",
      name: "payments/payment-completed",
      data: { paymentId: "pay-1" },
    };

    await expect(port.run("step-1", async () => 42)).resolves.toBe(42);
    expect(run).toHaveBeenCalledWith("step-1", expect.any(Function));

    await port.emit("emit-1", event);

    expect(sendEvent).toHaveBeenCalledTimes(1);
    const call = sendEvent.mock.calls[0] as unknown as unknown[];
    expect(call).toHaveLength(2);
    expect(call).toEqual([
      "emit-1",
      {
        id: "payments/payment-completed:pay-1",
        name: "payments/payment-completed",
        data: { paymentId: "pay-1" },
      },
    ]);
  });

  it("forwards events to the sender", async () => {
    const send = vi.fn(async () => ({}));
    const events = createInngestPaymentEvents(send);
    const event: PaymentEvent = {
      id: "pots/balance-updated:payment:pay-1",
      name: "pots/balance-updated",
      data: { amount: 10 },
    };

    await events.send(event);
    expect(send).toHaveBeenCalledWith(event);
  });
});
