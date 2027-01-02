import {
  localBountyLogicConfig,
  subscriptionConfig,
} from "@/config/rules";
import type {
  LocalBountyMode,
  SurvivalTrancheStage,
} from "@/lib/local-bounty/utils";

import { AMOUNT_TOLERANCE } from "../rules";
import type {
  ExchangeStatus,
  PaymentStores,
  StoredPayment,
} from "../types";
import { DEFAULT_TREE_REWARD_POT_NAME } from "./fakes";

export type InMemoryUser = {
  id: string;
  uid: string;
  username: string;
  points: number;
  createdAt: Date;
  lastExchangeAt: Date | null;
  eligibleAuthTrees: number;
  supporterUntil?: Date | null;
  freeAiRecsRemaining?: number;
};

export type InMemoryBounty = {
  id: string;
  title: string;
  totalBounty: number;
  bountyClaimed: number;
  paymentId: string | null;
  creatorId: string;
  endDate: Date;
  centerLatitude: number;
  centerLongitude: number;
  radius: number;
  location: string | null;
  mode?: LocalBountyMode;
  pendingStageTrees?: Partial<Record<SurvivalTrancheStage, number>>;
  survival90SweptAt?: Date | null;
  survival365SweptAt?: Date | null;
  taxRateApplied?: number;
  sweepEmptyTranchesToGlobal?: boolean;
  rolloverCycle?: number;
  maxRolloverCycles?: number;
  rolledFromBountyId?: string | null;
  rolledFromStage?: SurvivalTrancheStage | null;
};

export type InMemoryClaim = {
  id: string;
  localBountyId: string;
  userId: string;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount?: number | null;
  updatedAt?: Date;
};

export type InMemoryTrancheReward = {
  id: string;
  localBountyId: string;
  userId: string;
  stage: SurvivalTrancheStage;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount: number | null;
  updatedAt?: Date;
};

