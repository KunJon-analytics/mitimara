import { inngest } from "@/inngest/client";
import { creditOpenPots } from "@/lib/payments/adapters/prisma-pot-reconcile";
import prisma from "@/lib/prisma";

export const updatePots = inngest.createFunction(
  { id: "update-pots", triggers: [{ event: "pots/balance-updated" }] },
  async ({ event, step }) => {
    const { amount, paymentId } = event.data;

    return step.run("credit-open-pots", () =>
      creditOpenPots(prisma, {
        amount,
        ...(paymentId === undefined ? {} : { paymentId }),
      }),
    );
  },
);
