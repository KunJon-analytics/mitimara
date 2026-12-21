import { inngest } from "@/inngest/client";
import {
  createInngestAiStepPort,
  treeRecommendationWorkers,
} from "@/lib/ai";

type TreeRecommendationRequestedEventData = Readonly<{
  requestId: string;
  latitude: number;
  longitude: number;
}>;

export const treeRecommendationRequested = inngest.createFunction(
  {
    id: "process-tree-recommendation",
    triggers: [{ event: "tree.recommendation.requested" }],
    onFailure: async ({ event, step }) => {
      const requestId = event.data.event.data.requestId as string;
      await treeRecommendationWorkers.fail(
        requestId,
        createInngestAiStepPort(
          step as unknown as Parameters<typeof createInngestAiStepPort>[0],
        ),
      );
    },
  },
  async ({ event, step }) => {
    const { requestId } = event.data as TreeRecommendationRequestedEventData;
    return treeRecommendationWorkers.process(
      requestId,
      createInngestAiStepPort(
        step as unknown as Parameters<typeof createInngestAiStepPort>[0],
      ),
    );
  },
);