export type InMemoryExchange = {
  id: string;
  userId: string;
  amount: number;
  pointsTraded: number;
  status: ExchangeStatus;
  lastExchange: Date;
  type: "PLANTER_VERIFIER";
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryPot = {
  name: string;
  balance: number;
};

export type InMemoryAdoptionTree = {
  id: string;
  planterId: string;
  status: string;
  isAuthentic: boolean;
  archivedAt: Date | null;
  milestones: readonly { stage: string; status: string }[];
};

export type InMemoryTreeAdoption = {
  id: string;
  paymentId: string | null;
  status: "PENDING" | "ACTIVE" | "CANCELLED";
  adopterUserId: string;
  treeId: string;
  amountPi: number;
  potSharePi: number;
  escrowSharePi: number;
  dedication: string | null;
  createdAt: Date;
  activatedAt: Date | null;
  tree: InMemoryAdoptionTree;
};

export type InMemoryHexAdoption = {
  id: string;
  paymentId: string | null;
  status: "PENDING" | "ACTIVE" | "CANCELLED";
  adopterUserId: string;
  h3Res8: string;
  amountPi: number;
  dedication: string | null;
  badgeActive: boolean;
  createdAt: Date;
  activatedAt: Date | null;
};

export type InMemoryAdoptionReward = {
  id: string;
  adoptionId: string;
  treeId: string;
  planterUserId: string;
  stage: "SURVIVAL_90D" | "SURVIVAL_365D";
  amountPi: number;
  status: "LOCKED" | "CLAIMABLE" | "CLAIMED" | "SWEPT_TO_POTS";
  unlockedAt: Date | null;
  claimedAt: Date | null;
  sweptAt: Date | null;
  createdAt: Date;
};

export type InMemoryPaymentStoreSeed = {
  payments?: readonly StoredPayment[];
  bounties?: readonly InMemoryBounty[];
  claims?: readonly InMemoryClaim[];
  trancheRewards?: readonly InMemoryTrancheReward[];
  exchanges?: readonly InMemoryExchange[];
  users?: readonly InMemoryUser[];
  pots?: readonly InMemoryPot[];
  treeAdoptions?: readonly InMemoryTreeAdoption[];
  hexAdoptions?: readonly InMemoryHexAdoption[];
  adoptionRewards?: readonly InMemoryAdoptionReward[];
};

export type InMemoryPaymentStoresOptions = {
  subscriptionPoints?: number;
  minCreatorPoints?: number;
  localBountyTax?: number;
  treeRewardPotName?: string;
  amountTolerance?: number;
  now?: () => Date;
};

export type InMemoryPaymentStoresSnapshot = {
  payments: StoredPayment[];
  bounties: InMemoryBounty[];
  claims: InMemoryClaim[];
  trancheRewards: InMemoryTrancheReward[];
  exchanges: InMemoryExchange[];
  users: InMemoryUser[];
  pots: InMemoryPot[];
  treeAdoptions: InMemoryTreeAdoption[];
  hexAdoptions: InMemoryHexAdoption[];
  adoptionRewards: InMemoryAdoptionReward[];
};

export type InMemoryPaymentStores = {
  payments: Map<string, StoredPayment>;
  bounties: Map<string, InMemoryBounty>;
  claims: Map<string, InMemoryClaim>;
  trancheRewards: Map<string, InMemoryTrancheReward>;
  exchanges: Map<string, InMemoryExchange>;
  users: Map<string, InMemoryUser>;
  pots: Map<string, InMemoryPot>;
  treeAdoptions: Map<string, InMemoryTreeAdoption>;
  hexAdoptions: Map<string, InMemoryHexAdoption>;
  adoptionRewards: Map<string, InMemoryAdoptionReward>;
  ports: PaymentStores;
  stats: {
    p2034Injected: number;
    p2034Retries: number;
  };
  failNextWithP2034(count?: number): void;
  snapshot(): InMemoryPaymentStoresSnapshot;
  setPotBalance(balance: number): void;
};

export type InMemoryStoreState = {
  subscriptionPoints: number;
  minCreatorPoints: number;
  localBountyTax: number;
  treeRewardPotName: string;
  amountTolerance: number;
  clock: () => Date;
  payments: Map<string, StoredPayment>;
  bounties: Map<string, InMemoryBounty>;
  claims: Map<string, InMemoryClaim>;
  trancheRewards: Map<string, InMemoryTrancheReward>;
  exchanges: Map<string, InMemoryExchange>;
  users: Map<string, InMemoryUser>;
  pots: Map<string, InMemoryPot>;
  treeAdoptions: Map<string, InMemoryTreeAdoption>;
  hexAdoptions: Map<string, InMemoryHexAdoption>;
  adoptionRewards: Map<string, InMemoryAdoptionReward>;
  stats: { p2034Injected: number; p2034Retries: number };
  pendingP2034: number;
  exchangeSequence: number;
};

export function cloneStoredPayment(payment: StoredPayment): StoredPayment {
  return {
    ...payment,
    ...(payment.createdAt
      ? { createdAt: new Date(payment.createdAt.getTime()) }
      : {}),
  };
}

export function cloneUser(user: InMemoryUser): InMemoryUser {
  return {
    ...user,
    createdAt: new Date(user.createdAt.getTime()),
    lastExchangeAt: user.lastExchangeAt
      ? new Date(user.lastExchangeAt.getTime())
      : null,
    supporterUntil: user.supporterUntil
      ? new Date(user.supporterUntil.getTime())
      : (user.supporterUntil ?? null),
  };
}

export function cloneBounty(bounty: InMemoryBounty): InMemoryBounty {
  return {
    ...bounty,
    ...(bounty.pendingStageTrees
      ? { pendingStageTrees: { ...bounty.pendingStageTrees } }
      : {}),
    endDate: new Date(bounty.endDate.getTime()),
    survival90SweptAt: bounty.survival90SweptAt
      ? new Date(bounty.survival90SweptAt.getTime())
      : (bounty.survival90SweptAt ?? null),
    survival365SweptAt: bounty.survival365SweptAt
      ? new Date(bounty.survival365SweptAt.getTime())
      : (bounty.survival365SweptAt ?? null),
  };
}

export function cloneClaim(claim: InMemoryClaim): InMemoryClaim {
  return {
    ...claim,
    updatedAt: claim.updatedAt ? new Date(claim.updatedAt.getTime()) : undefined,
  };
}

export function cloneTrancheReward(
  reward: InMemoryTrancheReward,
): InMemoryTrancheReward {
  return {
    ...reward,
    updatedAt: reward.updatedAt
      ? new Date(reward.updatedAt.getTime())
      : undefined,
  };
}

export function cloneExchange(exchange: InMemoryExchange): InMemoryExchange {
  return {
    ...exchange,
    lastExchange: new Date(exchange.lastExchange.getTime()),
    createdAt: new Date(exchange.createdAt.getTime()),
    updatedAt: new Date(exchange.updatedAt.getTime()),
  };
}

export function cloneTreeAdoption(
  adoption: InMemoryTreeAdoption,
): InMemoryTreeAdoption {
  return {
    ...adoption,
    createdAt: new Date(adoption.createdAt.getTime()),
    activatedAt: adoption.activatedAt
      ? new Date(adoption.activatedAt.getTime())
      : null,
    tree: {
      ...adoption.tree,
      archivedAt: adoption.tree.archivedAt
        ? new Date(adoption.tree.archivedAt.getTime())
        : null,
      milestones: adoption.tree.milestones.map((milestone) => ({
        ...milestone,
      })),
    },
  };
}

export function cloneHexAdoption(
  adoption: InMemoryHexAdoption,
): InMemoryHexAdoption {
  return {
    ...adoption,
    createdAt: new Date(adoption.createdAt.getTime()),
    activatedAt: adoption.activatedAt
      ? new Date(adoption.activatedAt.getTime())
      : null,
  };
}

export function cloneAdoptionReward(
  reward: InMemoryAdoptionReward,
): InMemoryAdoptionReward {
  return {
    ...reward,
    createdAt: new Date(reward.createdAt.getTime()),
    unlockedAt: reward.unlockedAt
      ? new Date(reward.unlockedAt.getTime())
      : null,
    claimedAt: reward.claimedAt ? new Date(reward.claimedAt.getTime()) : null,
    sweptAt: reward.sweptAt ? new Date(reward.sweptAt.getTime()) : null,
  };
}

export function createInMemoryStoreState(
  seed: InMemoryPaymentStoreSeed = {},
  options: InMemoryPaymentStoresOptions = {},
): InMemoryStoreState {
  const subscriptionPoints =
    options.subscriptionPoints ?? subscriptionConfig.userPointsPerPi;
  const minCreatorPoints =
    options.minCreatorPoints ?? localBountyLogicConfig.minCreatorPoints;
  const localBountyTax =
    options.localBountyTax ?? localBountyLogicConfig.tax;
  const treeRewardPotName =
    options.treeRewardPotName ?? DEFAULT_TREE_REWARD_POT_NAME;
  const amountTolerance = options.amountTolerance ?? AMOUNT_TOLERANCE;
  const clock = options.now ?? (() => new Date());

  const payments = new Map<string, StoredPayment>();
  const bounties = new Map<string, InMemoryBounty>();
  const claims = new Map<string, InMemoryClaim>();
  const trancheRewards = new Map<string, InMemoryTrancheReward>();
  const exchanges = new Map<string, InMemoryExchange>();
  const users = new Map<string, InMemoryUser>();
  const pots = new Map<string, InMemoryPot>();
  const treeAdoptions = new Map<string, InMemoryTreeAdoption>();
  const hexAdoptions = new Map<string, InMemoryHexAdoption>();
  const adoptionRewards = new Map<string, InMemoryAdoptionReward>();

  for (const payment of seed.payments ?? []) {
    payments.set(payment.paymentId, cloneStoredPayment(payment));
  }
  for (const bounty of seed.bounties ?? []) {
    bounties.set(bounty.id, cloneBounty(bounty));
  }
  for (const claim of seed.claims ?? []) {
    claims.set(claim.id, cloneClaim(claim));
  }
  for (const reward of seed.trancheRewards ?? []) {
    trancheRewards.set(reward.id, cloneTrancheReward(reward));
  }
  for (const exchange of seed.exchanges ?? []) {
    exchanges.set(exchange.id, cloneExchange(exchange));
  }
  for (const user of seed.users ?? []) {
    users.set(user.id, cloneUser(user));
  }
  for (const pot of seed.pots ?? []) {
    pots.set(pot.name, { ...pot });
  }
  if (!pots.has(treeRewardPotName)) {
    pots.set(treeRewardPotName, { name: treeRewardPotName, balance: 0 });
  }
  for (const adoption of seed.treeAdoptions ?? []) {
    treeAdoptions.set(adoption.id, cloneTreeAdoption(adoption));
  }
  for (const adoption of seed.hexAdoptions ?? []) {
    hexAdoptions.set(adoption.id, cloneHexAdoption(adoption));
  }
  for (const reward of seed.adoptionRewards ?? []) {
    adoptionRewards.set(reward.id, cloneAdoptionReward(reward));
  }

  return {
    subscriptionPoints,
    minCreatorPoints,
    localBountyTax,
    treeRewardPotName,
    amountTolerance,
    clock,
    payments,
    bounties,
    claims,
    trancheRewards,
    exchanges,
    users,
    pots,
    treeAdoptions,
    hexAdoptions,
    adoptionRewards,
    stats: { p2034Injected: 0, p2034Retries: 0 },
    pendingP2034: 0,
    exchangeSequence: 0,
  };
}
