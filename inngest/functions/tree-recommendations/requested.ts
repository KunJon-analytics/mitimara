import { inngest } from "@/inngest/client";
import {
  createInngestAiStepPort,
  treeRecommendationWorkers,
} from "@/lib/ai";
import type { TreeRecommendationDebitKind } from "@/lib/ai/types";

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

function readDebitKind(value: unknown): TreeRecommendationDebitKind | undefined {
  if (value === "free_rec" || value === "points") {
    return value;
  }
  return undefined;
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
      const rawDebitKind: unknown =
        isRecord(event.data) &&
        isRecord(event.data.event) &&
        isRecord(event.data.event.data)
          ? event.data.event.data.debitKind
          : undefined;
      const requestId = readRequestId(rawRequestId);
      if (requestId === null) {
        console.warn(
          "Skipping tree recommendation failure handling: invalid requestId",
        );
        return;
      }
      const debitKind = readDebitKind(rawDebitKind);
      await treeRecommendationWorkers.fail(
        requestId,
        createInngestAiStepPort(
          step as unknown as Parameters<typeof createInngestAiStepPort>[0],
        ),
        debitKind,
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
