"use client";

import { useState } from "react";
import { format } from "date-fns";
import {
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
  Sprout,
  TreePine,
} from "lucide-react";

import {
  CollapsibleSection,
  InfoPopover,
} from "@/components/app/info-surface";
import { StatusBadge } from "@/components/app/operate-primitives";
import { ProofCardShareButton } from "@/components/share/proof-card-share-button";
import { Button } from "@/components/ui/button";
import {
  survivalEscrowConfig,
  localBountyLogicConfig,
} from "@/config/rules";
import type { TrancheRewardData } from "@/lib/validations/epoch-rewards";
import {
  formatPiAmount,
  TRANCHE_STAGE_META,
} from "./rewards-format";

type TrancheClaimsProps = {
  trancheRewards: readonly TrancheRewardData[];
  claimingTrancheId: string | null;
  onClaimTranche: (trancheRewardId: string) => void;
};

function trancheStatusMeta(reward: TrancheRewardData, nowMs: number) {
  switch (reward.status) {
    case "CLAIMABLE":
      return { label: "Ready to claim", tone: "success" as const };
    case "LOCKED":
      return {
        label:
          reward.unlockDate.getTime() <= nowMs ? "Finalizing" : "Not open yet",
        tone: "warning" as const,
      };
    case "SWEPT":
      return { label: "Returned to pool", tone: "neutral" as const };
    case "CLAIMED":
      return { label: "Claimed", tone: "info" as const };
    default:
      return { label: "Unavailable", tone: "neutral" as const };
  }
}

