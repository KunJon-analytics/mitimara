import { inngest } from "@/inngest/client";
import { createInngestStepPort, paymentWorkers } from "@/lib/payments";

export const completePayment = inngest.createFunction(
  {
    id: "complete-payment",
    idempotency: "event.data.paymentId",
    triggers: [{ event: "payments/payment-completed" }],
  },
  async ({ event, step }) => {
    const { paymentId } = event.data;
    const result = await paymentWorkers.afterCompletion(
      paymentId,
      createInngestStepPort(step),
    );

    if (!result.handled) {
      return { message: "Invalid Payment" };
    }

    return { message: `Payment: ${paymentId} completed!!!` };
  },
);
