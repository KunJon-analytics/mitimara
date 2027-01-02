import type { InMemoryTreeStoreSeed, InMemoryTreeStores } from "./state";
import { createInMemoryState } from "./state";
import { createInMemoryCollusionStore } from "./collusion-store";
import { createInMemoryJuryStore } from "./jury-store";
import { createInMemoryLifecycleStore } from "./lifecycle-store";
import { createInMemoryMilestoneStore } from "./milestone-store";
import { createInMemoryPolicingStore } from "./policing-store";
import { createInMemoryWorkersV2Store } from "./workers-v2-store";
import { createInMemoryWorkersStore } from "./workers-store";

export function createInMemoryTreeStores(
  seed: InMemoryTreeStoreSeed = {},
): InMemoryTreeStores {
  const state = createInMemoryState(seed);
  const ports = {
    lifecycle: {
      ...createInMemoryLifecycleStore(state),
      ...createInMemoryMilestoneStore(state),
      ...createInMemoryJuryStore(state),
    },
    policing: createInMemoryPolicingStore(state),
    workers: {
      ...createInMemoryWorkersStore(state),
      ...createInMemoryWorkersV2Store(state),
      ...createInMemoryCollusionStore(state),
    },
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
    milestones: state.milestones,
    milestoneVerifications: state.milestoneVerifications,
    verifierSkips: state.verifierSkips,
    juryAssignments: state.juryAssignments,
    disputePanelVotes: state.disputePanelVotes,
    disputePanelAssignments: state.disputePanelAssignments,
    rewardEpochs: state.rewardEpochs,
    epochShares: state.epochShares,
    bountyTrancheRewards: state.bountyTrancheRewards,
    collusionClusterFlags: state.collusionClusterFlags,
    treeAdoptions: state.treeAdoptions,
    adoptionRewards: state.adoptionRewards,
    pots: state.pots,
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
