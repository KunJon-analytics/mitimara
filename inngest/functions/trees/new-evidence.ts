import { inngest } from "@/inngest/client";
import {
  createInngestTreeStepPort,
  treeWorkers,
} from "@/lib/trees";

export const newEvidenceEvent = inngest.createFunction(
  { id: "new-tree-evidence-added", triggers: [{ event: "tree/evidence.added" }] },
  async ({ event, step }) => {
    const { evidenceId } = event.data;
    const result = await treeWorkers.notifyEvidenceAdded(
      evidenceId,
      createInngestTreeStepPort(
        step as unknown as Parameters<typeof createInngestTreeStepPort>[0],
      ),
    );

    if (!result.sent) {
      return { message: "Invalid Evidence" };
    }

    return { message: `New evidence: ${evidenceId} added!!!` };
  },
);
