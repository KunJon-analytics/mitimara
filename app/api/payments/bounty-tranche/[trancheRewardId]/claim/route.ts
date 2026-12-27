import { withPayment } from "@/lib/payments";

export const maxDuration = 60;

export const POST = withPayment<{
  params: Promise<{ trancheRewardId: string }>;
}>(async (_request, caller, context, _body, settlement) => {
  const { trancheRewardId } = await context.params;
  return settlement.claimBountyTranche(caller, trancheRewardId);
});
