import { inngest } from "@/inngest/client";
import { createInngestStepPort, paymentWorkers } from "@/lib/payments";

export const exchangeCreated = inngest.createFunction(
  {
    id: "exchange-created",
    idempotency: "event.data.id",
    triggers: [{ event: "points/exchange.added" }],
  },
  async ({ event, step }) => {
    const { id } = event.data;
    const result = await paymentWorkers.settleExchange(
      id,
      createInngestStepPort(step),
    );

    return { message: `Exchange: ${id} ${result.outcome}` };
  },
);