export function TrancheClaims({
  trancheRewards,
  claimingTrancheId,
  onClaimTranche,
}: TrancheClaimsProps) {
  const [nowMs] = useState(() => Date.now());
  const plantingPct = Math.round(
    survivalEscrowConfig.trancheFractions.PLANTING * 100,
  );
  const survival90Pct = Math.round(
    survivalEscrowConfig.trancheFractions.SURVIVAL_90D * 100,
  );
  const survival365Pct = Math.round(
    survivalEscrowConfig.trancheFractions.SURVIVAL_365D * 100,
  );
  const taxPct = Math.round(localBountyLogicConfig.tax * 100);
  const claimableCount = trancheRewards.filter(
    (reward) => reward.claimable,
  ).length;
  const hasClaimableItems = claimableCount > 0;

  return (
    <section
      aria-labelledby="tranche-claims-heading"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="tranche-claims-heading"
          className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground"
        >
          Staged Local Bounty Payouts
        </h2>
        <InfoPopover
          label="How staged Local Bounty payouts work"
          title="Staged payouts"
          align="start"
          docsHref="/docs/local-bounties-and-escrow"
          docsLabel="Local Bounties and escrow rules"
        >
          <p>
            Local Bounties of {survivalEscrowConfig.defaultMinPi} Pi or more
            pay out in three stages. After the {taxPct}% fee, the pool splits{" "}
            {plantingPct}% for planting, {survival90Pct}% for trees still alive
            at 90 days, and {survival365Pct}% for trees still alive at 1 year.
            Each stage opens at the Local Bounty end date,{" "}
            {survivalEscrowConfig.day90UnlockOffsetDays} days later, and{" "}
            {survivalEscrowConfig.day365UnlockOffsetDays} days later.
          </p>
        </InfoPopover>
      </div>

      <CollapsibleSection
        title="Your staged payouts"
        summary={
          trancheRewards.length === 0
            ? "None yet"
            : `${trancheRewards.length} payout${
                trancheRewards.length === 1 ? "" : "s"
              }${hasClaimableItems ? ` · ${claimableCount} ready` : ""}`
        }
        badge={
          hasClaimableItems ? (
            <StatusBadge tone="success">Ready to claim</StatusBadge>
          ) : undefined
        }
        defaultOpen={hasClaimableItems}
      >
        {trancheRewards.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-background px-6 py-8 text-center">
            <div
              className="flex size-12 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"
              aria-hidden="true"
            >
              <Sprout className="size-5" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="font-sans text-lg font-bold leading-none tracking-[-0.015em] text-foreground">
                No staged payouts yet
              </h3>
              <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">
                Join or create a Local Bounty of{" "}
                {survivalEscrowConfig.defaultMinPi} Pi or more to earn staged Pi
                payouts tied to planting and tree survival.
              </p>
            </div>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {trancheRewards.map((reward) => {
              const stageMeta = TRANCHE_STAGE_META[reward.stage];
              const statusMeta = trancheStatusMeta(reward, nowMs);
              const isFinalizing =
                reward.status === "LOCKED" &&
                reward.unlockDate.getTime() <= nowMs;
              const isClaiming = claimingTrancheId === reward.id;
              const displayAmount = reward.isClaimed
                ? (reward.claimedAmount ?? reward.estimatedAmountPi)
                : reward.estimatedAmountPi;
              const statusExplanation = reward.claimable
                ? "Ready to claim. Click Claim Payout to send the Pi transfer directly to your wallet."
                : reward.status === "LOCKED"
                  ? isFinalizing
                    ? (reward.reason ??
                      "Payouts open once all trees in this stage finish verification.")
                    : `${stageMeta.description} Opens ${format(
                        reward.unlockDate,
                        "PPP",
                      )}.`
                  : reward.status === "SWEPT"
                    ? "No trees in this stage survived, so the Pi went back to the Planter / Verifier Rewards pool."
                    : reward.status === "CLAIMED"
                      ? "Claimed. The Pi payout was sent to your wallet."
                      : (reward.reason ??
                        "This payout is not ready to claim right now.");

              return (
                <li
                  key={reward.id}
                  className="flex flex-col min-w-0 rounded-xl border border-border bg-background p-4 gap-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex flex-col min-w-0 gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-sans text-lg font-bold leading-none tracking-[-0.015em] text-foreground">
                          {stageMeta.label}
                        </h3>
                        <StatusBadge
                          tone={statusMeta.tone}
                          icon={
                            reward.status === "CLAIMED" ? (
                              <CheckCircle2 />
                            ) : reward.status === "CLAIMABLE" ? (
                              <ShieldCheck />
                            ) : (
                              <Clock />
                            )
                          }
                        >
                          {statusMeta.label}
                        </StatusBadge>
                        <InfoPopover
                          label={`About this ${statusMeta.label.toLowerCase()} payout`}
                          title={statusMeta.label}
                          align="start"
                        >
                          <p>{statusExplanation}</p>
                        </InfoPopover>
                      </div>
                      <p className="break-words text-sm font-medium text-foreground">
                        {reward.bountyTitle}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <TreePine className="size-3.5" aria-hidden="true" />
                          {reward.treesPlanted} planted · {reward.treesVerified}{" "}
                          verified
                        </span>
                        {isFinalizing ? null : (
                          <span>
                            Opens {format(reward.unlockDate, "PPP")}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="min-w-0 break-words sm:shrink-0 sm:text-right">
                      <p className="text-xs text-muted-foreground">
                        {reward.isClaimed
                          ? "Claimed amount"
                          : "Estimated payout"}
                      </p>
                      <p className="font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
                        π {formatPiAmount(displayAmount)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        Stage budget π {formatPiAmount(reward.trancheBudgetPi)}
                      </p>
                    </div>
                  </div>

                  {reward.claimable || reward.status === "CLAIMED" ? (
                    <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-end">
                      {reward.claimable ? (
                        <Button
                          type="button"
                          className="min-h-11 w-full shrink-0 sm:w-auto"
                          disabled={claimingTrancheId !== null}
                          onClick={() => onClaimTranche(reward.id)}
                        >
                          {isClaiming ? (
                            <>
                              <Loader2
                                className="size-4 animate-spin"
                                aria-hidden="true"
                              />
                              Claiming payout...
                            </>
                          ) : (
                            "Claim Payout"
                          )}
                        </Button>
                      ) : null}
                      {reward.status === "CLAIMED" ? (
                        <ProofCardShareButton
                          kind="payout"
                          payoutKind="bounty"
                          label={`${reward.bountyTitle} · ${stageMeta.label}`}
                          amountPi={
                            reward.claimedAmount ?? reward.estimatedAmountPi
                          }
                          className="w-full shrink-0 sm:w-auto"
                        />
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CollapsibleSection>
    </section>
  );
}
