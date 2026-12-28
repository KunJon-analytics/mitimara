import { generateText, Output } from "ai";

import {
  buildRecommendationPrompt,
  climateZoneFallback,
  httpsUrlOrNull,
  recommendationSchema,
  SAFE_RECOMMENDATION_FAILURE_MESSAGE,
} from "./rules";
import type {
  AiStepPort,
  TreeRecommendationDebitKind,
  TreeRecommendationFailResult,
  TreeRecommendationProcessResult,
  TreeRecommendationWorkerDeps,
  TreeRecommendationWorkers,
  TreeRecommendationRow,
} from "./types";

export const aiStepId = {
  load: "ai.recommend:load",
  climate: "ai.recommend:climate",
  generate: "ai.recommend:generate",
  image: "ai.recommend:image",
  complete: "ai.recommend:complete",
  failRefund: "ai.recommend:fail-refund",
} as const;

export function createTreeRecommendationWorkers(
  deps: TreeRecommendationWorkerDeps,
): TreeRecommendationWorkers {
  return {
    async process(
      requestId: string,
      steps: AiStepPort,
    ): Promise<TreeRecommendationProcessResult> {
      const row = await steps.run(aiStepId.load, () =>
        deps.store.getByRequestId(requestId),
      );

      if (row === null) {
        return { outcome: "skipped", reason: "not_found" };
      }
      if (row.status !== "PENDING") {
        return { outcome: "skipped", reason: "terminal" };
      }

      const pendingRow: TreeRecommendationRow = row;

      const climateZone = await steps.run(aiStepId.climate, async () => {
        try {
          const resolved = await deps.climate.resolve(
            pendingRow.latitude,
            pendingRow.longitude,
          );
          if (typeof resolved === "string" && resolved.trim().length > 0) {
            return resolved.trim();
          }
          return climateZoneFallback(pendingRow.latitude);
        } catch {
          return climateZoneFallback(pendingRow.latitude);
        }
      });

      const fields = await steps.run(aiStepId.generate, async () => {
        const result = await generateText({
          model: deps.model,
          prompt: buildRecommendationPrompt({
            latitude: pendingRow.latitude,
            longitude: pendingRow.longitude,
            climateZone,
          }),
          output: Output.object({ schema: recommendationSchema }),
        });
        if (!result.output) {
          throw new Error("Tree recommendation generation returned no output");
        }
        return result.output;
      });

      const imageUrl = await steps.run(aiStepId.image, async () => {
        try {
          const found = await deps.images.find(fields.commonName);
          if (typeof found !== "string") return null;
          return httpsUrlOrNull(found);
        } catch {
          return null;
        }
      });

      const completed = await steps.run(aiStepId.complete, () =>
        deps.store.complete({ requestId, fields, imageUrl }),
      );

      if (completed.outcome === "not_pending") {
        return { outcome: "skipped", reason: "terminal" };
      }

      return {
        outcome: "completed",
        id: completed.id,
        imageUrl,
      };
    },

    async fail(
      requestId: string,
      steps: AiStepPort,
      refundKind?: TreeRecommendationDebitKind,
    ): Promise<TreeRecommendationFailResult> {
      return steps.run(aiStepId.failRefund, () =>
        deps.store.failAndRefund({
          requestId,
          error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
          refund: deps.cost,
          refundKind,
        }),
      );
    },
  };
}
