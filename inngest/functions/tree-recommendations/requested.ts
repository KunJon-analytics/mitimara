import { inngest } from "@/inngest/client";
import {
  createInngestAiStepPort,
  treeRecommendationWorkers,
} from "@/lib/ai";

type TreeRecommendationRequestedEventData = Readonly<{
  requestId: string;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRequestId(value: unknown): string | null {
  if (!isRecord(value)) return null;
  const record: Record<keyof TreeRecommendationRequestedEventData, unknown> =
    value;
  const requestId = record.requestId;
  if (typeof requestId !== "string" || requestId.trim().length === 0) {
    return null;
  }
  return requestId;
}

export const treeRecommendationRequested = inngest.createFunction(
  {
    id: "process-tree-recommendation",
    triggers: [{ event: "tree.recommendation.requested" }],
    onFailure: async ({ event, step }) => {
      const rawRequestId: unknown =
        isRecord(event.data) &&
        isRecord(event.data.event) &&
        isRecord(event.data.event.data)
          ? event.data.event.data.requestId
          : undefined;
      const requestId = readRequestId(rawRequestId);
      if (requestId === null) {
        console.warn(
          "Skipping tree recommendation failure handling: invalid requestId",
        );
        return;
      }
      await treeRecommendationWorkers.fail(
        requestId,
        createInngestAiStepPort(
          step as unknown as Parameters<typeof createInngestAiStepPort>[0],
        ),
      );
    },
  },
  async ({ event, step }) => {
    const requestId = readRequestId(event.data);
    if (requestId === null) {
      console.warn("Skipping tree recommendation: invalid requestId");
      return {
        outcome: "skipped" as const,
        reason: "invalid_request_id" as const,
      };
    }
    return treeRecommendationWorkers.process(
      requestId,
      createInngestAiStepPort(
        step as unknown as Parameters<typeof createInngestAiStepPort>[0],
      ),
    );
  },
);
