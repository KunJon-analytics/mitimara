import { inngest } from "@/inngest/client";
import { createInngestStepPort, paymentWorkers } from "@/lib/payments";
import { buildTreeEventId } from "@/lib/trees/rules";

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

    await step.sendEvent("h3-cell-stats-refresh", {
      id: buildTreeEventId.h3CellStatsRefreshBounty(localHuntId),
      name: "h3/cell-stats.refresh",
      data: { localBountyId: localHuntId },
    });

    return { message: `Bounty deposited for ${localHuntId}` };
  },
);
