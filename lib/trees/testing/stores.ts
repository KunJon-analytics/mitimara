import type { InMemoryTreeStoreSeed, InMemoryTreeStores } from "./state";
import { createInMemoryState } from "./state";
import { createInMemoryLifecycleStore } from "./lifecycle-store";
import { createInMemoryPolicingStore } from "./policing-store";
import { createInMemoryWorkersStore } from "./workers-store";

export function createInMemoryTreeStores(
  seed: InMemoryTreeStoreSeed = {},
): InMemoryTreeStores {
  const state = createInMemoryState(seed);
  const ports = {
    lifecycle: createInMemoryLifecycleStore(state),
    policing: createInMemoryPolicingStore(state),
    workers: createInMemoryWorkersStore(state),
  };
  return {
    users: state.users,
    localBounties: state.localBounties,
    trees: state.trees,
    media: state.media,
    verifications: state.verifications,
    reports: state.reports,
    participantRewards: state.participantRewards,
    adminLogs: state.adminLogs,
    ports,
    stats: state.stats,
    failNextWithP2034(count) {
      state.failNextWithP2034(count);
    },
    snapshot() {
      return state.snapshot();
    },
  };
}
