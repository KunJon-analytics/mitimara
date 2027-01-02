import type { PiTransactionType } from "@/generated/prisma/enums";
import type { Caller } from "@/lib/auth/core";
import type {
  LocalBountyMode,
  SurvivalTrancheStage,
} from "@/lib/local-bounty/utils";
import type { UserNotifyEventData } from "@/lib/notifications/triggers";

export type U2APaymentType =
  | "DONATE"
  | "SUBSCRIBE"
  | "LOCAL_BOUNTY"
  | "ADOPT_TREE"
  | "ADOPT_HEX";

export const U2A_PAYMENT_TYPES = [
  "DONATE",
  "SUBSCRIBE",
  "LOCAL_BOUNTY",
  "ADOPT_TREE",
  "ADOPT_HEX",
] as const satisfies readonly U2APaymentType[];

export type A2UPaymentType =
  | "CLAIM_REWARD"
  | "POINTS_EXCHANGE"
  | "EPOCH_PAYOUT"
  | "ADOPTION_BONUS";

export type PaymentType = U2APaymentType | A2UPaymentType;

export type PaymentStatus = "INITIALIZED" | "COMPLETED" | "CANCELLED";

export type ExchangeStatus =
  | "INITIATED"
  | "VERIFIED"
  | "PAYMENT_CREATED"
  | "DENIED";

export type PaymentCaller = Readonly<Pick<Caller, "id" | "uid">>;

export type PiPaymentSnapshot = Readonly<{
  paymentId: string;
  uid: string;
  amount: number;
  direction: "user_to_app" | "app_to_user";
  type: string;
  purposeId: string;
  toAddress: string;
  status: Readonly<{
    developerApproved: boolean;
    transactionVerified: boolean;
    developerCompleted: boolean;
    cancelled: boolean;
    userCancelled: boolean;
  }>;
  transaction: Readonly<{
    txid: string;
    verified: boolean;
    txUrl: string;
  }> | null;
}>;

export type HorizonOperation = Readonly<{
  type: string;
  assetType: string;
  to: string;
  amount: string;
}>;

export type HorizonTransaction = Readonly<{
  hash: string;
  successful: boolean;
  memoType: string;
  memo: string;
  operations: readonly HorizonOperation[];
}>;

export type StoredPayment = Readonly<{
  paymentId: string;
  amount: number;
  type: string;
  purposeId: string;
  status: PaymentStatus;
  txId: string | null;
  isRefunded: boolean;
  createdAt?: Date;
}>;

export type LocalBountyDepositState = Readonly<{
  id: string;
  totalBounty: number;
  paymentId: string | null;
  creatorId: string;
  endDate?: Date;
}>;

export type DepositBountyRecord = Readonly<{
  id: string;
  title: string;
  totalBounty: number;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  location: string | null;
  paymentId: string | null;
  creatorId?: string;
  endDate?: Date;
  taxRateApplied?: number;
}>;

export type BountyClaimSnapshot = Readonly<{
  reward: null | Readonly<{
    id: string;
    userId: string;
    uid: string;
    isClaimed: boolean;
    treesPlanted: number;
    treesVerified: number;
    bounty: Readonly<{
      id: string;
      totalBounty: number;
      bountyClaimed: number;
      paymentId: string | null;
      mode?: LocalBountyMode;
      endDate: Date;
      pendingStageTrees?: number;
      unclaimed: readonly Readonly<{
        treesPlanted: number;
        treesVerified: number;
      }>[];
    }>;
  }>;
}>;

export type BountyClaimDecision =
  | {
      readonly action: "claim";
      readonly amount: number;
      readonly uid: string;
    }
  | {
      readonly action: "reject";
      readonly code: "not_found" | "forbidden" | "not_claimable" | "no_reward";
      readonly status: 403 | 404 | 409;
      readonly message: string;
    };

export type SurvivalTrancheClaimSnapshot = Readonly<{
  reward: null | Readonly<{
    id: string;
    userId: string;
    uid: string;
    stage: SurvivalTrancheStage;
    isClaimed: boolean;
    treesPlanted: number;
    treesVerified: number;
    claimedAmount: number | null;
    bounty: Readonly<{
      id: string;
      totalBounty: number;
      bountyClaimed: number;
      paymentId: string | null;
      mode: LocalBountyMode;
      endDate: Date;
      pendingStageTrees?: number;
      survival90SweptAt: Date | null;
      survival365SweptAt: Date | null;
      taxRateApplied?: number;
      stageRewards: readonly Readonly<{
        userId: string;
        treesPlanted: number;
        treesVerified: number;
        isClaimed: boolean;
        claimedAmount: number | null;
      }>[];
    }>;
  }>;
}>;

