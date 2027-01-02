import { getResolution, isValidCell } from "h3-js";

import { operationalPointsConfig } from "@/config/rules";
import {
  computeTreeAdoptionSplit,
  determineRemainingSurvivalStages,
  isTreeAdoptable,
} from "@/lib/adoptions/rules";

import { floorToStroops, withinStroopTolerance } from "../rules";
import { U2A_PAYMENT_TYPES } from "../types";
import {
  PaymentPortError,
  type AdoptionBonusClaimDecision,
  type AdoptionStorePort,
  type DepositBountyRecord,
  type LocalBountyDepositState,
  type LocalBountyStorePort,
  type PaymentStores,
  type PiPaymentStorePort,
  type StoredPayment,
  type U2APaymentType,
} from "../types";

const DAY_MS = 24 * 60 * 60 * 1000;
import {
  cloneStoredPayment,
  type InMemoryStoreState,
} from "./stores-state";

export function createInMemoryU2APorts(
  state: InMemoryStoreState,
): Pick<PaymentStores, "payments" | "bounties" | "adoptions"> {
  const {
    payments,
    bounties,
    users,
    treeAdoptions,
    hexAdoptions,
    adoptionRewards,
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
        const taxRate = bounty.taxRateApplied ?? localBountyTax;
        const tax = floorToStroops(bounty.totalBounty * taxRate);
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

    if (payment.type === "ADOPT_TREE") {
      const adoption = treeAdoptions.get(payment.purposeId);
      if (adoption && adoption.status === "PENDING" && adoption.paymentId === null) {
        const remainingStages = isTreeAdoptable(adoption.tree)
          ? determineRemainingSurvivalStages(
              adoption.tree.milestones,
              adoption.tree.status,
            )
          : [];
        const split = computeTreeAdoptionSplit(payment.amount, remainingStages);
        const activatedAt = clock();
        treeAdoptions.set(adoption.id, {
          ...adoption,
          status: "ACTIVE",
          paymentId: payment.paymentId,
          potSharePi: split.potSharePi,
          escrowSharePi: split.escrowSharePi,
          activatedAt,
        });
        for (const stageAmount of split.stageAmounts) {
          const existing = [...adoptionRewards.values()].find(
            (reward) =>
              reward.adoptionId === adoption.id &&
              reward.stage === stageAmount.stage,
          );
          if (existing) {
            continue;
          }
          const id = `adoption-reward:${adoption.id}:${stageAmount.stage}`;
          adoptionRewards.set(id, {
            id,
            adoptionId: adoption.id,
            treeId: adoption.treeId,
            planterUserId: adoption.tree.planterId,
            stage: stageAmount.stage,
            amountPi: stageAmount.amountPi,
            status: "LOCKED",
            unlockedAt: null,
            claimedAt: null,
            sweptAt: null,
            createdAt: activatedAt,
          });
        }
      }
    }

    if (payment.type === "ADOPT_HEX") {
      const adoption = hexAdoptions.get(payment.purposeId);
      if (adoption && adoption.status === "PENDING" && adoption.paymentId === null) {
        hexAdoptions.set(adoption.id, {
          ...adoption,
          status: "ACTIVE",
          paymentId: payment.paymentId,
          badgeActive: true,
          activatedAt: clock(),
        });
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
    async findStaleInitializedU2A(input) {
      return [...payments.values()]
        .filter(
          (payment) =>
            payment.status === "INITIALIZED" &&
            (U2A_PAYMENT_TYPES as readonly string[]).includes(payment.type),
        )
        .map((payment) => ({
          payment,
          createdAt: payment.createdAt ?? new Date(0),
        }))
        .filter(
          ({ createdAt }) => createdAt.getTime() <= input.olderThan.getTime(),
        )
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .slice(0, Math.max(0, input.limit))
        .map(({ payment, createdAt }) => ({
          paymentId: payment.paymentId,
          type: payment.type as U2APaymentType,
          purposeId: payment.purposeId,
          createdAt: new Date(createdAt.getTime()),
        }));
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
          !input.callerId ||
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

      if (input.type === "ADOPT_TREE" || input.type === "ADOPT_HEX") {
        const activePayment = [...payments.values()].find(
          (payment) =>
            payment.type === input.type &&
            payment.purposeId === input.purposeId &&
            payment.status !== "CANCELLED" &&
            payment.paymentId !== input.paymentId,
        );
        if (activePayment) {
          return "conflict";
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
        createdAt: clock(),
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
        if (!users.has(bounty.creatorId)) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Local bounty creator not found",
          );
        }
      }

      if (payment.type === "ADOPT_TREE") {
        const adoption = treeAdoptions.get(payment.purposeId);
        if (!adoption) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Tree adoption not found",
          );
        }
        if (adoption.status !== "PENDING" || adoption.paymentId !== null) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Tree adoption is not pending payment",
          );
        }
        if (!adoption.tree) {
          throw new PaymentPortError("store", "conflict", "Tree not found");
        }
        if (adoption.tree.planterId === adoption.adopterUserId) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Self-adoption is not allowed",
          );
        }
        if (
          !withinStroopTolerance(
            payment.amount,
            adoption.amountPi,
            amountTolerance,
          )
        ) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Payment amount does not match the tree adoption",
          );
        }
      }

      if (payment.type === "ADOPT_HEX") {
        const adoption = hexAdoptions.get(payment.purposeId);
        if (!adoption) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Hex adoption not found",
          );
        }
        if (adoption.status !== "PENDING" || adoption.paymentId !== null) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Hex adoption is not pending payment",
          );
        }
        if (
          !withinStroopTolerance(
            payment.amount,
            adoption.amountPi,
            amountTolerance,
          )
        ) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Payment amount does not match the hex adoption",
          );
        }
        if (
          !isValidCell(adoption.h3Res8) ||
          getResolution(adoption.h3Res8) !== 8
        ) {
          throw new PaymentPortError(
            "store",
            "conflict",
            "Invalid H3 resolution 8 cell",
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
      const cancelPendingAdoption = () => {
        const hasActivePayment = [...payments.values()].some(
          (candidate) =>
            candidate.type === payment.type &&
            candidate.purposeId === payment.purposeId &&
            candidate.status !== "CANCELLED",
        );
        if (hasActivePayment) {
          return;
        }
        if (payment.type === "ADOPT_TREE") {
          const adoption = treeAdoptions.get(payment.purposeId);
          if (
            adoption &&
            adoption.status === "PENDING" &&
            adoption.paymentId === null
          ) {
            treeAdoptions.set(adoption.id, {
              ...adoption,
              status: "CANCELLED",
            });
          }
        } else if (payment.type === "ADOPT_HEX") {
          const adoption = hexAdoptions.get(payment.purposeId);
          if (
            adoption &&
            adoption.status === "PENDING" &&
            adoption.paymentId === null
          ) {
            hexAdoptions.set(adoption.id, {
              ...adoption,
              status: "CANCELLED",
            });
          }
        }
      };
      if (payment.status === "CANCELLED") {
        cancelPendingAdoption();
        return "already_cancelled";
      }
      payments.set(paymentId, { ...payment, status: "CANCELLED" });
      cancelPendingAdoption();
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
        createdAt: clock(),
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
        createdAt: existing?.createdAt ?? clock(),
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
        creatorId: bounty.creatorId,
        endDate: new Date(bounty.endDate.getTime()),
        ...(typeof bounty.taxRateApplied === "number"
          ? { taxRateApplied: bounty.taxRateApplied }
          : {}),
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

  const adoptionsPort: AdoptionStorePort = {
    async getTreeAdoption(adoptionId) {
      const adoption = treeAdoptions.get(adoptionId);
      if (!adoption) {
        return null;
      }
      return {
        id: adoption.id,
        adopterUserId: adoption.adopterUserId,
        treeId: adoption.treeId,
        amountPi: adoption.amountPi,
        status: adoption.status,
        paymentId: adoption.paymentId,
        tree: adoption.tree
          ? {
              id: adoption.tree.id,
              planterId: adoption.tree.planterId,
              status: adoption.tree.status,
              isAuthentic: adoption.tree.isAuthentic,
              archivedAt: adoption.tree.archivedAt
                ? new Date(adoption.tree.archivedAt.getTime())
                : null,
              milestones: adoption.tree.milestones.map((milestone) => ({
                ...milestone,
              })),
            }
          : null,
      };
    },
    async getHexAdoption(adoptionId) {
      const adoption = hexAdoptions.get(adoptionId);
      if (!adoption) {
        return null;
      }
      return {
        id: adoption.id,
        adopterUserId: adoption.adopterUserId,
        h3Res8: adoption.h3Res8,
        amountPi: adoption.amountPi,
        status: adoption.status,
        paymentId: adoption.paymentId,
      };
    },
    async claimAdoptionBonus(
      rewardId,
      callerId,
      now,
    ): Promise<AdoptionBonusClaimDecision> {
      const reward = adoptionRewards.get(rewardId);
      if (!reward) {
        return {
          action: "reject",
          code: "not_found",
          status: 404,
          message: "Reward not found",
        };
      }
      if (reward.planterUserId !== callerId) {
        return {
          action: "reject",
          code: "forbidden",
          status: 403,
          message: "You can only claim your own reward",
        };
      }
      if (reward.status === "CLAIMED") {
        return {
          action: "reject",
          code: "not_claimable",
          status: 409,
          message: "Reward has already been claimed",
        };
      }
      if (reward.status !== "CLAIMABLE") {
        return {
          action: "reject",
          code: "not_claimable",
          status: 409,
          message: "Reward is not claimable",
        };
      }
      const amount = floorToStroops(reward.amountPi);
      if (!Number.isFinite(amount) || amount <= 0) {
        return {
          action: "reject",
          code: "no_reward",
          status: 409,
          message: "Claimable reward amount is zero",
        };
      }
      adoptionRewards.set(rewardId, {
        ...reward,
        status: "CLAIMED",
        claimedAt: new Date(now.getTime()),
      });
      return {
        action: "claim",
        amount,
        uid: users.get(callerId)?.uid ?? "",
      };
    },
    async rollbackAdoptionBonusClaim(input) {
      const activePayment = [...payments.values()].find(
        (payment) =>
          payment.type === "ADOPTION_BONUS" &&
          payment.purposeId === input.rewardId &&
          payment.status !== "CANCELLED",
      );
      if (activePayment) {
        return { rolledBack: false };
      }
      const reward = adoptionRewards.get(input.rewardId);
      if (
        !reward ||
        reward.status !== "CLAIMED" ||
        reward.planterUserId !== input.callerId ||
        !withinStroopTolerance(reward.amountPi, input.amount, amountTolerance)
      ) {
        return { rolledBack: false };
      }
      adoptionRewards.set(input.rewardId, {
        ...reward,
        status: "CLAIMABLE",
        claimedAt: null,
      });
      return { rolledBack: true };
    },
    async restoreAdoptionBonusClaim(rewardId) {
      const activePayment = [...payments.values()].some(
        (payment) =>
          payment.type === "ADOPTION_BONUS" &&
          payment.purposeId === rewardId &&
          payment.status !== "CANCELLED",
      );
      if (activePayment) {
        return { restored: false };
      }
      const reward = adoptionRewards.get(rewardId);
      if (!reward || reward.status !== "CLAIMED") {
        return { restored: false };
      }
      adoptionRewards.set(rewardId, {
        ...reward,
        status: "CLAIMABLE",
        claimedAt: null,
      });
      return { restored: true };
    },
  };

  return { payments: paymentPort, bounties: bountyPort, adoptions: adoptionsPort };
}
