import type { SerializableRunner } from "../shared";
import type { TreePolicingStorePort } from "../../types";
import { createDisputePanelStore } from "./dispute-panel-store";
import { createDisputePanelVoteStore } from "./dispute-panel-vote";
import { createReportStore } from "./report-store";

export function createPolicingStore(
  runSerializable: SerializableRunner,
): TreePolicingStorePort {
  return {
    ...createReportStore(runSerializable),
    ...createDisputePanelStore(runSerializable),
    ...createDisputePanelVoteStore(runSerializable),
  };
}
