import { localBountyLogicConfig } from "@/config/rules";
import { clampBountyClaimedAfterReversal } from "@/lib/payments/rules";

import {
  EPOCH_POOL_POT_NAME,
  createEpochService,
  piToStroopInteger,
  planDueEpochClose,
  stroopIntegerToPi,
} from "./core";
import { buildCurrentEpochRuleSnapshot } from "./rules";
import {
  EPOCH_POOLS,
  type EpochClaimDecision,
  type EpochClaimSnapshot,
  type EpochClaimNotice,
  type EpochCloseDueResult,
  type EpochEvent,
  type EpochEventPort,
  type EpochExpiryResult,
  type EpochPayoutStatus,
  type EpochPool,
  type EpochReconcileResult,
  type EpochService,
  type EpochShareSource,
  type EpochShareStatus,
  type EpochStatus,
  type EpochStepPort,
  type EpochStore,
  type EpochWorkers,
} from "./types";
import { createEpochWorkers } from "./workers";

function cloneDate(value: Date): Date {
  return new Date(value.getTime());
}

function cloneSnapshotJson(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "object") {
    return JSON.parse(JSON.stringify(value)) as unknown;
  }
  return value;
}

export type InMemoryEpoch = {
  id: string;
  epochNumber: number;
  status: EpochStatus;
  startsAt: Date;
  endsAt: Date;
  workBudgetPi: number;
  policingBudgetPi: number;
  referralBudgetPi: number;
  workCapPerSharePi: number | null;
  policingCapPerSharePi: number | null;
  referralCapPerSharePi: number | null;
  minPotPi: number | null;
  potReleaseFraction: number | null;
  concentrationCap: number | null;
  concentrationMinEarners: number | null;
  minClaimPi: number | null;
  claimExpiryDays: number | null;
  epochDurationDays: number | null;
  workWeightsJson: unknown;
  settledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryEpochShare = {
  id: string;
  epochId: string;
  userId: string;
  pool: EpochPool;
  sourceType: EpochShareSource;
  sourceId: string;
  shares: number;
  status: EpochShareStatus;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryEpochPayoutClaim = {
  id: string;
  epochId: string;
  userId: string;
  pool: EpochPool;
  shares: number;
  amountPi: number;
  status: EpochPayoutStatus;
  expiresAt: Date;
  claimedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type InMemoryEpochPot = {
  name: string;
  balance: number;
};

export type InMemoryEpochBounty = {
  id: string;
  totalBounty: number;
  bountyClaimed: number;
  paymentId: string | null;
  taxRateApplied?: number;
};

export type InMemoryEpochBountyTranche = {
  id: string;
  localBountyId: string;
  isClaimed: boolean;
  claimedAmount: number | null;
  updatedAt: Date;
};

export type InMemoryEpochBountyQuickClaim = {
  id: string;
  localBountyId: string;
  isClaimed: boolean;
  claimedAmount: number | null;
  updatedAt: Date;
};

export type InMemoryEpochBountySeed = {
  id: string;
  totalBounty: number;
  bountyClaimed?: number;
  paymentId?: string | null;
  taxRateApplied?: number;
};

export type InMemoryEpochBountyTrancheSeed = {
  id: string;
  localBountyId: string;
  isClaimed?: boolean;
  claimedAmount?: number | null;
  updatedAt?: Date;
};

export type InMemoryEpochBountyQuickClaimSeed = {
  id: string;
  localBountyId: string;
  isClaimed?: boolean;
  claimedAmount?: number | null;
  updatedAt?: Date;
};

export type InMemoryEpochPaymentStatus =
  | "INITIALIZED"
  | "COMPLETED"
  | "CANCELLED";

export type InMemoryEpochPayment = {
  id: string;
  type: string;
  purposeId: string;
  status: InMemoryEpochPaymentStatus;
  updatedAt: Date;
};

export type InMemoryEpochPaymentSeed = {
  id?: string;
  type?: string;
  purposeId: string;
  status?: InMemoryEpochPaymentStatus;
  updatedAt?: Date;
};

export type InMemoryEpochSeed = {
  id: string;
  epochNumber: number;
  status?: EpochStatus;
  startsAt: Date;
  endsAt: Date;
  workBudgetPi?: number;
  policingBudgetPi?: number;
  referralBudgetPi?: number;
  workCapPerSharePi?: number | null;
  policingCapPerSharePi?: number | null;
  referralCapPerSharePi?: number | null;
  minPotPi?: number | null;
  potReleaseFraction?: number | null;
  concentrationCap?: number | null;
  concentrationMinEarners?: number | null;
  minClaimPi?: number | null;
  claimExpiryDays?: number | null;
  epochDurationDays?: number | null;
  workWeightsJson?: unknown;
  settledAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
};

export type InMemoryEpochShareSeed = {
  id?: string;
  epochId: string;
  userId: string;
  pool: EpochPool;
  sourceType?: EpochShareSource;
  sourceId?: string;
  shares: number;
  status?: EpochShareStatus;
  createdAt?: Date;
  updatedAt?: Date;
};

export type InMemoryEpochPayoutClaimSeed = {
  id?: string;
  epochId: string;
  userId: string;
  pool: EpochPool;
  shares?: number;
  amountPi: number;
  status?: EpochPayoutStatus;
  expiresAt: Date;
  claimedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
};

export type InMemoryEpochStoreSeed = {
  epochs?: readonly InMemoryEpochSeed[];
  shares?: readonly InMemoryEpochShareSeed[];
  claims?: readonly InMemoryEpochPayoutClaimSeed[];
  pots?: Partial<Record<EpochPool, number>>;
  payments?: readonly InMemoryEpochPaymentSeed[];
  bounties?: readonly InMemoryEpochBountySeed[];
  bountyTranches?: readonly InMemoryEpochBountyTrancheSeed[];
  bountyQuickClaims?: readonly InMemoryEpochBountyQuickClaimSeed[];
};

export type InMemoryEpochStoreOptions = {
  now?: () => Date;
};

export type InMemoryEpochStoreSnapshot = {
  epochs: InMemoryEpoch[];
  shares: InMemoryEpochShare[];
  claims: InMemoryEpochPayoutClaim[];
  pots: InMemoryEpochPot[];
  payments: InMemoryEpochPayment[];
  bounties: InMemoryEpochBounty[];
  bountyTranches: InMemoryEpochBountyTranche[];
  bountyQuickClaims: InMemoryEpochBountyQuickClaim[];
};

export type InMemoryEpochStore = EpochStore & {
  epochs: Map<string, InMemoryEpoch>;
  shares: Map<string, InMemoryEpochShare>;
  claims: Map<string, InMemoryEpochPayoutClaim>;
  pots: Map<string, InMemoryEpochPot>;
  payments: Map<string, InMemoryEpochPayment>;
  bounties: Map<string, InMemoryEpochBounty>;
  bountyTranches: Map<string, InMemoryEpochBountyTranche>;
  bountyQuickClaims: Map<string, InMemoryEpochBountyQuickClaim>;
  getEpochByNumber(epochNumber: number): InMemoryEpoch | undefined;
  getClaim(claimId: string): InMemoryEpochPayoutClaim | undefined;
  getPotBalance(pool: EpochPool): number;
  setPotBalance(pool: EpochPool, balance: number): void;
  listEpochs(): InMemoryEpoch[];
  listShares(): InMemoryEpochShare[];
  listClaims(): InMemoryEpochPayoutClaim[];
  listPayments(): InMemoryEpochPayment[];
  listBounties(): InMemoryEpochBounty[];
  listBountyTranches(): InMemoryEpochBountyTranche[];
  listBountyQuickClaims(): InMemoryEpochBountyQuickClaim[];
  snapshot(): InMemoryEpochStoreSnapshot;
};

function cloneEpoch(epoch: InMemoryEpoch): InMemoryEpoch {
  return {
    ...epoch,
    startsAt: cloneDate(epoch.startsAt),
    endsAt: cloneDate(epoch.endsAt),
    workWeightsJson: cloneSnapshotJson(epoch.workWeightsJson),
    settledAt: epoch.settledAt ? cloneDate(epoch.settledAt) : null,
    createdAt: cloneDate(epoch.createdAt),
    updatedAt: cloneDate(epoch.updatedAt),
  };
}

function cloneShare(share: InMemoryEpochShare): InMemoryEpochShare {
  return {
    ...share,
    createdAt: cloneDate(share.createdAt),
    updatedAt: cloneDate(share.updatedAt),
  };
}

function cloneClaim(claim: InMemoryEpochPayoutClaim): InMemoryEpochPayoutClaim {
  return {
    ...claim,
    expiresAt: cloneDate(claim.expiresAt),
    claimedAt: claim.claimedAt ? cloneDate(claim.claimedAt) : null,
    createdAt: cloneDate(claim.createdAt),
    updatedAt: cloneDate(claim.updatedAt),
  };
}

function clonePayment(
  payment: InMemoryEpochPayment,
): InMemoryEpochPayment {
  return {
    ...payment,
    updatedAt: cloneDate(payment.updatedAt),
  };
}

function cloneBounty(bounty: InMemoryEpochBounty): InMemoryEpochBounty {
  return { ...bounty };
}

function cloneBountyTranche(
  reward: InMemoryEpochBountyTranche,
): InMemoryEpochBountyTranche {
  return { ...reward, updatedAt: cloneDate(reward.updatedAt) };
}

function cloneBountyQuickClaim(
  claim: InMemoryEpochBountyQuickClaim,
): InMemoryEpochBountyQuickClaim {
  return { ...claim, updatedAt: cloneDate(claim.updatedAt) };
}

type EpochStoreState = {
  epochs: Map<string, InMemoryEpoch>;
  shares: Map<string, InMemoryEpochShare>;
  claims: Map<string, InMemoryEpochPayoutClaim>;
  pots: Map<string, InMemoryEpochPot>;
  payments: Map<string, InMemoryEpochPayment>;
  bounties: Map<string, InMemoryEpochBounty>;
  bountyTranches: Map<string, InMemoryEpochBountyTranche>;
  bountyQuickClaims: Map<string, InMemoryEpochBountyQuickClaim>;
};

function cloneState(state: EpochStoreState): EpochStoreState {
  return {
    epochs: new Map(
      Array.from(state.epochs, ([id, epoch]) => [id, cloneEpoch(epoch)]),
    ),
    shares: new Map(
      Array.from(state.shares, ([id, share]) => [id, cloneShare(share)]),
    ),
    claims: new Map(
      Array.from(state.claims, ([id, claim]) => [id, cloneClaim(claim)]),
    ),
    pots: new Map(
      Array.from(state.pots, ([name, pot]) => [name, { ...pot }]),
    ),
    payments: new Map(
      Array.from(state.payments, ([id, payment]) => [
        id,
        clonePayment(payment),
      ]),
    ),
    bounties: new Map(
      Array.from(state.bounties, ([id, bounty]) => [id, cloneBounty(bounty)]),
    ),
    bountyTranches: new Map(
      Array.from(state.bountyTranches, ([id, reward]) => [
        id,
        cloneBountyTranche(reward),
      ]),
    ),
    bountyQuickClaims: new Map(
      Array.from(state.bountyQuickClaims, ([id, claim]) => [
        id,
        cloneBountyQuickClaim(claim),
      ]),
    ),
  };
}

function replaceMap<K, V>(target: Map<K, V>, source: Map<K, V>): void {
  target.clear();
  for (const [key, value] of source) {
    target.set(key, value);
  }
}

function shareUniqueKey(share: InMemoryEpochShare): string {
  return `${share.pool}|${share.sourceType}|${share.sourceId}|${share.userId}`;
}

function claimUniqueKey(claim: InMemoryEpochPayoutClaim): string {
  return `${claim.epochId}|${claim.userId}|${claim.pool}`;
}

function readPotBalances(state: EpochStoreState): Record<EpochPool, number> {
  return {
    WORK: state.pots.get(EPOCH_POOL_POT_NAME.WORK)?.balance ?? 0,
    POLICING: state.pots.get(EPOCH_POOL_POT_NAME.POLICING)?.balance ?? 0,
    REFERRAL: state.pots.get(EPOCH_POOL_POT_NAME.REFERRAL)?.balance ?? 0,
  };
}

function findEpochByNumberInState(
  state: EpochStoreState,
  epochNumber: number,
): InMemoryEpoch | undefined {
  for (const epoch of state.epochs.values()) {
    if (epoch.epochNumber === epochNumber) {
      return epoch;
    }
  }
  return undefined;
}

function findNonCancelledPayment(
  state: EpochStoreState,
  type: string,
  purposeId: string,
): InMemoryEpochPayment | undefined {
  for (const payment of state.payments.values()) {
    if (
      payment.type === type &&
      payment.purposeId === purposeId &&
      payment.status !== "CANCELLED"
    ) {
      return payment;
    }
  }
  return undefined;
}

function findCompletedPayment(
  state: EpochStoreState,
  type: string,
  purposeId: string,
): InMemoryEpochPayment | undefined {
  for (const payment of state.payments.values()) {
    if (
      payment.type === type &&
      payment.purposeId === purposeId &&
      payment.status === "COMPLETED"
    ) {
      return payment;
    }
  }
  return undefined;
}

function hasActivePayoutPayment(
  state: EpochStoreState,
  claimId: string,
): boolean {
  return (
    findNonCancelledPayment(state, "EPOCH_PAYOUT", claimId) !== undefined
  );
}

function buildSettledSummary(
  state: EpochStoreState,
  epoch: InMemoryEpoch,
): EpochCloseDueResult {
  const nextEpoch = findEpochByNumberInState(
    state,
    epoch.epochNumber + 1,
  );
  const claims = Array.from(state.claims.values()).filter(
    (claim) => claim.epochId === epoch.id,
  );
  const rolloversCreated = Array.from(state.shares.values()).filter(
    (share) =>
      share.sourceType === "ROLLOVER" && share.sourceId === epoch.id,
  ).length;
  const poolStroops: Record<EpochPool, number> = {
    WORK: 0,
    POLICING: 0,
    REFERRAL: 0,
  };
  for (const claim of claims) {
    poolStroops[claim.pool] += piToStroopInteger(claim.amountPi);
  }
  return {
    outcome: "settled",
    epochId: epoch.id,
    epochNumber: epoch.epochNumber,
    nextEpochId: nextEpoch?.id ?? "",
    nextEpochNumber: epoch.epochNumber + 1,
    claimsCreated: claims.length,
    rolloversCreated,
    claims: claims
      .filter((claim) => claim.status === "CLAIMABLE")
      .map((claim) => ({
        id: claim.id,
        userId: claim.userId,
        pool: claim.pool,
        amountPi: claim.amountPi,
        expiresAt: cloneDate(claim.expiresAt),
      })),
    totalAllocatedPi: {
      WORK: stroopIntegerToPi(poolStroops.WORK),
      POLICING: stroopIntegerToPi(poolStroops.POLICING),
      REFERRAL: stroopIntegerToPi(poolStroops.REFERRAL),
    },
    nextBudgets: {
      workBudgetPi: nextEpoch?.workBudgetPi ?? 0,
      policingBudgetPi: nextEpoch?.policingBudgetPi ?? 0,
      referralBudgetPi: nextEpoch?.referralBudgetPi ?? 0,
    },
  };
}

export function createInMemoryEpochStore(
  seed: InMemoryEpochStoreSeed = {},
  options: InMemoryEpochStoreOptions = {},
): InMemoryEpochStore {
  const now = options.now ?? (() => new Date());
  const state: EpochStoreState = {
    epochs: new Map(),
    shares: new Map(),
    claims: new Map(),
    pots: new Map(),
    payments: new Map(),
    bounties: new Map(),
    bountyTranches: new Map(),
    bountyQuickClaims: new Map(),
  };

  for (const pot of EPOCH_POOLS) {
    const name = EPOCH_POOL_POT_NAME[pot];
    state.pots.set(name, {
      name,
      balance: seed.pots?.[pot] ?? 0,
    });
  }

  for (const epochSeed of seed.epochs ?? []) {
    if (
      Array.from(state.epochs.values()).some(
        (epoch) => epoch.epochNumber === epochSeed.epochNumber,
      )
    ) {
      throw new Error(
        `Duplicate epochNumber ${epochSeed.epochNumber} violates @unique`,
      );
    }
    const createdAt = epochSeed.createdAt
      ? cloneDate(epochSeed.createdAt)
      : cloneDate(now());
    state.epochs.set(epochSeed.id, {
      id: epochSeed.id,
      epochNumber: epochSeed.epochNumber,
      status: epochSeed.status ?? "OPEN",
      startsAt: cloneDate(epochSeed.startsAt),
      endsAt: cloneDate(epochSeed.endsAt),
      workBudgetPi: epochSeed.workBudgetPi ?? 0,
      policingBudgetPi: epochSeed.policingBudgetPi ?? 0,
      referralBudgetPi: epochSeed.referralBudgetPi ?? 0,
      workCapPerSharePi: epochSeed.workCapPerSharePi ?? null,
      policingCapPerSharePi: epochSeed.policingCapPerSharePi ?? null,
      referralCapPerSharePi: epochSeed.referralCapPerSharePi ?? null,
      minPotPi: epochSeed.minPotPi ?? null,
      potReleaseFraction: epochSeed.potReleaseFraction ?? null,
      concentrationCap: epochSeed.concentrationCap ?? null,
      concentrationMinEarners: epochSeed.concentrationMinEarners ?? null,
      minClaimPi: epochSeed.minClaimPi ?? null,
      claimExpiryDays: epochSeed.claimExpiryDays ?? null,
      epochDurationDays: epochSeed.epochDurationDays ?? null,
      workWeightsJson: cloneSnapshotJson(epochSeed.workWeightsJson),
      settledAt: epochSeed.settledAt ? cloneDate(epochSeed.settledAt) : null,
      createdAt,
      updatedAt: epochSeed.updatedAt
        ? cloneDate(epochSeed.updatedAt)
        : cloneDate(createdAt),
    });
  }

  (seed.shares ?? []).forEach((shareSeed, index) => {
    const createdAt = shareSeed.createdAt
      ? cloneDate(shareSeed.createdAt)
      : cloneDate(now());
    let id = shareSeed.id ?? `seed-share-${index + 1}`;
    let suffix = 1;
    while (state.shares.has(id)) {
      id = `${shareSeed.id ?? `seed-share-${index + 1}`}-${suffix}`;
      suffix += 1;
    }
    state.shares.set(id, {
      id,
      epochId: shareSeed.epochId,
      userId: shareSeed.userId,
      pool: shareSeed.pool,
      sourceType: shareSeed.sourceType ?? "MILESTONE_PLANTING",
      sourceId: shareSeed.sourceId ?? `seed-${id}`,
      shares: shareSeed.shares,
      status: shareSeed.status ?? "ACTIVE",
      createdAt,
      updatedAt: shareSeed.updatedAt
        ? cloneDate(shareSeed.updatedAt)
        : cloneDate(createdAt),
    });
  });

  (seed.claims ?? []).forEach((claimSeed, index) => {
    const createdAt = claimSeed.createdAt
      ? cloneDate(claimSeed.createdAt)
      : cloneDate(now());
    let id = claimSeed.id ?? `seed-claim-${index + 1}`;
    let suffix = 1;
    while (state.claims.has(id)) {
      id = `${claimSeed.id ?? `seed-claim-${index + 1}`}-${suffix}`;
      suffix += 1;
    }
    state.claims.set(id, {
      id,
      epochId: claimSeed.epochId,
      userId: claimSeed.userId,
      pool: claimSeed.pool,
      shares: claimSeed.shares ?? 1,
      amountPi: claimSeed.amountPi,
      status: claimSeed.status ?? "CLAIMABLE",
      expiresAt: cloneDate(claimSeed.expiresAt),
      claimedAt: claimSeed.claimedAt ? cloneDate(claimSeed.claimedAt) : null,
      createdAt,
      updatedAt: claimSeed.updatedAt
        ? cloneDate(claimSeed.updatedAt)
        : cloneDate(createdAt),
    });
  });

  (seed.payments ?? []).forEach((paymentSeed, index) => {
    let id = paymentSeed.id ?? `seed-payment-${index + 1}`;
    let suffix = 1;
    while (state.payments.has(id)) {
      id = `${paymentSeed.id ?? `seed-payment-${index + 1}`}-${suffix}`;
      suffix += 1;
    }
    state.payments.set(id, {
      id,
      type: paymentSeed.type ?? "EPOCH_PAYOUT",
      purposeId: paymentSeed.purposeId,
      status: paymentSeed.status ?? "INITIALIZED",
      updatedAt: paymentSeed.updatedAt
        ? cloneDate(paymentSeed.updatedAt)
        : cloneDate(now()),
    });
  });

  for (const bountySeed of seed.bounties ?? []) {
    state.bounties.set(bountySeed.id, {
      id: bountySeed.id,
      totalBounty: bountySeed.totalBounty,
      bountyClaimed: bountySeed.bountyClaimed ?? 0,
      paymentId: bountySeed.paymentId ?? null,
      ...(typeof bountySeed.taxRateApplied === "number"
        ? { taxRateApplied: bountySeed.taxRateApplied }
        : {}),
    });
  }

  for (const trancheSeed of seed.bountyTranches ?? []) {
    let id = trancheSeed.id;
    let suffix = 1;
    while (state.bountyTranches.has(id)) {
      id = `${trancheSeed.id}-${suffix}`;
      suffix += 1;
    }
    state.bountyTranches.set(id, {
      id,
      localBountyId: trancheSeed.localBountyId,
      isClaimed: trancheSeed.isClaimed ?? false,
      claimedAmount: trancheSeed.claimedAmount ?? null,
      updatedAt: trancheSeed.updatedAt
        ? cloneDate(trancheSeed.updatedAt)
        : cloneDate(now()),
    });
  }

  for (const quickSeed of seed.bountyQuickClaims ?? []) {
    let id = quickSeed.id;
    let suffix = 1;
    while (state.bountyQuickClaims.has(id)) {
      id = `${quickSeed.id}-${suffix}`;
      suffix += 1;
    }
    state.bountyQuickClaims.set(id, {
      id,
      localBountyId: quickSeed.localBountyId,
      isClaimed: quickSeed.isClaimed ?? false,
      claimedAmount: quickSeed.claimedAmount ?? null,
      updatedAt: quickSeed.updatedAt
        ? cloneDate(quickSeed.updatedAt)
        : cloneDate(now()),
    });
  }

  async function withTransaction<T>(
    run: (draft: EpochStoreState) => T | Promise<T>,
  ): Promise<T> {
    const draft = cloneState(state);
    const result = await run(draft);
    replaceMap(state.epochs, draft.epochs);
    replaceMap(state.shares, draft.shares);
    replaceMap(state.claims, draft.claims);
    replaceMap(state.pots, draft.pots);
    replaceMap(state.payments, draft.payments);
    replaceMap(state.bounties, draft.bounties);
    replaceMap(state.bountyTranches, draft.bountyTranches);
    replaceMap(state.bountyQuickClaims, draft.bountyQuickClaims);
    return result;
  }

  function getEpochByNumber(
    epochNumber: number,
  ): InMemoryEpoch | undefined {
    return findEpochByNumberInState(state, epochNumber);
  }

  const store: InMemoryEpochStore = {
    epochs: state.epochs,
    shares: state.shares,
    claims: state.claims,
    pots: state.pots,
    payments: state.payments,
    bounties: state.bounties,
    bountyTranches: state.bountyTranches,
    bountyQuickClaims: state.bountyQuickClaims,

    getEpochByNumber,
    getClaim(claimId) {
      return state.claims.get(claimId);
    },
    getPotBalance(pool) {
      return state.pots.get(EPOCH_POOL_POT_NAME[pool])?.balance ?? 0;
    },
    setPotBalance(pool, balance) {
      const name = EPOCH_POOL_POT_NAME[pool];
      state.pots.set(name, { name, balance });
    },
    listEpochs() {
      return Array.from(state.epochs.values(), cloneEpoch).sort(
        (a, b) => a.epochNumber - b.epochNumber || a.id.localeCompare(b.id),
      );
    },
    listShares() {
      return Array.from(state.shares.values(), cloneShare).sort((a, b) =>
        a.id.localeCompare(b.id),
      );
    },
    listClaims() {
      return Array.from(state.claims.values(), cloneClaim).sort((a, b) =>
        a.id.localeCompare(b.id),
      );
    },
    listPayments() {
      return Array.from(state.payments.values(), clonePayment).sort((a, b) =>
        a.id.localeCompare(b.id),
      );
    },
    listBounties() {
      return Array.from(state.bounties.values(), cloneBounty).sort((a, b) =>
        a.id.localeCompare(b.id),
      );
    },
    listBountyTranches() {
      return Array.from(
        state.bountyTranches.values(),
        cloneBountyTranche,
      ).sort((a, b) => a.id.localeCompare(b.id));
    },
    listBountyQuickClaims() {
      return Array.from(
        state.bountyQuickClaims.values(),
        cloneBountyQuickClaim,
      ).sort((a, b) => a.id.localeCompare(b.id));
    },
    snapshot() {
      return {
        epochs: store.listEpochs(),
        shares: store.listShares(),
        claims: store.listClaims(),
        pots: Array.from(state.pots.values(), (pot) => ({ ...pot })).sort(
          (a, b) => a.name.localeCompare(b.name),
        ),
        payments: store.listPayments(),
        bounties: store.listBounties(),
        bountyTranches: store.listBountyTranches(),
        bountyQuickClaims: store.listBountyQuickClaims(),
      };
    },

    async getActiveEpochSnapshot(userId) {
      const active = Array.from(state.epochs.values())
        .filter((epoch) => epoch.status === "OPEN")
        .sort((a, b) => b.epochNumber - a.epochNumber)[0];

      if (!active) {
        return { epoch: null, shares: [], userClaims: [] };
      }

      const shares = Array.from(state.shares.values())
        .filter(
          (share) =>
            share.epochId === active.id && share.status === "ACTIVE",
        )
        .map((share) => ({
          userId: share.userId,
          pool: share.pool,
          shares: share.shares,
        }));

      const userClaims = userId
        ? Array.from(state.claims.values())
            .filter((claim) => claim.userId === userId)
            .sort((a, b) => {
              const byTime =
                b.createdAt.getTime() - a.createdAt.getTime();
              if (byTime !== 0) {
                return byTime;
              }
              return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
            })
            .slice(0, 50)
            .map((claim) => ({
              id: claim.id,
              epochId: claim.epochId,
              pool: claim.pool,
              shares: claim.shares,
              amountPi: claim.amountPi,
              status: claim.status,
              expiresAt: cloneDate(claim.expiresAt),
              claimedAt: claim.claimedAt ? cloneDate(claim.claimedAt) : null,
              createdAt: cloneDate(claim.createdAt),
            }))
        : [];

      const rolloverShares: Record<EpochPool, number> = {
        WORK: 0,
        POLICING: 0,
        REFERRAL: 0,
      };
      if (userId) {
        for (const share of state.shares.values()) {
          if (
            share.epochId === active.id &&
            share.userId === userId &&
            share.status === "ACTIVE" &&
            share.sourceType === "ROLLOVER"
          ) {
            rolloverShares[share.pool] += share.shares;
          }
        }
      }

      return {
        epoch: {
          id: active.id,
          epochNumber: active.epochNumber,
          startsAt: cloneDate(active.startsAt),
          endsAt: cloneDate(active.endsAt),
          workBudgetPi: active.workBudgetPi,
          policingBudgetPi: active.policingBudgetPi,
          referralBudgetPi: active.referralBudgetPi,
          workCapPerSharePi: active.workCapPerSharePi,
          policingCapPerSharePi: active.policingCapPerSharePi,
          referralCapPerSharePi: active.referralCapPerSharePi,
          minPotPi: active.minPotPi,
          potReleaseFraction: active.potReleaseFraction,
          concentrationCap: active.concentrationCap,
          concentrationMinEarners: active.concentrationMinEarners,
          minClaimPi: active.minClaimPi,
          claimExpiryDays: active.claimExpiryDays,
          epochDurationDays: active.epochDurationDays,
          workWeightsJson: cloneSnapshotJson(active.workWeightsJson),
        },
        shares,
        userClaims,
        ...(userId ? { rolloverShares } : {}),
      };
    },

    async claimPayout(claimId, callerId, nowDate, decide) {
      return withTransaction((draft) => {
        const claim = draft.claims.get(claimId);
        const snapshot: EpochClaimSnapshot = {
          claim: claim
            ? {
                id: claim.id,
                userId: claim.userId,
                status: claim.status,
                expiresAt: cloneDate(claim.expiresAt),
                amountPi: claim.amountPi,
              }
            : null,
        };
        const decision = decide(snapshot);
        if (decision.action === "reject") {
          return decision;
        }

        if (
          !claim ||
          claim.userId !== callerId ||
          claim.status !== "CLAIMABLE" ||
          !(claim.expiresAt.getTime() > nowDate.getTime())
        ) {
          return {
            action: "reject",
            code: "not_claimable",
            status: 409,
            message: "Epoch payout claim conflict",
          } satisfies EpochClaimDecision;
        }

        draft.claims.set(claimId, {
          ...cloneClaim(claim),
          status: "CLAIMED",
          claimedAt: cloneDate(nowDate),
          updatedAt: cloneDate(nowDate),
        });
        return decision;
      });
    },

    async rollbackClaimPayout(input) {
      return withTransaction((draft) => {
        if (hasActivePayoutPayment(draft, input.claimId)) {
          return { rolledBack: false };
        }
        const claim = draft.claims.get(input.claimId);
        if (
          !claim ||
          claim.userId !== input.callerId ||
          claim.status !== "CLAIMED" ||
          claim.claimedAt === null ||
          claim.claimedAt.getTime() !== input.claimedAt.getTime()
        ) {
          return { rolledBack: false };
        }
        draft.claims.set(claim.id, {
          ...cloneClaim(claim),
          status: "CLAIMABLE",
          claimedAt: null,
          updatedAt: cloneDate(input.now),
        });
        return { rolledBack: true };
      });
    },

    async findDueEpoch(nowDate) {
      const due = Array.from(state.epochs.values())
        .filter(
          (epoch) =>
            epoch.status === "OPEN" &&
            epoch.endsAt.getTime() <= nowDate.getTime(),
        )
        .sort((a, b) => a.epochNumber - b.epochNumber)[0];
      return due
        ? { epochId: due.id, epochNumber: due.epochNumber }
        : null;
    },

    async settleDueEpoch(
      epochNumber,
      nowDate,
    ): Promise<EpochCloseDueResult> {
      return withTransaction<EpochCloseDueResult>((draft) => {
        const epoch = findEpochByNumberInState(draft, epochNumber);
        if (!epoch) {
          return { outcome: "noop" };
        }
        if (epoch.status === "SETTLED") {
          return buildSettledSummary(draft, epoch);
        }
        if (
          epoch.status !== "OPEN" ||
          !(epoch.endsAt.getTime() <= nowDate.getTime())
        ) {
          return { outcome: "noop" };
        }

        draft.epochs.set(epoch.id, {
          ...cloneEpoch(epoch),
          status: "SETTLING",
          updatedAt: cloneDate(nowDate),
        });

        const activeShares = Array.from(draft.shares.values())
          .filter(
            (share) =>
              share.epochId === epoch.id && share.status === "ACTIVE",
          )
          .map((share) => ({
            userId: share.userId,
            pool: share.pool,
            shares: share.shares,
          }));

        const nextEpochRules = buildCurrentEpochRuleSnapshot();
        const plan = planDueEpochClose({
          epoch: {
            id: epoch.id,
            epochNumber: epoch.epochNumber,
            status: epoch.status,
            startsAt: cloneDate(epoch.startsAt),
            endsAt: cloneDate(epoch.endsAt),
            workBudgetPi: epoch.workBudgetPi,
            policingBudgetPi: epoch.policingBudgetPi,
            referralBudgetPi: epoch.referralBudgetPi,
            workCapPerSharePi: epoch.workCapPerSharePi,
            policingCapPerSharePi: epoch.policingCapPerSharePi,
            referralCapPerSharePi: epoch.referralCapPerSharePi,
            minPotPi: epoch.minPotPi,
            potReleaseFraction: epoch.potReleaseFraction,
            concentrationCap: epoch.concentrationCap,
            concentrationMinEarners: epoch.concentrationMinEarners,
            minClaimPi: epoch.minClaimPi,
            claimExpiryDays: epoch.claimExpiryDays,
            epochDurationDays: epoch.epochDurationDays,
            workWeightsJson: cloneSnapshotJson(epoch.workWeightsJson),
          },
          shares: activeShares,
          potBalances: readPotBalances(draft),
          now: nowDate,
          nextEpochRules,
        });

        const existingClaims = new Set(
          Array.from(draft.claims.values(), claimUniqueKey),
        );
        let claimsCreated = 0;
        const claimNotices: EpochClaimNotice[] = [];
        for (const claim of plan.claims) {
          const key = `${epoch.id}|${claim.userId}|${claim.pool}`;
          if (existingClaims.has(key)) {
            continue;
          }
          existingClaims.add(key);
          const baseId = `claim-${epoch.id}-${claim.pool}-${claim.userId}`;
          let id = baseId;
          let suffix = 1;
          while (draft.claims.has(id)) {
            id = `${baseId}-${suffix}`;
            suffix += 1;
          }
          const expiresAt = cloneDate(claim.expiresAt);
          draft.claims.set(id, {
            id,
            epochId: epoch.id,
            userId: claim.userId,
            pool: claim.pool,
            shares: claim.shares,
            amountPi: claim.amountPi,
            status: "CLAIMABLE",
            expiresAt,
            claimedAt: null,
            createdAt: cloneDate(nowDate),
            updatedAt: cloneDate(nowDate),
          });
          claimNotices.push({
            id,
            userId: claim.userId,
            pool: claim.pool,
            amountPi: claim.amountPi,
            expiresAt: cloneDate(claim.expiresAt),
          });
          claimsCreated += 1;
        }

        for (const pool of EPOCH_POOLS) {
          const poolPlan = plan.pools[pool];
          if (poolPlan.totalAllocatedPi <= 0) {
            continue;
          }
          const potName = EPOCH_POOL_POT_NAME[pool];
          const pot = draft.pots.get(potName);
          if (!pot) {
            throw new Error(`Pot not found: ${potName}`);
          }
          const balanceStroops = piToStroopInteger(pot.balance);
          const allocatedStroops = piToStroopInteger(
            poolPlan.totalAllocatedPi,
          );
          if (balanceStroops < allocatedStroops) {
            throw new Error(`Insufficient pot balance for ${pool}`);
          }
          draft.pots.set(potName, {
            name: potName,
            balance: stroopIntegerToPi(balanceStroops - allocatedStroops),
          });
        }

        const existingNext = findEpochByNumberInState(
          draft,
          plan.nextEpoch.epochNumber,
        );
        let nextEpochId: string;
        if (existingNext) {
          nextEpochId = existingNext.id;
        } else {
          const nextBaseId = `epoch-${plan.nextEpoch.epochNumber}`;
          nextEpochId = nextBaseId;
          let nextSuffix = 1;
          while (draft.epochs.has(nextEpochId)) {
            nextEpochId = `${nextBaseId}-${nextSuffix}`;
            nextSuffix += 1;
          }
          const nextSnapshot = nextEpochRules;
          draft.epochs.set(nextEpochId, {
            id: nextEpochId,
            epochNumber: plan.nextEpoch.epochNumber,
            status: "OPEN",
            startsAt: cloneDate(plan.nextEpoch.startsAt),
            endsAt: cloneDate(plan.nextEpoch.endsAt),
            workBudgetPi: plan.nextEpoch.workBudgetPi,
            policingBudgetPi: plan.nextEpoch.policingBudgetPi,
            referralBudgetPi: plan.nextEpoch.referralBudgetPi,
            workCapPerSharePi: nextSnapshot.workCapPerSharePi,
            policingCapPerSharePi: nextSnapshot.policingCapPerSharePi,
            referralCapPerSharePi: nextSnapshot.referralCapPerSharePi,
            minPotPi: nextSnapshot.minPotPi,
            potReleaseFraction: nextSnapshot.potReleaseFraction,
            concentrationCap: nextSnapshot.concentrationCap,
            concentrationMinEarners: nextSnapshot.concentrationMinEarners,
            minClaimPi: nextSnapshot.minClaimPi,
            claimExpiryDays: nextSnapshot.claimExpiryDays,
            epochDurationDays: nextSnapshot.epochDurationDays,
            workWeightsJson: cloneSnapshotJson(nextSnapshot.workWeightsJson),
            settledAt: null,
            createdAt: cloneDate(nowDate),
            updatedAt: cloneDate(nowDate),
          });
        }

        const existingShareKeys = new Set(
          Array.from(draft.shares.values(), shareUniqueKey),
        );
        let rolloversCreated = 0;
        for (const rollover of plan.rollovers) {
          const key = `${rollover.pool}|ROLLOVER|${epoch.id}|${rollover.userId}`;
          if (existingShareKeys.has(key)) {
            continue;
          }
          existingShareKeys.add(key);
          const baseId = `share-rollover-${epoch.id}-${rollover.pool}-${rollover.userId}`;
          let id = baseId;
          let suffix = 1;
          while (draft.shares.has(id)) {
            id = `${baseId}-${suffix}`;
            suffix += 1;
          }
          draft.shares.set(id, {
            id,
            epochId: nextEpochId,
            userId: rollover.userId,
            pool: rollover.pool,
            sourceType: "ROLLOVER",
            sourceId: epoch.id,
            shares: rollover.shares,
            status: "ACTIVE",
            createdAt: cloneDate(nowDate),
            updatedAt: cloneDate(nowDate),
          });
          rolloversCreated += 1;
        }

        draft.epochs.set(epoch.id, {
          ...cloneEpoch(epoch),
          status: "SETTLED",
          settledAt: cloneDate(nowDate),
          updatedAt: cloneDate(nowDate),
        });

        return {
          outcome: "settled",
          epochId: epoch.id,
          epochNumber: epoch.epochNumber,
          nextEpochId,
          nextEpochNumber: plan.nextEpoch.epochNumber,
          claimsCreated,
          rolloversCreated,
          claims: claimNotices,
          totalAllocatedPi: {
            WORK: plan.pools.WORK.totalAllocatedPi,
            POLICING: plan.pools.POLICING.totalAllocatedPi,
            REFERRAL: plan.pools.REFERRAL.totalAllocatedPi,
          },
          nextBudgets: {
            workBudgetPi: plan.nextEpoch.workBudgetPi,
            policingBudgetPi: plan.nextEpoch.policingBudgetPi,
            referralBudgetPi: plan.nextEpoch.referralBudgetPi,
          },
        };
      });
    },

    async expireUnclaimedPayouts(
      nowDate,
      take,
    ): Promise<EpochExpiryResult> {
      return withTransaction<EpochExpiryResult>((draft) => {
        const limit =
          Number.isFinite(take) && take > 0 ? Math.floor(take) : 0;
        const poolStroops: Record<EpochPool, number> = {
          WORK: 0,
          POLICING: 0,
          REFERRAL: 0,
        };
        if (limit === 0) {
          return {
            expiredCount: 0,
            returnedPi: { WORK: 0, POLICING: 0, REFERRAL: 0 },
          };
        }

        const pageSize = Math.min(limit, 100);
        const maxScan = limit * 5;

        // Exclude claims with an active INITIALIZED payout up front so blocked
        // rows cannot starve expirable claims behind them. COMPLETED wins over
        // INITIALIZED when a purposeId carries both payment rows.
        const completedPurposeIds = new Set(
          Array.from(draft.payments.values())
            .filter(
              (payment) =>
                payment.type === "EPOCH_PAYOUT" &&
                payment.status === "COMPLETED",
            )
            .map((payment) => payment.purposeId),
        );
        const initializedBlockedIds = new Set(
          Array.from(draft.payments.values())
            .filter(
              (payment) =>
                payment.type === "EPOCH_PAYOUT" &&
                payment.status === "INITIALIZED" &&
                !completedPurposeIds.has(payment.purposeId),
            )
            .map((payment) => payment.purposeId),
        );
        const dueAll = Array.from(draft.claims.values())
          .filter(
            (claim) =>
              claim.status === "CLAIMABLE" &&
              claim.expiresAt.getTime() <= nowDate.getTime() &&
              !initializedBlockedIds.has(claim.id),
          )
          .sort((a, b) => {
            const byExpiry =
              a.expiresAt.getTime() - b.expiresAt.getTime();
            if (byExpiry !== 0) {
              return byExpiry;
            }
            return a.id.localeCompare(b.id);
          });

        let expiredCount = 0;
        let scanned = 0;
        let offset = 0;

        while (
          expiredCount < limit &&
          scanned < maxScan &&
          offset < dueAll.length
        ) {
          const takeRows = Math.min(pageSize, maxScan - scanned);
          if (takeRows <= 0) {
            break;
          }
          const page = dueAll.slice(offset, offset + takeRows);
          offset += page.length;
          scanned += page.length;

          const pageIds = new Set(page.map((claim) => claim.id));
          const paymentByPurpose = new Map<
            string,
            InMemoryEpochPayment
          >();
          for (const payment of draft.payments.values()) {
            if (
              payment.type !== "EPOCH_PAYOUT" ||
              payment.status === "CANCELLED" ||
              !pageIds.has(payment.purposeId)
            ) {
              continue;
            }
            const existing = paymentByPurpose.get(payment.purposeId);
            // COMPLETED must always take precedence over INITIALIZED.
            if (!existing || payment.status === "COMPLETED") {
              paymentByPurpose.set(payment.purposeId, payment);
            }
          }

          for (const candidate of page) {
            if (expiredCount >= limit) {
              break;
            }
            const current = draft.claims.get(candidate.id);
            if (
              !current ||
              current.status !== "CLAIMABLE" ||
              current.expiresAt.getTime() > nowDate.getTime()
            ) {
              continue;
            }
            const payment = paymentByPurpose.get(current.id);
            if (payment?.status === "COMPLETED") {
              draft.claims.set(current.id, {
                ...cloneClaim(current),
                status: "CLAIMED",
                claimedAt: cloneDate(payment.updatedAt),
                updatedAt: cloneDate(nowDate),
              });
              continue;
            }
            if (payment?.status === "INITIALIZED") {
              continue;
            }
            draft.claims.set(current.id, {
              ...cloneClaim(current),
              status: "EXPIRED",
              updatedAt: cloneDate(nowDate),
            });
            expiredCount += 1;
            poolStroops[current.pool] += piToStroopInteger(
              current.amountPi,
            );
          }

          if (page.length < takeRows) {
            break;
          }
        }

        for (const pool of EPOCH_POOLS) {
          if (poolStroops[pool] <= 0) {
            continue;
          }
          const potName = EPOCH_POOL_POT_NAME[pool];
          const pot = draft.pots.get(potName);
          if (!pot) {
            throw new Error(`Pot not found: ${potName}`);
          }
          draft.pots.set(potName, {
            name: potName,
            balance: stroopIntegerToPi(
              piToStroopInteger(pot.balance) + poolStroops[pool],
            ),
          });
        }

        return {
          expiredCount,
          returnedPi: {
            WORK: stroopIntegerToPi(poolStroops.WORK),
            POLICING: stroopIntegerToPi(poolStroops.POLICING),
            REFERRAL: stroopIntegerToPi(poolStroops.REFERRAL),
          },
        };
      });
    },

    async reconcileStrandedClaims(
      nowDate,
      graceMinutes,
      take,
    ): Promise<EpochReconcileResult> {
      return withTransaction<EpochReconcileResult>((draft) => {
        const limit =
          Number.isFinite(take) && take > 0 ? Math.floor(take) : 0;
        const emptyResult: EpochReconcileResult = {
          epochClaimsReconciledCompleted: 0,
          epochClaimsRevertedClaimable: 0,
          epochClaimsExpired: 0,
          returnedPi: { WORK: 0, POLICING: 0, REFERRAL: 0 },
          bountyTranchesRestored: 0,
          bountyQuickClaimsRestored: 0,
        };
        if (limit === 0) {
          return emptyResult;
        }

        const graceMs =
          Number.isFinite(graceMinutes) && graceMinutes > 0
            ? graceMinutes * 60_000
            : 0;
        const cutoff = new Date(nowDate.getTime() - graceMs);
        const poolStroops: Record<EpochPool, number> = {
          WORK: 0,
          POLICING: 0,
          REFERRAL: 0,
        };
        let epochClaimsReconciledCompleted = 0;
        let epochClaimsRevertedClaimable = 0;
        let epochClaimsExpired = 0;
        let bountyTranchesRestored = 0;
        let bountyQuickClaimsRestored = 0;

        const claimableCandidates = Array.from(draft.claims.values())
          .filter(
            (claim) =>
              claim.status === "CLAIMABLE" &&
              findCompletedPayment(
                draft,
                "EPOCH_PAYOUT",
                claim.id,
              ) !== undefined,
          )
          .sort((a, b) => a.id.localeCompare(b.id))
          .slice(0, limit);
        for (const candidate of claimableCandidates) {
          const current = draft.claims.get(candidate.id);
          if (!current || current.status !== "CLAIMABLE") {
            continue;
          }
          const payment = findCompletedPayment(
            draft,
            "EPOCH_PAYOUT",
            current.id,
          );
          if (!payment) {
            continue;
          }
          draft.claims.set(current.id, {
            ...cloneClaim(current),
            status: "CLAIMED",
            claimedAt: cloneDate(payment.updatedAt),
            updatedAt: cloneDate(nowDate),
          });
          epochClaimsReconciledCompleted += 1;
        }

        const strandedClaimedCandidates = Array.from(
          draft.claims.values(),
        )
          .filter(
            (claim) =>
              claim.status === "CLAIMED" &&
              claim.claimedAt !== null &&
              claim.claimedAt.getTime() <= cutoff.getTime() &&
              findNonCancelledPayment(
                draft,
                "EPOCH_PAYOUT",
                claim.id,
              ) === undefined,
          )
          .sort((a, b) => {
            const claimedAtDiff =
              (a.claimedAt?.getTime() ?? 0) -
              (b.claimedAt?.getTime() ?? 0);
            if (claimedAtDiff !== 0) {
              return claimedAtDiff;
            }
            return a.id.localeCompare(b.id);
          })
          .slice(0, limit);
        for (const candidate of strandedClaimedCandidates) {
          const current = draft.claims.get(candidate.id);
          if (
            !current ||
            current.status !== "CLAIMED" ||
            current.claimedAt === null ||
            current.claimedAt.getTime() > cutoff.getTime() ||
            findNonCancelledPayment(
              draft,
              "EPOCH_PAYOUT",
              current.id,
            ) !== undefined
          ) {
            continue;
          }
          if (current.expiresAt.getTime() > nowDate.getTime()) {
            draft.claims.set(current.id, {
              ...cloneClaim(current),
              status: "CLAIMABLE",
              claimedAt: null,
              updatedAt: cloneDate(nowDate),
            });
            epochClaimsRevertedClaimable += 1;
            continue;
          }
          draft.claims.set(current.id, {
            ...cloneClaim(current),
            status: "EXPIRED",
            updatedAt: cloneDate(nowDate),
          });
          epochClaimsExpired += 1;
          const returnedStroops = piToStroopInteger(current.amountPi);
          poolStroops[current.pool] += returnedStroops;
          const potName = EPOCH_POOL_POT_NAME[current.pool];
          const pot = draft.pots.get(potName);
          if (!pot) {
            throw new Error(`Pot not found: ${potName}`);
          }
          draft.pots.set(potName, {
            name: potName,
            balance: stroopIntegerToPi(
              piToStroopInteger(pot.balance) + returnedStroops,
            ),
          });
        }

        const trancheCandidates = Array.from(
          draft.bountyTranches.values(),
        )
          .filter(
            (reward) =>
              reward.isClaimed &&
              reward.claimedAmount !== null &&
              reward.updatedAt.getTime() <= cutoff.getTime() &&
              findNonCancelledPayment(
                draft,
                "CLAIM_REWARD",
                reward.id,
              ) === undefined,
          )
          .sort((a, b) => {
            const updatedDiff =
              a.updatedAt.getTime() - b.updatedAt.getTime();
            if (updatedDiff !== 0) {
              return updatedDiff;
            }
            return a.id.localeCompare(b.id);
          })
          .slice(0, limit);
        for (const candidate of trancheCandidates) {
          const reward = draft.bountyTranches.get(candidate.id);
          if (
            !reward ||
            !reward.isClaimed ||
            reward.claimedAmount === null ||
            reward.updatedAt.getTime() > cutoff.getTime() ||
            findNonCancelledPayment(
              draft,
              "CLAIM_REWARD",
              reward.id,
            ) !== undefined
          ) {
            continue;
          }
          const bounty = draft.bounties.get(reward.localBountyId);
          if (!bounty) {
            throw new Error(
              "Local bounty not found during tranche reward reconciliation",
            );
          }
          draft.bountyTranches.set(reward.id, {
            ...cloneBountyTranche(reward),
            isClaimed: false,
            claimedAmount: null,
            updatedAt: cloneDate(nowDate),
          });
          draft.bounties.set(bounty.id, {
            ...bounty,
            bountyClaimed: clampBountyClaimedAfterReversal({
              totalBounty: bounty.totalBounty,
              bountyClaimed: bounty.bountyClaimed,
              paymentId: bounty.paymentId,
              reversedAmount: reward.claimedAmount,
              taxRateApplied: bounty.taxRateApplied,
              tax: localBountyLogicConfig.tax,
            }),
          });
          bountyTranchesRestored += 1;
        }

        const quickClaimCandidates = Array.from(
          draft.bountyQuickClaims.values(),
        )
          .filter(
            (claim) =>
              claim.isClaimed &&
              claim.claimedAmount !== null &&
              claim.updatedAt.getTime() <= cutoff.getTime() &&
              findNonCancelledPayment(
                draft,
                "CLAIM_REWARD",
                claim.id,
              ) === undefined,
          )
          .sort((a, b) => {
            const updatedDiff =
              a.updatedAt.getTime() - b.updatedAt.getTime();
            if (updatedDiff !== 0) {
              return updatedDiff;
            }
            return a.id.localeCompare(b.id);
          })
          .slice(0, limit);
        for (const candidate of quickClaimCandidates) {
          const claim = draft.bountyQuickClaims.get(candidate.id);
          if (
            !claim ||
            !claim.isClaimed ||
            claim.claimedAmount === null ||
            claim.updatedAt.getTime() > cutoff.getTime() ||
            findNonCancelledPayment(
              draft,
              "CLAIM_REWARD",
              claim.id,
            ) !== undefined
          ) {
            continue;
          }
          const bounty = draft.bounties.get(claim.localBountyId);
          if (!bounty) {
            throw new Error(
              "Local bounty not found during quick claim reconciliation",
            );
          }
          draft.bountyQuickClaims.set(claim.id, {
            ...cloneBountyQuickClaim(claim),
            isClaimed: false,
            claimedAmount: null,
            updatedAt: cloneDate(nowDate),
          });
          draft.bounties.set(bounty.id, {
            ...bounty,
            bountyClaimed: clampBountyClaimedAfterReversal({
              totalBounty: bounty.totalBounty,
              bountyClaimed: bounty.bountyClaimed,
              paymentId: bounty.paymentId,
              reversedAmount: claim.claimedAmount,
              taxRateApplied: bounty.taxRateApplied,
              tax: localBountyLogicConfig.tax,
            }),
          });
          bountyQuickClaimsRestored += 1;
        }

        return {
          epochClaimsReconciledCompleted,
          epochClaimsRevertedClaimable,
          epochClaimsExpired,
          returnedPi: {
            WORK: stroopIntegerToPi(poolStroops.WORK),
            POLICING: stroopIntegerToPi(poolStroops.POLICING),
            REFERRAL: stroopIntegerToPi(poolStroops.REFERRAL),
          },
          bountyTranchesRestored,
          bountyQuickClaimsRestored,
        };
      });
    },
  };

  return store;
}

export type RecordingEpochEvents = EpochEventPort & {
  sent: EpochEvent[];
  attempted: EpochEvent[];
  failNext(error?: unknown): void;
};

export function createRecordingEpochEvents(): RecordingEpochEvents {
  const sent: EpochEvent[] = [];
  const attempted: EpochEvent[] = [];
  const sentIds = new Set<string>();
  const failures: unknown[] = [];

  return {
    sent,
    attempted,
    failNext(error) {
      failures.push(error ?? new Error("Event send failed"));
    },
    async send(event) {
      attempted.push(event);
      if (failures.length > 0) {
        throw failures.shift();
      }
      if (sentIds.has(event.id)) {
        return;
      }
      sentIds.add(event.id);
      sent.push(event);
    },
  };
}

export class SimulatedEpochStepCrash extends Error {
  readonly stepId: string;
  readonly kind: "run" | "emit";

  constructor(stepId: string, kind: "run" | "emit") {
    super(`Simulated crash at ${kind} step "${stepId}"`);
    this.name = "SimulatedEpochStepCrash";
    this.stepId = stepId;
    this.kind = kind;
  }
}

export type SimulatedEpochStepPortOptions = {
  failAt?: string | readonly string[] | null;
  failBefore?: string | readonly string[] | null;
  failAfterCommit?: string | readonly string[] | null;
  failError?: unknown;
};

export type SimulatedEpochStepPort = EpochStepPort & {
  runCounts: Record<string, number>;
  runAttempts: Record<string, number>;
  emitCounts: Record<string, number>;
  emitAttempts: Record<string, number>;
  emitted: EpochEvent[];
  lastCrashStep: string | null;
  setFailAt(failAt: string | readonly string[] | null): void;
  setFailBefore(failBefore: string | readonly string[] | null): void;
  setFailAfterCommit(
    failAfterCommit: string | readonly string[] | null,
  ): void;
  resetFailures(): void;
};

function toStepSet(
  ids: string | readonly string[] | null | undefined,
): Set<string> {
  if (ids == null) {
    return new Set();
  }
  return new Set(typeof ids === "string" ? [ids] : ids);
}

export function createSimulatedEpochStepPort(
  options: SimulatedEpochStepPortOptions = {},
): SimulatedEpochStepPort {
  const runMemo = new Map<string, unknown>();
  const emitMemo = new Map<string, true>();
  const runCounts: Record<string, number> = {};
  const runAttempts: Record<string, number> = {};
  const emitCounts: Record<string, number> = {};
  const emitAttempts: Record<string, number> = {};
  const emitted: EpochEvent[] = [];
  let pendingFailAt = toStepSet(options.failAt);
  let pendingFailBefore = toStepSet(options.failBefore);
  let pendingFailAfterCommit = toStepSet(options.failAfterCommit);
  let lastCrashStep: string | null = null;

  function maybeCrash(
    pending: Set<string>,
    stepId: string,
    kind: "run" | "emit",
  ): void {
    if (!pending.has(stepId)) {
      return;
    }
    pending.delete(stepId);
    lastCrashStep = stepId;
    throw options.failError ?? new SimulatedEpochStepCrash(stepId, kind);
  }

  const port: SimulatedEpochStepPort = {
    runCounts,
    runAttempts,
    emitCounts,
    emitAttempts,
    emitted,
    get lastCrashStep() {
      return lastCrashStep;
    },
    setFailAt(failAt) {
      pendingFailAt = toStepSet(failAt);
    },
    setFailBefore(failBefore) {
      pendingFailBefore = toStepSet(failBefore);
    },
    setFailAfterCommit(failAfterCommit) {
      pendingFailAfterCommit = toStepSet(failAfterCommit);
    },
    resetFailures() {
      pendingFailAt = new Set();
      pendingFailBefore = new Set();
      pendingFailAfterCommit = new Set();
    },
    async run<T>(id: string, fn: () => Promise<T>): Promise<T> {
      runAttempts[id] = (runAttempts[id] ?? 0) + 1;
      maybeCrash(pendingFailBefore, id, "run");
      if (runMemo.has(id)) {
        return runMemo.get(id) as T;
      }
      runCounts[id] = (runCounts[id] ?? 0) + 1;
      const result = await fn();
      // Real crash window: fn() committed side effects, but the step result
      // was not persisted before the worker process died.
      maybeCrash(pendingFailAfterCommit, id, "run");
      runMemo.set(id, result);
      maybeCrash(pendingFailAt, id, "run");
      return result;
    },
    async emit(stepId, event) {
      emitAttempts[stepId] = (emitAttempts[stepId] ?? 0) + 1;
      maybeCrash(pendingFailBefore, stepId, "emit");
      if (emitMemo.has(stepId)) {
        return;
      }
      emitted.push(event);
      emitMemo.set(stepId, true);
      emitCounts[stepId] = (emitCounts[stepId] ?? 0) + 1;
      maybeCrash(pendingFailAt, stepId, "emit");
    },
  };

  return port;
}

export type EpochTestHarnessOverrides = {
  seed?: InMemoryEpochStoreSeed;
  now?: Date;
  events?: RecordingEpochEvents;
  onEventError?: (error: unknown, eventName: EpochEvent["name"]) => void;
  steps?: SimulatedEpochStepPort;
  failAt?: string | readonly string[] | null;
  failBefore?: string | readonly string[] | null;
  failAfterCommit?: string | readonly string[] | null;
};

export function createEpochTestHarness(
  overrides: EpochTestHarnessOverrides = {},
) {
  let currentNow = new Date(
    (overrides.now ?? new Date("2027-01-29T00:00:00.000Z")).getTime(),
  );
  const now = () => cloneDate(currentNow);
  const setNow = (date: Date) => {
    currentNow = cloneDate(date);
  };

  const store = createInMemoryEpochStore(overrides.seed, { now });
  const events = overrides.events ?? createRecordingEpochEvents();
  const service: EpochService = createEpochService({
    stores: store,
    events,
    now,
    onEventError: overrides.onEventError,
  });
  const workers: EpochWorkers = createEpochWorkers({ stores: store, now });
  const steps =
    overrides.steps ??
    createSimulatedEpochStepPort({
      failAt: overrides.failAt,
      failBefore: overrides.failBefore,
      failAfterCommit: overrides.failAfterCommit,
    });

  return {
    store,
    stores: store,
    events,
    service,
    workers,
    steps,
    now,
    setNow,
  };
}

export type EpochTestHarness = ReturnType<typeof createEpochTestHarness>;
