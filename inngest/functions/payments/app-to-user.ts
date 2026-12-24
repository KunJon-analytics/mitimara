import { inngest } from "@/inngest/client";
import {
  createInngestStepPort,
  PAYOUT_CONCURRENCY,
  paymentWorkers,
} from "@/lib/payments";
import { isA2UPaymentType } from "@/lib/payments/rules";

export const appToUserPayment = inngest.createFunction(
  {
    id: "app-to-user-payment",
    concurrency: PAYOUT_CONCURRENCY,
    retries: 2,
    triggers: [{ event: "payments/app-to-user" }],
  },
  async ({ event, step }) => {
    const { amount, memo, purpose, type, uid } = event.data;

    if (!isA2UPaymentType(type)) {
      throw new Error(`Unsupported app-to-user payment type: ${type}`);
    }

    const result = await paymentWorkers.payout(
      { amount, memo, purpose, type, uid },
      createInngestStepPort(step),
    );

    return {
      message: `User: ${uid} successfully paid ${amount.toFixed(2)}`,
      paymentId: result.paymentId,
      outcome: result.outcome,
    };
  },
);
