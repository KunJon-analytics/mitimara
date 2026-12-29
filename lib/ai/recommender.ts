import {
  buildTreeRecommendationEventId,
  MAX_PENDING_TREE_RECOMMENDATIONS,
  SAFE_RECOMMENDATION_FAILURE_MESSAGE,
} from "./rules";
import type {
  TreeRecommendationRequestInput,
  TreeRecommendationRequestResult,
  TreeRecommender,
  TreeRecommenderDeps,
} from "./types";

function summarizeError(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

export function createTreeRecommender(
  deps: TreeRecommenderDeps,
): TreeRecommender {
  const newRequestId = deps.newRequestId ?? (() => crypto.randomUUID());

  return {
    async request(
      input: TreeRecommendationRequestInput,
    ): Promise<TreeRecommendationRequestResult> {
      const trimmedRequestId =
        typeof input.requestId === "string" ? input.requestId.trim() : "";
      const requestId =
        trimmedRequestId.length > 0 ? trimmedRequestId : newRequestId();

      const created = await deps.store.createPendingWithDebit({
        userId: input.userId,
        requestId,
        latitude: input.latitude,
        longitude: input.longitude,
        cost: deps.cost,
        maxPending: deps.maxPending ?? MAX_PENDING_TREE_RECOMMENDATIONS,
      });

      if (created.outcome === "insufficient_points") {
        return { success: false, error: "Insufficient points" };
      }
      if (created.outcome === "too_many_pending") {
        return {
          success: false,
          error:
            "You already have too many recommendations generating. Please wait for one to finish.",
        };
      }
      if (created.outcome === "conflict") {
        return {
          success: false,
          error: "Invalid request ID. Please try again.",
        };
      }
      if (created.outcome === "existing_failed") {
        return {
          success: false,
          error:
            "This request already failed and was refunded. Please try again.",
        };
      }
      if (created.outcome === "existing") {
        if (created.status === "COMPLETED") {
          return {
            success: true,
            message: "Your tree recommendation is ready",
            requestId: created.requestId,
          };
        }
        return {
          success: true,
          message: "Your tree recommendation is being processed",
          requestId: created.requestId,
        };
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
      } catch (dispatchError) {
        console.error(
          "Failed to dispatch tree recommendation event",
          persistedRequestId,
          summarizeError(dispatchError),
        );
        try {
          await deps.store.failAndRefund({
            requestId: persistedRequestId,
            error: SAFE_RECOMMENDATION_FAILURE_MESSAGE,
            refund: deps.cost,
            refundKind: created.debitKind,
          });
        } catch (refundError) {
          console.error(
            "Failed to compensate tree recommendation request",
            persistedRequestId,
            summarizeError(refundError),
          );
        }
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
