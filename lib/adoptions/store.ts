import type {
  PlanterAdoptionRewardItem,
  TreeAdoptionTarget,
  ValidatedHexAdoptionDraft,
  ValidatedTreeAdoptionDraft,
} from "./types";

export type TreeAdoptionPersistData = Readonly<{
  adopterUserId: string;
  treeId: string;
  amountPi: number;
  potSharePi: number;
  escrowSharePi: number;
  dedication: string | null;
  isAnonymous: boolean;
}>;

export type HexAdoptionPersistData = Readonly<{
  adopterUserId: string;
  h3Res8: string;
  amountPi: number;
  dedication: string | null;
  isAnonymous: boolean;
}>;

export type HexAdoptionDraftPersistData = Omit<
  HexAdoptionPersistData,
  "adopterUserId"
>;

export function buildTreeAdoptionPersistData(
  draft: ValidatedTreeAdoptionDraft,
  isAnonymous = false,
): TreeAdoptionPersistData {
  return {
    adopterUserId: draft.adopterUserId,
    treeId: draft.treeId,
    amountPi: draft.amountPi,
    potSharePi: draft.split.potSharePi,
    escrowSharePi: draft.split.escrowSharePi,
    dedication: draft.dedication,
    isAnonymous,
  };
}

export function buildHexAdoptionPersistData(
  draft: ValidatedHexAdoptionDraft,
  isAnonymous = false,
): HexAdoptionDraftPersistData {
  return {
    h3Res8: draft.h3Res8,
    amountPi: draft.amountPi,
    dedication: draft.dedication,
    isAnonymous,
  };
}

export type AdoptionsRepository = Readonly<{
  findTreeAdoptionTarget(treeId: string): Promise<TreeAdoptionTarget | null>;
  insertTreeAdoption(data: TreeAdoptionPersistData): Promise<{ id: string }>;
  insertHexAdoption(data: HexAdoptionPersistData): Promise<{ id: string }>;
  listPlanterRewards(
    planterUserId: string,
  ): Promise<PlanterAdoptionRewardItem[]>;
}>;
