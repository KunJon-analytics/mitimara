import {
  buildTreeRecommendationEventId,
  SAFE_RECOMMENDATION_FAILURE_MESSAGE,
} from "./rules";
import type {
  TreeRecommendationRequestInput,
  TreeRecommendationRequestResult,
  TreeRecommender,
  TreeRecommenderDeps,
} from "./types";

export function createTreeRecommender(
  deps: TreeRecommenderDeps,
): TreeRecommender {
  const newRequestId = deps.newRequestId ?? (() => crypto.randomUUID());

  return {
    async request(
      input: TreeRecommendationRequestInput,
    ): Promise<TreeRecommendationRequestResult> {
      const requestId = newRequestId();

      const created = await deps.store.createPendingWithDebit({
        userId: input.userId,
        requestId,
        latitude: input.latitude,
        longitude: input.longitude,
        cost: deps.cost,
      });

      if (created.outcome === "insufficient_points") {
        return { success: false, error: "Insufficient points" };
      }

      const persistedRequestId = created.requestId;

      try {
        await deps.events.send({
          id: buildTreeRecommendationEventId(persistedRequestId),
          name: "tree.recommendation.requested",
          data: {
            requestId: persistedRequestId,
            latitude: input.latitude,
            longitude: input.longitude,
            debitKind: created.debitKind,
          },
        });
      } catch {
        await deps.store.failAndRefund({
          requestId: persistedRequestId,
          error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
          refund: deps.cost,
          refundKind: created.debitKind,
        });
        return {
          success: false,
          error: "Failed to request tree recommendation",
        };
      }

      return {
        success: true,
        message: "Your tree recommendation is being processed",
        requestId: persistedRequestId,
      };
    },
  };
}
