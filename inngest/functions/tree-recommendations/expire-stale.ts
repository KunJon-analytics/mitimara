import { inngest } from "@/inngest/client";
import {
  createInngestAiStepPort,
  treeRecommendationWorkers,
} from "@/lib/ai";

export const expireStaleTreeRecommendations = inngest.createFunction(
  {
    id: "tree-recommendations/stale.expire",
    triggers: [{ cron: "45 */6 * * *" }],
  },
  async ({ step }) => {
    return treeRecommendationWorkers.expireStalePending(
      createInngestAiStepPort(
        step as unknown as Parameters<typeof createInngestAiStepPort>[0],
      ),
    );
  },
);
