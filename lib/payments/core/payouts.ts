import {
  buildEventId,
  decideBountyClaim,
  decideExchangeReserve,
} from "../rules";
import type {
  PaymentCaller,
  PaymentSettlement,
  PaymentSettlementDeps,
  Settled,
} from "../types";
import type { PaymentSettlementHelpers } from "./index";

export type PayoutSettlementMethods = Pick<
  PaymentSettlement,
  "claimReward" | "initiateExchange"
>;

export function createPayoutSettlementMethods(
  deps: PaymentSettlementDeps,
  helpers: PaymentSettlementHelpers,
): PayoutSettlementMethods {
  const { stores, config, now = () => new Date() } = deps;
  const { paymentFailure, mapPortError, emitSafely, revalidateAppSafely } =
    helpers;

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

  return { claimReward, initiateExchange };
}
