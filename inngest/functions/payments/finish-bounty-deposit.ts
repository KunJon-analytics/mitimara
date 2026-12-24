import { inngest } from "@/inngest/client";
import { createInngestStepPort, paymentWorkers } from "@/lib/payments";

export const finishBountyDeposit = inngest.createFunction(
  {
    id: "finish-hunt-deposit",
    idempotency: "event.data.paymentId",
    triggers: [{ event: "payments/bounty-deposited" }],
  },
  async ({ event, step }) => {
    const { localHuntId, paymentId } = event.data;
    const result = await paymentWorkers.finishDeposit(
      { paymentId, localBountyId: localHuntId },
      createInngestStepPort(step),
    );

    if (!result.handled) {
      return { message: "Invalid Local Hunt" };
    }

    return { message: `Bounty deposited for ${localHuntId}` };
  },
);