export type SurvivalTrancheClaimDecision =
  | {
      readonly action: "claim";
      readonly amount: number;
      readonly uid: string;
    }
  | {
      readonly action: "reject";
      readonly code: "not_found" | "forbidden" | "not_claimable" | "no_reward";
      readonly status: 403 | 404 | 409;
      readonly message: string;
    };

export type ExchangeReserveSnapshot = Readonly<{
  user: null | Readonly<{
    points: number;
    createdAt: Date;
    lastExchangeAt: Date | null;
    eligibleAuthTrees: number;
  }>;
  pendingExchangeCount: number;
  potBalance: number;
  totalUserPoints: number;
}>;

export type ExchangeReserveDecision =
  | {
      readonly action: "reserve";
      readonly amount: number;
      readonly pointsTraded: number;
      readonly lastExchange: Date;
      readonly type: "PLANTER_VERIFIER";
    }
  | {
      readonly action: "reject";
      readonly code:
        | "not_found"
        | "insufficient_points"
        | "pending_exchange"
        | "cooldown"
        | "no_eligible_trees"
        | "invalid_amount"
        | "exchange_sunset";
      readonly status: 400 | 404 | 409 | 410;
      readonly message: string;
    };

export type ExchangeSettleSnapshot = Readonly<{
  exchange: null | Readonly<{
    id: string;
    status: ExchangeStatus;
    amount: number;
    pointsTraded: number;
    userId: string;
    userPoints: number;
    potBalance: number;
    uid: string;
    username: string;
  }>;
}>;

export type ExchangeSettleDecision =
  | {
      readonly action: "debit";
      readonly id: string;
      readonly amount: number;
      readonly pointsTraded: number;
      readonly userId: string;
      readonly uid: string;
      readonly username: string;
    }
  | {
      readonly action: "deny";
      readonly id: string;
      readonly reason: "insufficient_points" | "insufficient_pot";
    }
  | { readonly action: "ignore" };

export type AdoptionLifecycleStatus = "PENDING" | "ACTIVE" | "CANCELLED";

export type TreeAdoptionDepositState = Readonly<{
  id: string;
  adopterUserId: string;
  treeId: string;
  amountPi: number;
  status: AdoptionLifecycleStatus;
  paymentId: string | null;
  tree: Readonly<{
    id: string;
    planterId: string;
    status: string;
    isAuthentic: boolean;
    archivedAt: Date | null;
    milestones: readonly Readonly<{ stage: string; status: string }>[];
  }> | null;
}>;

export type HexAdoptionDepositState = Readonly<{
  id: string;
  adopterUserId: string;
  h3Res8: string;
  amountPi: number;
  status: AdoptionLifecycleStatus;
  paymentId: string | null;
}>;

export type AdoptionBonusClaimDecision =
  | Readonly<{ action: "claim"; amount: number; uid: string }>
  | Readonly<{
      action: "reject";
      code: "not_found" | "forbidden" | "not_claimable" | "no_reward";
      status: 403 | 404 | 409;
      message: string;
    }>;

export type AdoptionBonusClaimRollbackInput = Readonly<{
  rewardId: string;
  callerId: string;
  amount: number;
}>;

export type PayoutRequest = Readonly<{
  amount: number;
  memo: string;
  purpose: string;
  uid: string;
  type: A2UPaymentType;
}>;

export type PaymentEvent =
  | Readonly<{
      id: string;
      name: "payments/payment-completed";
      data: Readonly<{ paymentId: string }>;
    }>
  | Readonly<{
      id: string;
      name: "payments/app-to-user";
      data: Readonly<{
        amount: number;
        memo: string;
        purpose: string;
        uid: string;
        type: PiTransactionType;
      }>;
    }>
  | Readonly<{
      id: string;
      name: "payments/bounty-deposited";
      data: Readonly<{ localHuntId: string; paymentId: string }>;
    }>
  | Readonly<{
      id: string;
      name: "pots/balance-updated";
      data: Readonly<{ amount: number; paymentId?: string }>;
    }>
  | Readonly<{
      id: string;
      name: "points/exchange.added";
      data: Readonly<{ id: string }>;
    }>
  | Readonly<{
      id: string;
      name: "notifications/user.notify";
      data: UserNotifyEventData;
    }>
  | Readonly<{
      id: string;
      name: "notifications/telegram.post";
      data: Readonly<{
        message: string;
        type: "BUG_REPORT" | "DEV_MODE" | "BROADCAST" | "ANNOUNCEMENT";
      }>;
    }>
  | Readonly<{
      id: string;
      name: "h3/cell-stats.refresh";
      data: Readonly<{
        cells: readonly { h3Index: string; resolution: 6 | 7 | 8 | 9 }[];
      }>;
    }>;
