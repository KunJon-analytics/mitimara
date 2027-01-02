import { getResolution, isValidCell } from "h3-js";

import { adoptionConfig } from "@/config/rules";

import type {
  AdoptionRuleFailure,
  AdoptionRuleResult,
  HexAdoptionDraftInput,
  SurvivalStage,
  TreeAdoptionDraftInput,
  TreeAdoptionSplit,
  TreeAdoptionTarget,
  TreeAdoptionMilestone,
  ValidatedHexAdoptionDraft,
  ValidatedTreeAdoptionDraft,
} from "./types";

const SURVIVAL_STAGES: readonly SurvivalStage[] = [
  "SURVIVAL_90D",
  "SURVIVAL_365D",
];

const ADOPTABLE_TREE_STATUSES: ReadonlySet<string> = new Set([
  "VERIFIED",
  "PLANTERS_PAID",
  "VERIFIERS_PAID",
  "ESTABLISHED",
  "MATURED",
]);

const SETTLED_MILESTONE_STATUSES: ReadonlySet<string> = new Set([
  "VERIFIED_AUTHENTIC",
  "VERIFIED_FAKE",
]);

const DECIMAL_TOLERANCE = 1e-4;
const STROOP_SCALE = 1e7;

export function floorToStroops(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  return Math.floor(amount * STROOP_SCALE + 1e-7) / STROOP_SCALE;
}

export function roundToStroops(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  return Math.round(amount * STROOP_SCALE) / STROOP_SCALE;
}

function toStroops(amount: number): number {
  return Math.round(roundToStroops(amount) * STROOP_SCALE);
}

function failure(
  code: AdoptionRuleFailure["code"],
  status: AdoptionRuleFailure["status"],
  message: string,
): AdoptionRuleFailure {
  return { ok: false, code, status, message };
}

function normalizeRemainingStages(
  remainingStages: readonly SurvivalStage[],
): SurvivalStage[] {
  const unique = new Set(remainingStages);
  return SURVIVAL_STAGES.filter((stage) => unique.has(stage));
}

export function computeTreeAdoptionSplit(
  amountPi: number,
  remainingStages: readonly SurvivalStage[],
): TreeAdoptionSplit {
  if (!Number.isFinite(amountPi) || amountPi < 0) {
    throw new RangeError(
      "Tree adoption amount must be a finite non-negative number",
    );
  }

  const amount = roundToStroops(amountPi);
  const totalStroops = toStroops(amount);
  const stages = normalizeRemainingStages(remainingStages);

  if (stages.length === 0) {
    return {
      amountPi: amount,
      potSharePi: amount,
      escrowSharePi: 0,
      stageAmounts: [],
    };
  }

  const potSharePi = floorToStroops(
    amount * adoptionConfig.treePotFraction,
  );
  const potStroops = Math.min(toStroops(potSharePi), totalStroops);
  const escrowStroops = totalStroops - potStroops;
  const escrowSharePi = escrowStroops / STROOP_SCALE;

  if (stages.length === 1) {
    return {
      amountPi: amount,
      potSharePi: potStroops / STROOP_SCALE,
      escrowSharePi,
      stageAmounts: [{ stage: stages[0], amountPi: escrowSharePi }],
    };
  }

  const survival90Stroops = toStroops(
    floorToStroops(escrowSharePi / 2),
  );
  const clamped90 = Math.min(survival90Stroops, escrowStroops);
  const survival365Stroops = escrowStroops - clamped90;

  return {
    amountPi: amount,
    potSharePi: potStroops / STROOP_SCALE,
    escrowSharePi,
    stageAmounts: [
      { stage: "SURVIVAL_90D", amountPi: clamped90 / STROOP_SCALE },
      { stage: "SURVIVAL_365D", amountPi: survival365Stroops / STROOP_SCALE },
    ],
  };
}

export function determineRemainingSurvivalStages(
  milestones: readonly TreeAdoptionMilestone[],
  treeStatus?: string | null,
): SurvivalStage[] {
  if (treeStatus === "MATURED") {
    return [];
  }

  const settled = new Set<string>();
  for (const milestone of milestones) {
    if (SETTLED_MILESTONE_STATUSES.has(milestone.status)) {
      settled.add(milestone.stage);
    }
  }
  return SURVIVAL_STAGES.filter((stage) => !settled.has(stage));
}

function hasAtMostSevenDecimals(amount: number): boolean {
  const scaled = amount * STROOP_SCALE;
  return Math.abs(scaled - Math.round(scaled)) <= DECIMAL_TOLERANCE;
}

