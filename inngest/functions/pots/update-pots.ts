import { inngest } from "@/inngest/client";
import { splitAmountAcrossOpenPots } from "@/lib/payments/rules";
import prisma from "@/lib/prisma";
import { withSerializableRetry } from "@/lib/shared/prisma-errors";

export const updatePots = inngest.createFunction(
  { id: "update-pots", triggers: [{ event: "pots/balance-updated" }] },
  async ({ event, step }) => {
    const { amount, paymentId } = event.data;

    return step.run("credit-open-pots", () =>
      withSerializableRetry(() =>
        prisma.$transaction(
          async (tx) => {
            const now = new Date();

            if (paymentId) {
              const claimed = await tx.payment.updateMany({
                where: {
                  paymentId,
                  status: "COMPLETED",
                  isRefunded: false,
                  potCreditedAt: null,
                },
                data: { potCreditedAt: now },
              });
              if (claimed.count !== 1) {
                return {
                  skipped: true,
                  reason: "already_credited_or_ineligible",
                };
              }
            }

            const openPots = await tx.pot.findMany({
              where: { isOpen: true },
              orderBy: { id: "asc" },
              select: { id: true, name: true, revenueFraction: true },
            });

            if (openPots.length === 0) {
              if (paymentId) {
                throw new Error(
                  `No open pots available to credit payment ${paymentId}`,
                );
              }
              return { message: "No open pots" };
            }

            const allocations = splitAmountAcrossOpenPots(amount, openPots);
            const updatedPots: Array<{ name: string; balance: number }> = [];
            for (const allocation of allocations) {
              const updated = await tx.pot.update({
                where: { id: allocation.id },
                data: { balance: { increment: allocation.amountPi } },
                select: { name: true, balance: true },
              });
              updatedPots.push(updated);
            }

            return {
              message: `All ${updatedPots.length} open pots have received share of: ${amount} payment`,
            };
          },
          { isolationLevel: "Serializable" },
        ),
      ),
    );
  },
);
