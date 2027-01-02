import type { PaymentStores } from "../types";
import {
  cloneAdoptionReward,
  cloneBounty,
  cloneClaim,
  cloneExchange,
  cloneHexAdoption,
  cloneStoredPayment,
  cloneTrancheReward,
  cloneTreeAdoption,
  cloneUser,
  createInMemoryStoreState,
  type InMemoryPaymentStores,
  type InMemoryPaymentStoresOptions,
  type InMemoryPaymentStoreSeed,
} from "./stores-state";
import { createInMemoryPayoutPorts } from "./stores-payouts";
import { createInMemoryU2APorts } from "./stores-u2a";

export function createInMemoryPaymentStores(
  seed: InMemoryPaymentStoreSeed = {},
  options: InMemoryPaymentStoresOptions = {},
): InMemoryPaymentStores {
  const state = createInMemoryStoreState(seed, options);
  const ports: PaymentStores = {
    ...createInMemoryU2APorts(state),
    ...createInMemoryPayoutPorts(state),
  };

  return {
    payments: state.payments,
    bounties: state.bounties,
    claims: state.claims,
    trancheRewards: state.trancheRewards,
    exchanges: state.exchanges,
    users: state.users,
    pots: state.pots,
    treeAdoptions: state.treeAdoptions,
    hexAdoptions: state.hexAdoptions,
    adoptionRewards: state.adoptionRewards,
    ports,
    stats: state.stats,
    failNextWithP2034(count = 1) {
      const normalized = Number.isFinite(count) ? Math.floor(count) : 1;
      state.pendingP2034 += normalized > 0 ? normalized : 1;
    },
    snapshot() {
      return {
        payments: [...state.payments.values()]
          .map(cloneStoredPayment)
          .sort((a, b) => a.paymentId.localeCompare(b.paymentId)),
        bounties: [...state.bounties.values()]
          .map(cloneBounty)
          .sort((a, b) => a.id.localeCompare(b.id)),
        claims: [...state.claims.values()]
          .map(cloneClaim)
          .sort((a, b) => a.id.localeCompare(b.id)),
        trancheRewards: [...state.trancheRewards.values()]
          .map(cloneTrancheReward)
          .sort((a, b) => a.id.localeCompare(b.id)),
        exchanges: [...state.exchanges.values()]
          .map(cloneExchange)
          .sort((a, b) => a.id.localeCompare(b.id)),
        users: [...state.users.values()]
          .map(cloneUser)
          .sort((a, b) => a.id.localeCompare(b.id)),
        pots: [...state.pots.values()]
          .map((pot) => ({ ...pot }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        treeAdoptions: [...state.treeAdoptions.values()]
          .map(cloneTreeAdoption)
          .sort((a, b) => a.id.localeCompare(b.id)),
        hexAdoptions: [...state.hexAdoptions.values()]
          .map(cloneHexAdoption)
          .sort((a, b) => a.id.localeCompare(b.id)),
        adoptionRewards: [...state.adoptionRewards.values()]
          .map(cloneAdoptionReward)
          .sort((a, b) => a.id.localeCompare(b.id)),
      };
    },
    setPotBalance(balance) {
      state.pots.set(state.treeRewardPotName, {
        name: state.treeRewardPotName,
        balance,
      });
    },
  };
}
