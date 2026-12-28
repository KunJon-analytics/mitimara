import { withCaller } from "@/lib/auth";
import { getBountyHuntById } from "@/lib/queries";

export const GET = withCaller<{ params: Promise<{ bountyId: string }> }>(
  async (_request, caller, { params }) => {
    const { bountyId } = await params;
    const bounty = await getBountyHuntById(bountyId);

    if (
      !bounty ||
      bounty.paymentId !== null ||
      bounty.creator.id !== caller.id
    ) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    return Response.json(bounty);
  },
);
