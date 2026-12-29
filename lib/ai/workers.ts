import { generateText, Output } from "ai";

import {
  buildRecommendationPrompt,
  climateZoneFallback,
  httpsUrlOrNull,
  RECOMMENDATION_GENERATION_TIMEOUT_MS,
  RECOMMENDATION_MAX_OUTPUT_TOKENS,
  RECOMMENDATION_MAX_RETRIES,
  recommendationSchema,
  SAFE_RECOMMENDATION_FAILURE_MESSAGE,
  STALE_TREE_RECOMMENDATION_MINUTES,
} from "./rules";
import type {
  AiStepPort,
  TreeRecommendationDebitKind,
  TreeRecommendationExpireStaleOptions,
  TreeRecommendationExpireStaleResult,
  TreeRecommendationFailResult,
  TreeRecommendationProcessResult,
  TreeRecommendationStore,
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
  expireStaleList: "ai.recommend:expire-stale-list",
  expireStaleFail: "ai.recommend:expire-stale-fail",
} as const;

const DEFAULT_STALE_LIMIT = 50;

function sanitizeLimit(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_STALE_LIMIT;
  }
  const floored = Math.floor(value);
  return floored >= 1 ? floored : DEFAULT_STALE_LIMIT;
}

function sanitizeStaleAfterMinutes(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return STALE_TREE_RECOMMENDATION_MINUTES;
  }
  return value;
}

export function createTreeRecommendationRecovery(
  deps: Readonly<{
    store: TreeRecommendationStore;
    cost: number;
    now?: () => Date;
  }>,
): Pick<TreeRecommendationWorkers, "fail" | "expireStalePending"> {
  const clock = deps.now ?? (() => new Date());

  return {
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
          ...(refundKind === undefined ? {} : { refundKind }),
        }),
      );
    },

    async expireStalePending(
      steps: AiStepPort,
      options?: TreeRecommendationExpireStaleOptions,
    ): Promise<TreeRecommendationExpireStaleResult> {
      const staleAfterMinutes = sanitizeStaleAfterMinutes(
        options?.staleAfterMinutes,
      );
      const limit = sanitizeLimit(options?.limit);
      const now = options?.now ?? clock();
      const cutoff = new Date(
        now.getTime() - staleAfterMinutes * 60_000,
      );

      const listed = await steps.run(aiStepId.expireStaleList, () =>
        deps.store.listStalePendingRequestIds(cutoff, limit),
      );
      const requestIds = Array.isArray(listed) ? listed : [];

      const result = {
        scanned: requestIds.length,
        expired: 0,
        skipped: 0,
        failed: 0,
        refundedPoints: 0,
      };

      for (const requestId of requestIds) {
        try {
          const failResult = await steps.run(
            `${aiStepId.expireStaleFail}:${requestId}`,
            () =>
              deps.store.failAndRefund({
                requestId,
                error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
                refund: deps.cost,
              }),
          );
          if (failResult.outcome === "failed") {
            result.expired += 1;
            result.refundedPoints += failResult.refunded;
          } else {
            result.skipped += 1;
          }
        } catch (error) {
          result.failed += 1;
          console.error(
            `Failed to expire stale tree recommendation ${requestId}`,
            error,
          );
        }
      }

      return result;
    },
  };
}

export function createTreeRecommendationWorkers(
  deps: TreeRecommendationWorkerDeps,
): TreeRecommendationWorkers {
  const recovery = createTreeRecommendationRecovery({
    store: deps.store,
    cost: deps.cost,
    now: deps.now,
  });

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
          maxOutputTokens:
            deps.maxOutputTokens ?? RECOMMENDATION_MAX_OUTPUT_TOKENS,
          maxRetries: deps.maxRetries ?? RECOMMENDATION_MAX_RETRIES,
          abortSignal: AbortSignal.timeout(
            deps.generationTimeoutMs ?? RECOMMENDATION_GENERATION_TIMEOUT_MS,
          ),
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

    async fail(requestId, steps, refundKind) {
      return recovery.fail(requestId, steps, refundKind);
    },

    async expireStalePending(steps, options) {
      return recovery.expireStalePending(steps, options);
    },
  };
}
