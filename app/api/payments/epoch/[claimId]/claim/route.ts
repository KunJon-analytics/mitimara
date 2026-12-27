import { withCaller } from "@/lib/auth";
import { getEpochService } from "@/lib/epochs";

export const maxDuration = 60;

export const POST = withCaller<{
  params: Promise<{ claimId: string }>;
}>(async (_request, caller, context) => {
  const { claimId } = await context.params;
  const result = await getEpochService().claimEpochPayout(caller, claimId);

  if (result.ok) {
    return Response.json(
      { success: true, claimId: result.claimId, amountPi: result.amountPi },
      { status: 200 },
    );
  }

  const body: Record<string, unknown> = {
    success: false,
    error: result.message,
  };
  if (result.retryable !== undefined) {
    body.retryable = result.retryable;
  }
  if (result.committed !== undefined) {
    body.committed = result.committed;
  }
  return Response.json(body, { status: result.status });
});
