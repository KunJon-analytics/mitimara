import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const treeVerificationAddedEvent = inngest.createFunction(
  { id: "tree-verification-added", triggers: [{ event: "tree/verification.added" }] },
  async ({ event, step }) => {
    const { verificationId } = event.data;
    const result = await treeWorkers.notifyVerificationAdded(
      verificationId,
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );

    if (!result.sent) {
      return { message: "Invalid Tree Verification" };
    }

    return { message: `New tree verification: ${verificationId} added!!!` };
  },
);
