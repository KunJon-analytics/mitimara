import {
  buildEventId,
  decideBountyClaim,
  decideExchangeReserve,
  decideSurvivalTrancheClaim,
} from "../rules";
import type {
  PaymentCaller,
  PaymentEvent,
  PaymentSettlement,
  PaymentSettlementDeps,
  Settled,
} from "../types";
import type { PaymentSettlementHelpers } from "./index";

export type PayoutSettlementMethods = Pick<
  PaymentSettlement,
  "claimReward" | "claimBountyTranche" | "initiateExchange"
>;

export function createPayoutSettlementMethods(
  deps: PaymentSettlementDeps,
  helpers: PaymentSettlementHelpers,
): PayoutSettlementMethods {
  const { stores, config, now = () => new Date() } = deps;
  const { paymentFailure, mapPortError, emitSafely, revalidateAppSafely } =
    helpers;

  function reportEventError(error: unknown, eventName: PaymentEvent["name"]) {
    try {
      deps.onEventError?.(error, eventName);
    } catch {
      // Event error reporting is best-effort.
    }
  }

  async function claimReward(
    caller: PaymentCaller,
    rewardId: string,
  ): Promise<Settled<{ rewardId: string; amount: number }>> {
    try {
      const currentNow = now();
      const decision = await stores.claims.claim(
        rewardId,
        caller.id,
        currentNow,
        (snapshot) => decideBountyClaim(snapshot, caller.id, currentNow),
      );

      if (decision.action === "reject") {
        return paymentFailure(
          decision.code,
          decision.status,
          decision.message,
        );
      }

      await emitSafely({
        id: buildEventId.appToUser("CLAIM_REWARD", rewardId),
        name: "payments/app-to-user",
        data: {
          amount: decision.amount,
          memo: `Reward Payment for ${config.siteName} Bounty Hunt Contest`,
          purpose: rewardId,
          type: "CLAIM_REWARD",
          uid: decision.uid,
        },
      });

      return { ok: true, rewardId, amount: decision.amount };
    } catch (error) {
      return mapPortError(error);
    }
  }

  async function claimBountyTranche(
    caller: PaymentCaller,
    trancheRewardId: string,
  ): Promise<Settled<{ trancheRewardId: string; amount: number }>> {
    try {
      const currentNow = now();
      const decision = await stores.claims.claimTranche(
        trancheRewardId,
        caller.id,
        currentNow,
        (snapshot) =>
          decideSurvivalTrancheClaim(snapshot, caller.id, currentNow),
      );

      if (decision.action === "reject") {
        return paymentFailure(
          decision.code,
          decision.status,
          decision.message,
        );
      }

      const event: PaymentEvent = {
        id: buildEventId.appToUser("CLAIM_REWARD", trancheRewardId),
        name: "payments/app-to-user",
        data: {
          amount: decision.amount,
          memo: `Reward Payment for ${config.siteName} Bounty Hunt Contest`,
          purpose: trancheRewardId,
          type: "CLAIM_REWARD",
          uid: decision.uid,
        },
      };

      try {
        await deps.events.send(event);
      } catch (error) {
        reportEventError(error, event.name);

        let rolledBack = false;
        try {
          const rollback = await stores.claims.rollbackTrancheClaim({
            trancheRewardId,
            callerId: caller.id,
            amount: decision.amount,
          });
          rolledBack = rollback.rolledBack;
        } catch (rollbackError) {
          reportEventError(rollbackError, event.name);
          rolledBack = false;
        }

        return paymentFailure(
          "provider_unavailable",
          503,
          rolledBack
            ? "Failed to emit bounty tranche payout event; claim was restored and can be retried"
            : "Failed to emit bounty tranche payout event after claim commit",
          { retryable: true, committed: !rolledBack },
        );
      }

      await revalidateAppSafely();

      return {
        ok: true,
        trancheRewardId,
        amount: decision.amount,
      };
    } catch (error) {
      return mapPortError(error);
    }
  }

  async function initiateExchange(
    caller: PaymentCaller,
  ): Promise<Settled<{ exchangeId: string }>> {
    try {
      const currentNow = now();
      const decision = await stores.exchanges.reserve(
        caller.id,
        currentNow,
        (snapshot) => decideExchangeReserve(snapshot, currentNow),
      );

      if (decision.action === "reject") {
        return paymentFailure(
          decision.code,
          decision.status,
          decision.message,
        );
      }

      const exchangeId = decision.exchangeId;
      if (!exchangeId) {
        return paymentFailure(
          "provider_unavailable",
          503,
          "Exchange was not created",
          { retryable: true },
        );
      }

      await emitSafely({
        id: buildEventId.exchangeAdded(exchangeId),
        name: "points/exchange.added",
        data: { id: exchangeId },
      });
      await revalidateAppSafely();

      return { ok: true, exchangeId };
    } catch (error) {
      return mapPortError(error);
    }
  }

  return { claimReward, claimBountyTranche, initiateExchange };
}
