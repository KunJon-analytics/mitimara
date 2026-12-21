import { withPayment } from "@/lib/payments";

export const maxDuration = 60;

export const POST = withPayment<{ params: Promise<{ rewardId: string }> }>(
  async (_request, caller, context, _body, settlement) => {
    const { rewardId } = await context.params;
    return settlement.claimReward(caller, rewardId);
  },
);
