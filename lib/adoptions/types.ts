export type SurvivalStage = "SURVIVAL_90D" | "SURVIVAL_365D";

export type AdoptionStatus = "PENDING" | "ACTIVE" | "CANCELLED";

export type AdoptionRewardStatus =
  | "LOCKED"
  | "CLAIMABLE"
  | "CLAIMED"
  | "SWEPT_TO_POTS";

export type TreeAdoptionMilestone = Readonly<{
  stage: string;
  status: string;
}>;

export type TreeAdoptionTarget = Readonly<{
  id: string;
  planterId: string;
  status: string;
  isAuthentic: boolean;
  archivedAt: Date | null;
  milestones?: readonly TreeAdoptionMilestone[];
}>;

export type TreeAdoptionDraftInput = Readonly<{
  adopterUserId: string;
  tree: TreeAdoptionTarget | null;
  amountPi: number;
  dedication?: string | null;
}>;

export type HexAdoptionDraftInput = Readonly<{
  h3Res8: string;
  amountPi: number;
  dedication?: string | null;
}>;

export type StageAmount = Readonly<{
  stage: SurvivalStage;
  amountPi: number;
}>;

export type TreeAdoptionSplit = Readonly<{
  amountPi: number;
  potSharePi: number;
  escrowSharePi: number;
  stageAmounts: readonly StageAmount[];
}>;

export type TreeAdoptionDraftRecord = Readonly<{
  adopterUserId: string;
  treeId: string;
  planterId: string;
  amountPi: number;
  potSharePi: number;
  escrowSharePi: number;
  dedication: string | null;
  remainingStages: readonly SurvivalStage[];
}>;

export type HexAdoptionDraftRecord = Readonly<{
  adopterUserId: string;
  h3Res8: string;
  amountPi: number;
  potSharePi: number;
  dedication: string | null;
}>;

export type AdoptionRuleErrorCode =
  | "tree_not_found"
  | "tree_not_adoptable"
  | "self_adoption"
  | "invalid_amount"
  | "invalid_dedication"
  | "invalid_h3_cell";

export type AdoptionRuleFailure = Readonly<{
  ok: false;
  code: AdoptionRuleErrorCode;
  status: 400 | 403 | 404 | 409;
  message: string;
}>;

export type AdoptionRuleResult<T> =
  | ({ readonly ok: true } & T)
  | AdoptionRuleFailure;

export type ValidatedTreeAdoptionDraft = Readonly<{
  adopterUserId: string;
  treeId: string;
  planterId: string;
  amountPi: number;
  dedication: string | null;
  remainingStages: readonly SurvivalStage[];
  split: TreeAdoptionSplit;
}>;

export type ValidatedHexAdoptionDraft = Readonly<{
  h3Res8: string;
  amountPi: number;
  potSharePi: number;
  dedication: string | null;
}>;

export type PlanterAdoptionRewardItem = Readonly<{
  id: string;
  adoptionId: string;
  treeId: string;
  treeName: string;
  stage: SurvivalStage;
  amountPi: number;
  status: AdoptionRewardStatus;
  unlockedAt: Date | null;
  claimedAt: Date | null;
  sweptAt: Date | null;
}>;
