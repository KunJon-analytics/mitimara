import { format } from "date-fns";
import { BadgeCheck, Coins, Trees, Users } from "lucide-react";

import { MetricTile, StatusBadge } from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { localBountyLogicConfig } from "@/config/rules";
import {
  getTrancheBudgetPi,
  getTrancheUnlockDate,
  type SurvivalTrancheStage,
} from "@/lib/local-bounty/utils";
import { floorToStroops } from "@/lib/payments/rules/u2a";
import { GetBountyHuntDetail } from "@/lib/validations/local-bounty/service";

type StatsTabProps = {
  bountyHunt: GetBountyHuntDetail;
};

const TRANCHE_STAGES: ReadonlyArray<{
  stage: SurvivalTrancheStage;
  label: string;
}> = [
  { stage: "PLANTING", label: "Planting 30%" },
  { stage: "SURVIVAL_90D", label: "90-Day Survival 35%" },
  { stage: "SURVIVAL_365D", label: "1-Year Survival 35%" },
];

function formatDate(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "MMM d, yyyy");
}

function formatPi(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return String(Math.round(value * 1e7) / 1e7);
}

function getTrancheStatusLabel(
  localHunt: NonNullable<GetBountyHuntDetail>,
  stage: SurvivalTrancheStage,
  unlockDate: Date,
  rewards: NonNullable<NonNullable<GetBountyHuntDetail>["trancheRewards"]>,
  now: Date,
): { label: string; tone: "neutral" | "warning" | "success" } {
  if (!localHunt.paymentId) {
    return { label: "Draft", tone: "neutral" };
  }
  const sweptAt =
    stage === "SURVIVAL_90D"
      ? localHunt.survival90SweptAt
      : stage === "SURVIVAL_365D"
        ? localHunt.survival365SweptAt
        : null;
  if (sweptAt) {
    return { label: "Swept to Pot", tone: "neutral" };
  }
  if (now.getTime() < unlockDate.getTime()) {
    return { label: "Locked", tone: "warning" };
  }
  if (rewards.length > 0 && rewards.every((reward) => reward.isClaimed)) {
    return { label: "Claimed", tone: "success" };
  }
  return { label: "Unlocked", tone: "success" };
}

export function StatsTab({ bountyHunt }: StatsTabProps) {
  if (!bountyHunt) {
    return null;
  }

  const totalBounty = Number.isFinite(bountyHunt.totalBounty)
    ? bountyHunt.totalBounty
    : 0;
  const totalTrees = bountyHunt.trees.length;
  const totalParticipants =
    bountyHunt.participantCount ?? bountyHunt._count.participantRewards;
  const verifiedTrees = bountyHunt.trees.filter(
    (tree) => tree.isAuthentic,
  ).length;

  const taxRate = localBountyLogicConfig.tax;
  const tax = floorToStroops(totalBounty * taxRate);
  const netEscrow = floorToStroops(totalBounty - tax);
  const claimed = Number.isFinite(bountyHunt.bountyClaimed ?? 0)
    ? (bountyHunt.bountyClaimed ?? 0)
    : 0;
  const remaining = Math.max(0, floorToStroops(totalBounty - claimed));
  const mode = bountyHunt.mode ?? "QUICK_PLANTING";
  const isSurvivalEscrow = mode === "SURVIVAL_ESCROW";
  const now = new Date();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
        <MetricTile
          label="Trees Planted"
          value={totalTrees}
          sublabel="Active, non-archived Trees"
          icon={<Trees />}
        />
        <MetricTile
          label="Verified Authentic"
          value={verifiedTrees}
          sublabel="Authentic Trees in this Local Bounty"
          icon={<BadgeCheck />}
          accent="success"
        />
        <MetricTile
          label="Participants"
          value={totalParticipants}
          sublabel="Unique Users in this Local Bounty"
          icon={<Users />}
          accent="info"
        />
        <MetricTile
          label="Net Escrow (π)"
          value={`π ${formatPi(netEscrow)}`}
          sublabel={`After ${Math.round(taxRate * 100)}% platform fee`}
          icon={<Coins />}
          accent="primary"
        />
        <MetricTile
          label="Claimed (π)"
          value={`π ${formatPi(claimed)}`}
          sublabel="Platform fee plus paid claims"
          icon={<Coins />}
          accent="warning"
        />
        <MetricTile
          label="Remaining Pi (π)"
          value={`π ${formatPi(remaining)}`}
          sublabel="Still available to claim"
          icon={<Coins />}
          accent="default"
        />
      </div>

      {isSurvivalEscrow ? (
        <Card>
          <CardHeader className="space-y-1">
            <CardTitle className="font-display text-lg font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
              Survival Escrow Tranches
            </CardTitle>
            <CardDescription>
              Budget, unlock date, verified Trees, and claim state for each
              tranche.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border rounded-sm border border-border">
              {TRANCHE_STAGES.map(({ stage, label }) => {
                const budget = getTrancheBudgetPi(totalBounty, taxRate, stage);
                const unlockDate = getTrancheUnlockDate(
                  new Date(bountyHunt.endDate),
                  stage,
                );
                const rewards = (bountyHunt.trancheRewards ?? []).filter(
                  (reward) => reward.stage === stage,
                );
                const verifiedTrees = rewards.reduce(
                  (sum, reward) => sum + reward.treesVerified,
                  0,
                );
                const status = getTrancheStatusLabel(
                  bountyHunt,
                  stage,
                  unlockDate,
                  rewards,
                  now,
                );
                return (
                  <li
                    key={stage}
                    className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-foreground">
                        {label}
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                        π {formatPi(budget)} · Unlocks{" "}
                        {formatDate(unlockDate)} · {verifiedTrees} verified Tree
                        {verifiedTrees === 1 ? "" : "s"}
                      </p>
                    </div>
                    <StatusBadge tone={status.tone} className="w-fit">
                      {status.label}
                    </StatusBadge>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
