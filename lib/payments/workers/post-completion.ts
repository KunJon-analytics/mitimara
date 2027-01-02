import { cellToParent, getResolution } from "h3-js";

import {
  buildBountyFundedNotice,
  buildHexAdoptionConfirmedNotification,
  buildUserNotifyEventId,
} from "@/lib/notifications/triggers";

import {
  buildEventId,
  floorToStroops,
  formatBountyDepositNotice,
  formatCompletedPaymentNotice,
} from "../rules";
import type {
  PaymentSettlementDeps,
  PaymentWorkers,
  StepPort,
} from "../types";
import type { PaymentStepIds } from "./index";

export type PostCompletionWorkerMethods = Pick<
  PaymentWorkers,
  "afterCompletion" | "finishDeposit"
>;

export function createPostCompletionWorkers(
  deps: PaymentSettlementDeps,
  paymentStepId: PaymentStepIds,
): PostCompletionWorkerMethods {
  const { geocoder, stores, config } = deps;

  async function afterCompletion(
    paymentId: string,
    steps: StepPort,
  ): Promise<{ handled: boolean }> {
    const payment = await steps.run(
      paymentStepId.afterCompletion.load(paymentId),
      () => stores.payments.getCompleted(paymentId),
    );

    if (!payment || payment.status !== "COMPLETED" || payment.isRefunded) {
      return { handled: false };
    }

    if (
      payment.type === "DONATE" ||
      payment.type === "SUBSCRIBE" ||
      payment.type === "ADOPT_TREE" ||
      payment.type === "ADOPT_HEX"
    ) {
      await steps.emit(paymentStepId.afterCompletion.pots(paymentId), {
        id: buildEventId.potsUpdatedForPayment(paymentId),
        name: "pots/balance-updated",
        data: { amount: payment.amount, paymentId },
      });
    }

    if (payment.type === "ADOPT_HEX") {
      const hexAdoption = await steps.run(
        paymentStepId.afterCompletion.hexAdoption(paymentId),
        () => stores.adoptions.getHexAdoption(payment.purposeId),
      );
      if (hexAdoption) {
        const notification = buildHexAdoptionConfirmedNotification({
          userId: hexAdoption.adopterUserId,
          adoptionId: hexAdoption.id,
          h3Res8: hexAdoption.h3Res8,
          amountPi: hexAdoption.amountPi,
        });
        await steps.emit(paymentStepId.afterCompletion.notify(paymentId), {
          id: buildUserNotifyEventId(`hex-adoption:${hexAdoption.id}`, [
            notification,
          ]),
          name: "notifications/user.notify",
          data: { notifications: [notification] },
        });
        const parentCells: { h3Index: string; resolution: 6 | 7 }[] = [];
        if (getResolution(hexAdoption.h3Res8) === 8) {
          parentCells.push(
            {
              h3Index: cellToParent(hexAdoption.h3Res8, 7),
              resolution: 7,
            },
            {
              h3Index: cellToParent(hexAdoption.h3Res8, 6),
              resolution: 6,
            },
          );
        }
        await steps.emit(paymentStepId.afterCompletion.hexStats(paymentId), {
          id: buildEventId.h3CellStatsRefreshHex(hexAdoption.id),
          name: "h3/cell-stats.refresh",
          data: {
            cells: [
              { h3Index: hexAdoption.h3Res8, resolution: 8 as const },
              ...parentCells,
            ],
          },
        });
      }
    }

    if (payment.type === "LOCAL_BOUNTY") {
      await steps.emit(paymentStepId.afterCompletion.bountyDeposited(paymentId), {
        id: buildEventId.bountyDeposited(paymentId),
        name: "payments/bounty-deposited",
        data: { localHuntId: payment.purposeId, paymentId },
      });
    }

    await steps.emit(paymentStepId.afterCompletion.notice(paymentId), {
      id: buildEventId.tgPaymentCompleted(paymentId),
      name: "notifications/telegram.post",
      data: {
        message: formatCompletedPaymentNotice(payment, config),
        type: "BROADCAST",
      },
    });

    return { handled: true };
  }

  async function finishDeposit(
    input: { paymentId: string; localBountyId: string },
    steps: StepPort,
  ): Promise<{ handled: boolean; location: string | null }> {
    const { paymentId, localBountyId } = input;

    const bounty = await steps.run(
      paymentStepId.finishDeposit.load(localBountyId, paymentId),
      () => stores.bounties.getForDeposit(localBountyId, paymentId),
    );

    if (!bounty) {
      return { handled: false, location: null };
    }

    // Reverse geocoding is best-effort: a failing geocoder must never block
    // the tax accounting or the bounty broadcast.
    const location = await steps.run(
      paymentStepId.finishDeposit.geocode(localBountyId),
      async () => {
        try {
          return await geocoder.reverse({
            latitude: bounty.centerLatitude,
            longitude: bounty.centerLongitude,
          });
        } catch {
          return null;
        }
      },
    );

    if (location !== null) {
      await steps.run(paymentStepId.finishDeposit.setLocation(localBountyId), () =>
        stores.bounties.setLocation(localBountyId, location),
      );
    }

    // The bounty tax was already booked when the deposit payment completed; it
    // is only reported to the pots here. `bountyClaimed` is never touched.
    const taxRate = bounty.taxRateApplied ?? config.localBountyTax;
    const tax = floorToStroops(bounty.totalBounty * taxRate);

    await steps.emit(paymentStepId.finishDeposit.pots(paymentId), {
      id: buildEventId.potsUpdatedForBountyTax(paymentId),
      name: "pots/balance-updated",
      data: { amount: tax, paymentId },
    });

    await steps.emit(paymentStepId.finishDeposit.notice(paymentId), {
      id: buildEventId.tgBountyDeposited(paymentId),
      name: "notifications/telegram.post",
      data: {
        message: formatBountyDepositNotice(bounty, location, config),
        type: "BROADCAST",
      },
    });

    if (bounty.creatorId) {
      const notifications = [
        buildBountyFundedNotice({
          userId: bounty.creatorId,
          localBountyId: bounty.id,
          title: bounty.title,
          totalBounty: bounty.totalBounty,
          ...(bounty.endDate ? { endDate: bounty.endDate } : {}),
        }),
      ];
      await steps.emit(paymentStepId.finishDeposit.notify(paymentId), {
        id: buildUserNotifyEventId(
          `bounty-funded:${bounty.id}`,
          notifications,
        ),
        name: "notifications/user.notify",
        data: { notifications },
      });
    }

    return { handled: true, location };
  }

  return { afterCompletion, finishDeposit };
}