function validateAmount(
  amountPi: number,
  min: number,
  max: number,
): AdoptionRuleFailure | null {
  if (
    typeof amountPi !== "number" ||
    !Number.isFinite(amountPi) ||
    amountPi < min ||
    amountPi > max
  ) {
    return failure(
      "invalid_amount",
      400,
      `Amount must be between ${min} and ${max} Pi`,
    );
  }
  if (!hasAtMostSevenDecimals(amountPi)) {
    return failure(
      "invalid_amount",
      400,
      "Amount supports at most 7 decimal places",
    );
  }
  return null;
}

function validateDedication(
  dedication: string | null | undefined,
): AdoptionRuleResult<{ dedication: string | null }> {
  if (dedication === null || dedication === undefined) {
    return { ok: true, dedication: null };
  }
  if (typeof dedication !== "string") {
    return failure("invalid_dedication", 400, "Dedication must be text");
  }
  const trimmed = dedication.trim();
  if (trimmed.length > adoptionConfig.maxDedicationLength) {
    return failure(
      "invalid_dedication",
      400,
      `Dedication must be at most ${adoptionConfig.maxDedicationLength} characters`,
    );
  }
  return { ok: true, dedication: trimmed.length > 0 ? trimmed : null };
}

export function isTreeAdoptable(tree: TreeAdoptionTarget): boolean {
  if (tree.archivedAt !== null && tree.archivedAt !== undefined) {
    return false;
  }
  if (tree.isAuthentic !== true) {
    return false;
  }
  if (!ADOPTABLE_TREE_STATUSES.has(tree.status)) {
    return false;
  }
  if (
    (tree.milestones ?? []).some(
      (milestone) =>
        milestone.stage === "PLANTING" &&
        milestone.status === "VERIFIED_FAKE",
    )
  ) {
    return false;
  }
  return true;
}

export function validateTreeAdoptionDraft(
  input: TreeAdoptionDraftInput,
): AdoptionRuleResult<ValidatedTreeAdoptionDraft> {
  const { adopterUserId, tree, amountPi, dedication } = input;

  if (!tree) {
    return failure("tree_not_found", 404, "Tree not found");
  }

  if (tree.planterId === adopterUserId) {
    return failure(
      "self_adoption",
      403,
      "You cannot adopt a tree you planted",
    );
  }

  if (!isTreeAdoptable(tree)) {
    return failure(
      "tree_not_adoptable",
      409,
      "Tree is not eligible for adoption",
    );
  }

  const amountFailure = validateAmount(
    amountPi,
    adoptionConfig.treeMinPi,
    adoptionConfig.treeMaxPi,
  );
  if (amountFailure) {
    return amountFailure;
  }

  const dedicationResult = validateDedication(dedication);
  if (!dedicationResult.ok) {
    return dedicationResult;
  }

  const normalizedAmount = roundToStroops(amountPi);
  const remainingStages = determineRemainingSurvivalStages(
    tree.milestones ?? [],
    tree.status,
  );
  const split = computeTreeAdoptionSplit(normalizedAmount, remainingStages);

  return {
    ok: true,
    adopterUserId,
    treeId: tree.id,
    planterId: tree.planterId,
    amountPi: normalizedAmount,
    dedication: dedicationResult.dedication,
    remainingStages,
    split,
  };
}

export function validateHexAdoptionDraft(
  input: HexAdoptionDraftInput,
): AdoptionRuleResult<ValidatedHexAdoptionDraft> {
  const { h3Res8, amountPi, dedication } = input;

  if (
    typeof h3Res8 !== "string" ||
    !isValidCell(h3Res8) ||
    getResolution(h3Res8) !== 8
  ) {
    return failure(
      "invalid_h3_cell",
      400,
      "A valid H3 resolution 8 cell is required",
    );
  }

  const amountFailure = validateAmount(
    amountPi,
    adoptionConfig.hexMinPi,
    adoptionConfig.hexMaxPi,
  );
  if (amountFailure) {
    return amountFailure;
  }

  const dedicationResult = validateDedication(dedication);
  if (!dedicationResult.ok) {
    return dedicationResult;
  }

  const normalizedAmount = roundToStroops(amountPi);

  return {
    ok: true,
    h3Res8,
    amountPi: normalizedAmount,
    potSharePi: normalizedAmount,
    dedication: dedicationResult.dedication,
  };
}
