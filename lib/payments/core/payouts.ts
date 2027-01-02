import {
  buildEventId,
  decideBountyClaim,
  decideExchangeReserve,
  decideSurvivalTrancheClaim,
  formatAdoptionBonusPayoutMemo,
  formatBountyRewardPayoutMemo,
  formatBountyTranchePayoutMemo,
  LEGACY_EXCHANGE_SUNSET_MESSAGE,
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
  | "claimReward"
  | "claimBountyTranche"
  | "claimAdoptionBonus"
  | "initiateExchange"
>;

export function createPayoutSettlementMethods(
  deps: PaymentSettlementDeps,
  helpers: PaymentSettlementHelpers,
): PayoutSettlementMethods {
  const { stores, config, now = () => new Date() } = deps;
  const { paymentFailure, mapPortError, revalidateAppSafely } = helpers;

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

      const event: PaymentEvent = {
        id: buildEventId.appToUser("CLAIM_REWARD", rewardId),
        name: "payments/app-to-user",
        data: {
          amount: decision.amount,
          memo: formatBountyRewardPayoutMemo({ siteName: config.siteName }),
          purpose: rewardId,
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
          const rollback = await stores.claims.rollbackQuickClaim({
            rewardId,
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
            ? "Failed to emit bounty payout event; claim was restored and can be retried"
            : "Failed to emit bounty payout event after claim commit",
          { retryable: true, committed: !rolledBack },
        );
      }

      await revalidateAppSafely();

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
          memo: formatBountyTranchePayoutMemo({ siteName: config.siteName }),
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

  async function claimAdoptionBonus(
    caller: PaymentCaller,
    rewardId: string,
  ): Promise<Settled<{ rewardId: string; amount: number }>> {
    try {
      const currentNow = now();
      const decision = await stores.adoptions.claimAdoptionBonus(
        rewardId,
        caller.id,
        currentNow,
      );

      if (decision.action === "reject") {
        return paymentFailure(
          decision.code,
          decision.status,
          decision.message,
        );
      }

      const event: PaymentEvent = {
        id: buildEventId.appToUser("ADOPTION_BONUS", rewardId),
        name: "payments/app-to-user",
        data: {
          amount: decision.amount,
          memo: formatAdoptionBonusPayoutMemo({ siteName: config.siteName }),
          purpose: rewardId,
          type: "ADOPTION_BONUS",
          uid: decision.uid,
        },
      };

      try {
        await deps.events.send(event);
      } catch (error) {
        reportEventError(error, event.name);

        let rolledBack = false;
        try {
          const rollback = await stores.adoptions.rollbackAdoptionBonusClaim({
            rewardId,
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
            ? "Failed to emit adoption bonus payout event; claim was restored and can be retried"
            : "Failed to emit adoption bonus payout event after claim commit",
          { retryable: true, committed: !rolledBack },
        );
      }

      await revalidateAppSafely();

      return { ok: true, rewardId, amount: decision.amount };
    } catch (error) {
      return mapPortError(error);
    }
  }

  async function initiateExchange(
    _caller: PaymentCaller,
  ): Promise<Settled<{ exchangeId: string }>> {
    void _caller;
    try {
      // Legacy exchange reserves are permanently sunset. Decide against an
      // empty snapshot without opening a Serializable DB transaction or
      // reading eligibility data.
      const decision = decideExchangeReserve(
        {
          user: null,
          pendingExchangeCount: 0,
          potBalance: 0,
          totalUserPoints: 0,
        },
        now(),
      );

      if (decision.action === "reject") {
        return paymentFailure(
          decision.code,
          decision.status,
          decision.message,
        );
      }

      return paymentFailure(
        "exchange_sunset",
        410,
        LEGACY_EXCHANGE_SUNSET_MESSAGE,
      );
    } catch (error) {
      return mapPortError(error);
    }
  }

  return {
    claimReward,
    claimBountyTranche,
    claimAdoptionBonus,
    initiateExchange,
  };
}
