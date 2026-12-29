import { operationalPointsConfig } from "@/config/rules";

import { floorToStroops, withinStroopTolerance } from "../rules";
import {
  PaymentPortError,
  type DepositBountyRecord,
  type LocalBountyDepositState,
  type LocalBountyStorePort,
  type PaymentStores,
  type PiPaymentStorePort,
  type StoredPayment,
} from "../types";

const DAY_MS = 24 * 60 * 60 * 1000;
import {
  cloneStoredPayment,
  type InMemoryStoreState,
} from "./stores-state";

export function createInMemoryU2APorts(
  state: InMemoryStoreState,
): Pick<PaymentStores, "payments" | "bounties"> {
  const {
    payments,
    bounties,
    users,
    subscriptionPoints,
    minCreatorPoints,
    localBountyTax,
    amountTolerance,
    clock,
  } = state;

  function applyU2AFulfillment(payment: StoredPayment): void {
    if (payment.type === "SUBSCRIBE") {
      const user = users.get(payment.purposeId);
      if (user) {
        const supporterBase = Math.max(
          clock().getTime(),
          user.supporterUntil?.getTime() ?? 0,
        );
        users.set(user.id, {
          ...user,
          points: user.points + subscriptionPoints,
          supporterUntil: new Date(
            supporterBase +
              operationalPointsConfig.supporterDurationDays * DAY_MS,
          ),
          freeAiRecsRemaining:
            (user.freeAiRecsRemaining ?? 0) +
            operationalPointsConfig.supporterFreeAiRecs,
        });
      }
    }

    if (payment.type === "LOCAL_BOUNTY") {
      const bounty = bounties.get(payment.purposeId);
      if (bounty && bounty.paymentId === null) {
        const tax = floorToStroops(bounty.totalBounty * localBountyTax);
        bounties.set(bounty.id, {
          ...bounty,
          paymentId: payment.paymentId,
          bountyClaimed: bounty.bountyClaimed + tax,
        });
        const creator = users.get(bounty.creatorId);
        if (creator) {
          users.set(creator.id, {
            ...creator,
            points: creator.points + minCreatorPoints,
          });
        }
      }
    }
  }

  const paymentPort: PiPaymentStorePort = {
    async findById(paymentId) {
      const payment = payments.get(paymentId);
      return payment ? cloneStoredPayment(payment) : null;
    },
    async findActiveByPurpose(type, purposeId) {
      const matches = [...payments.values()].filter(
        (payment) =>
          payment.type === type &&
          payment.purposeId === purposeId &&
          payment.status !== "CANCELLED",
      );
      const match =
        matches.find((payment) => payment.status === "COMPLETED") ??
        matches[0];
      return match ? cloneStoredPayment(match) : null;
    },
    async reserveU2A(input) {
      const existing = payments.get(input.paymentId);
      if (existing) {
        const matches =
          existing.status === "INITIALIZED" &&
          existing.type === input.type &&
          existing.purposeId === input.purposeId &&
          withinStroopTolerance(
            existing.amount,
            input.amount,
            amountTolerance,
          );
        return matches ? "already_reserved" : "conflict";
      }

      if (input.type === "LOCAL_BOUNTY") {
        const bounty = bounties.get(input.purposeId);
        if (!bounty) {
          return "bounty_not_found";
        }
        if (
          input.callerId !== undefined &&
          bounty.creatorId !== input.callerId
        ) {
          return "bounty_forbidden";
        }
        if (bounty.paymentId !== null) {
          return "bounty_already_deposited";
        }
        if (
          !withinStroopTolerance(
            input.amount,
            bounty.totalBounty,
            amountTolerance,
          )
        ) {
          return "bounty_amount_mismatch";
        }
        if (bounty.endDate.getTime() <= (input.now ?? clock()).getTime()) {
          return "bounty_expired";
        }
        const activePayment = [...payments.values()].find(
          (payment) =>
            payment.type === "LOCAL_BOUNTY" &&
            payment.purposeId === input.purposeId &&
            payment.status !== "CANCELLED" &&
            payment.paymentId !== input.paymentId,
        );
        if (activePayment) {
          return "active_payment_exists";
        }
      }

      payments.set(input.paymentId, {
        paymentId: input.paymentId,
        amount: input.amount,
        type: input.type,
        purposeId: input.purposeId,
        status: "INITIALIZED",
        txId: null,
        isRefunded: false,
      });
      return "reserved";
    },
    async completeU2A(input) {
      const payment = payments.get(input.paymentId);
      if (!payment) {
        throw new PaymentPortError(
          "store",
          "not_found",
          "Payment not found",
        );
      }
      if (payment.status === "COMPLETED") {
        return { transitioned: false, status: "COMPLETED" };
      }
      if (payment.status === "CANCELLED") {
        return { transitioned: false, status: "CANCELLED" };
      }

      if (payment.type === "LOCAL_BOUNTY") {
        const bounty = bounties.get(payment.purposeId);
        if (!bounty) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Local bounty not found",
          );
        }
        if (bounty.paymentId !== null) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Local bounty already has a deposit",
          );
        }
        if (
          !withinStroopTolerance(
            payment.amount,
            bounty.totalBounty,
            amountTolerance,
          )
        ) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Payment amount does not match the local bounty total",
          );
        }
        if (bounty.endDate.getTime() <= clock().getTime()) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Local bounty end date has already passed. Update the bounty dates before depositing.",
          );
        }
        if (!users.has(bounty.creatorId)) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Local bounty creator not found",
          );
        }
      }

      const completed: StoredPayment = {
        ...payment,
        status: "COMPLETED",
        txId: input.txid,
      };
      payments.set(input.paymentId, completed);
      applyU2AFulfillment(completed);
      return {
        transitioned: true,
        type: completed.type,
        purposeId: completed.purposeId,
        amount: completed.amount,
      };
    },
    async cancelU2A(paymentId) {
      const payment = payments.get(paymentId);
      if (!payment) {
        return "not_found";
      }
      if (payment.status === "COMPLETED") {
        return "completed";
      }
      if (payment.status === "CANCELLED") {
        return "already_cancelled";
      }
      payments.set(paymentId, { ...payment, status: "CANCELLED" });
      return "cancelled";
    },
    async insertA2U(input) {
      if (payments.has(input.paymentId)) {
        throw new PaymentPortError(
          "store",
          "conflict",
          "Payment already exists",
        );
      }
      payments.set(input.paymentId, {
        paymentId: input.paymentId,
        amount: input.amount,
        type: input.type,
        purposeId: input.purposeId,
        status: "INITIALIZED",
        txId: null,
        isRefunded: false,
      });
    },
    async syncFromPi(payment, status, txid) {
      const existing = payments.get(payment.paymentId);
      if (existing?.status === "COMPLETED") {
        return;
      }
      payments.set(payment.paymentId, {
        paymentId: payment.paymentId,
        amount: payment.amount,
        type: payment.type,
        purposeId: payment.purposeId,
        status,
        txId: txid ?? existing?.txId ?? payment.transaction?.txid ?? null,
        isRefunded: existing?.isRefunded ?? false,
      });
    },
    async markSubmitted(paymentId, txid) {
      const existing = payments.get(paymentId);
      if (!existing) {
        throw new PaymentPortError(
          "store",
          "not_found",
          "Payment not found",
        );
      }
      if (existing.status === "INITIALIZED") {
        payments.set(paymentId, { ...existing, txId: txid });
      }
    },
    async markCompleted(paymentId, txid) {
      const existing = payments.get(paymentId);
      if (!existing) {
        throw new PaymentPortError(
          "store",
          "not_found",
          "Payment not found",
        );
      }
      payments.set(paymentId, {
        ...existing,
        status: "COMPLETED",
        txId: txid,
      });
    },
    async getCompleted(paymentId) {
      const payment = payments.get(paymentId);
      if (!payment || payment.status !== "COMPLETED") return null;
      return cloneStoredPayment(payment);
    },
  };

  const bountyPort: LocalBountyStorePort = {
    async getDepositState(localBountyId): Promise<LocalBountyDepositState | null> {
      const bounty = bounties.get(localBountyId);
      if (!bounty) return null;
      return {
        id: bounty.id,
        totalBounty: bounty.totalBounty,
        paymentId: bounty.paymentId,
        creatorId: bounty.creatorId,
        endDate: bounty.endDate,
      };
    },
    async getForDeposit(
      localBountyId,
      paymentId,
    ): Promise<DepositBountyRecord | null> {
      const bounty = bounties.get(localBountyId);
      if (!bounty) return null;
      const depositPaymentId = bounty.paymentId;
      if (depositPaymentId === null || depositPaymentId !== paymentId) {
        return null;
      }
      return {
        id: bounty.id,
        title: bounty.title,
        totalBounty: bounty.totalBounty,
        centerLatitude: bounty.centerLatitude,
        centerLongitude: bounty.centerLongitude,
        radius: bounty.radius,
        location: bounty.location,
        paymentId: depositPaymentId,
      };
    },
    async setLocation(localBountyId, location) {
      const bounty = bounties.get(localBountyId);
      if (!bounty) {
        throw new PaymentPortError(
          "store",
          "not_found",
          "Local bounty not found",
        );
      }
      bounties.set(localBountyId, { ...bounty, location });
    },
  };

  return { payments: paymentPort, bounties: bountyPort };
}
