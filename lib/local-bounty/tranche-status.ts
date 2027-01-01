import { localBountyLogicConfig } from "@/config/rules";
import { floorToStroops } from "@/lib/payments/rules/u2a";

import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
  type SurvivalTrancheStage,
} from "./utils";

export type BountyTrancheDisplayStatus = Readonly<{
  label:
    | "Draft"
    | "Not open yet"
    | "Finalizing"
    | "Back to rewards pool"
    | "No eligible trees"
    | "Claimed"
    | "Open";
  tone: "neutral" | "warning" | "success";
}>;

export type GetBountyTrancheDisplayStatusInput = {
  paymentId: string | null | undefined;
  stage: SurvivalTrancheStage;
  endDate: Date | string;
  totalBounty: number;
  taxRate?: number;
  taxRateApplied?: number;
  bountyClaimed?: number | null;
  survival90SweptAt?: Date | string | null;
  survival365SweptAt?: Date | string | null;
  trancheRewards?: readonly Readonly<{
    stage: string;
    treesPlanted: number;
    treesVerified: number;
    isClaimed: boolean;
  }>[];
  pendingStageTrees?: Partial<Record<string, number>>;
  now?: Date;
};

export function getBountyTrancheDisplayStatus(
  input: GetBountyTrancheDisplayStatusInput,
): BountyTrancheDisplayStatus {
  const now = input.now ?? new Date();

  if (!input.paymentId) {
    return { label: "Draft", tone: "neutral" };
  }

  if (
    (input.stage === "SURVIVAL_90D" && Boolean(input.survival90SweptAt)) ||
    (input.stage === "SURVIVAL_365D" && Boolean(input.survival365SweptAt))
  ) {
    return { label: "Back to rewards pool", tone: "neutral" };
  }

  const unlockDate = getTrancheUnlockDate(new Date(input.endDate), input.stage);
  if (now.getTime() < unlockDate.getTime()) {
    return { label: "Not open yet", tone: "warning" };
  }

  if ((input.pendingStageTrees?.[input.stage] ?? 0) > 0) {
    return { label: "Finalizing", tone: "warning" };
  }

  const trancheRewards = input.trancheRewards ?? [];
  const stageRewards = trancheRewards.filter(
    (reward) => reward.stage === input.stage,
  );
  const activeRewards = stageRewards.filter(
    (reward) => reward.treesPlanted > 0 || reward.treesVerified > 0,
  );

  if (activeRewards.length > 0) {
    if (activeRewards.every((reward) => reward.isClaimed)) {
      return { label: "Claimed", tone: "success" };
    }
    return { label: "Open", tone: "success" };
  }

  const taxRate =
    input.taxRateApplied ?? input.taxRate ?? localBountyLogicConfig.tax;
  const tax = floorToStroops(input.totalBounty * taxRate);
  const claimed = Number.isFinite(input.bountyClaimed ?? 0)
    ? (input.bountyClaimed ?? 0)
    : 0;
  const remaining = Math.max(0, floorToStroops(input.totalBounty - claimed));
  if (remaining <= 0) {
    return { label: "Back to rewards pool", tone: "neutral" };
  }

  if (input.stage === "PLANTING") {
    const stageBudget = getTrancheBudgetPi(
      input.totalBounty,
      taxRate,
      "PLANTING",
    );
    const hasClaimedOtherStage = trancheRewards.some(
      (reward) => reward.stage !== "PLANTING" && reward.isClaimed,
    );
    if (
      Boolean(input.survival90SweptAt) ||
      Boolean(input.survival365SweptAt) ||
      (!hasClaimedOtherStage &&
        claimed >= floorToStroops(tax + stageBudget) - 1e-7)
    ) {
      return { label: "Back to rewards pool", tone: "neutral" };
    }
  }

  return { label: "No eligible trees", tone: "neutral" };
}
