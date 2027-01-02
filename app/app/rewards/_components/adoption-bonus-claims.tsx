"use client";

import { useState } from "react";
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
import { adoptionConfig } from "@/config/rules";
import type { AdoptionRewardData } from "@/lib/validations/epoch-rewards";
import { formatPiAmount } from "./rewards-format";

const ADOPTION_STAGE_META = {
  SURVIVAL_90D: {
    label: "90-day survival bonus",
    description: "Unlocks when the adopted tree passes its 90-day check.",
  },
  SURVIVAL_365D: {
    label: "1-year survival bonus",
    description: "Unlocks when the adopted tree passes its 1-year check.",
  },
} as const;

type AdoptionBonusClaimsProps = {
  adoptionRewards: readonly AdoptionRewardData[];
  claimingRewardId: string | null;
  onClaimReward: (rewardId: string) => void;
};

function adoptionStatusMeta(reward: AdoptionRewardData) {
  switch (reward.status) {
    case "CLAIMABLE":
      return { label: "Ready to claim", tone: "success" as const };
    case "LOCKED":
      return { label: "Locked", tone: "warning" as const };
    case "CLAIMED":
      return { label: "Claimed", tone: "info" as const };
    case "SWEPT_TO_POTS":
      return { label: "Swept to rewards pot", tone: "neutral" as const };
    default:
      return { label: "Unavailable", tone: "neutral" as const };
  }
}

export function AdoptionBonusClaims({
  adoptionRewards,
  claimingRewardId,
  onClaimReward,
}: AdoptionBonusClaimsProps) {
  const [nowMs] = useState(() => Date.now());
  const treePotPct = Math.round(adoptionConfig.treePotFraction * 100);
  const escrowPct = Math.round(adoptionConfig.treeEscrowFraction * 100);
  const claimableCount = adoptionRewards.filter(
    (reward) => reward.status === "CLAIMABLE" && reward.amountPi > 0,
  ).length;
  const hasClaimableItems = claimableCount > 0;

  return (
    <section
      aria-labelledby="adoption-bonus-claims-heading"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="adoption-bonus-claims-heading"
          className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground"
        >
          Adoption Survival Bonuses
        </h2>
        <InfoPopover
          label="How adoption survival bonuses work"
          title="Adoption survival bonuses"
          align="start"
        >
          <p>
            When someone adopts your tree, {treePotPct}% goes to open pots and{" "}
            {escrowPct}% is held as a planter survival bonus. It unlocks after
            the tree passes its 90-day and 1-year checks.
          </p>
        </InfoPopover>
      </div>

      <CollapsibleSection
        title="Your adoption bonuses"
        summary={
          adoptionRewards.length === 0
            ? "None yet"
            : `${adoptionRewards.length} bonus${
                adoptionRewards.length === 1 ? "" : "es"
              }${hasClaimableItems ? ` · ${claimableCount} ready` : ""}`
        }
        badge={
          hasClaimableItems ? (
            <StatusBadge tone="success">Ready to claim</StatusBadge>
          ) : undefined
        }
        defaultOpen={hasClaimableItems}
      >
        {adoptionRewards.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-background px-6 py-8 text-center">
            <div
              className="flex size-12 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"
              aria-hidden="true"
            >
              <Sprout className="size-5" />
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="font-sans text-lg font-bold leading-none tracking-[-0.015em] text-foreground">
                No adoption bonuses yet
              </h3>
              <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">
                When a guardian adopts one of your trees, survival bonuses
                appear here after each verified tree check.
              </p>
            </div>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {adoptionRewards.map((reward) => {
              const stageMeta = ADOPTION_STAGE_META[reward.stage];
              const statusMeta = adoptionStatusMeta(reward);
              const isClaiming = claimingRewardId === reward.id;
              const canClaim =
                reward.status === "CLAIMABLE" && reward.amountPi > 0;
              const statusExplanation =
                reward.status === "CLAIMABLE"
                  ? "Ready to claim. Click Claim Bonus to send the Pi transfer directly to your wallet."
                  : reward.status === "LOCKED"
                    ? "This bonus stays locked until the tree passes its survival check."
                    : reward.status === "SWEPT_TO_POTS"
                      ? "The tree failed verification, so this bonus was swept to the Planter / Verifier Rewards Pot."
                      : "Claimed. The Pi payout was sent to your wallet.";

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
                          label={`About this ${statusMeta.label.toLowerCase()} bonus`}
                          title={statusMeta.label}
                          align="start"
                        >
                          <p>{statusExplanation}</p>
                        </InfoPopover>
                      </div>
                      <p className="break-words text-sm font-medium text-foreground">
                        {reward.treeName}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <TreePine className="size-3.5" aria-hidden="true" />
                          {stageMeta.description}
                        </span>
                        {reward.status === "LOCKED" ? (
                          <span>
                            {reward.unlockedAt
                              ? `Unlocked ${reward.unlockedAt.toISOString().slice(0, 10)}`
                              : "Waiting for the verified tree check"}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    <div className="min-w-0 break-words sm:shrink-0 sm:text-right">
                      <p className="text-xs text-muted-foreground">
                        {reward.status === "CLAIMED"
                          ? "Claimed amount"
                          : "Survival bonus"}
                      </p>
                      <p className="font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
                        π {formatPiAmount(reward.amountPi)}
                      </p>
                      {reward.unlockedAt ? (
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                          Unlocked{" "}
                          {reward.unlockedAt.getTime() <= nowMs
                            ? "and ready"
                            : "soon"}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {canClaim || reward.status === "CLAIMED" ? (
                    <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-end">
                      {canClaim ? (
                        <Button
                          type="button"
                          className="min-h-11 w-full shrink-0 sm:w-auto"
                          disabled={claimingRewardId !== null}
                          onClick={() => onClaimReward(reward.id)}
                        >
                          {isClaiming ? (
                            <>
                              <Loader2
                                className="size-4 animate-spin"
                                aria-hidden="true"
                              />
                              Claiming bonus...
                            </>
                          ) : (
                            "Claim Bonus"
                          )}
                        </Button>
                      ) : null}
                      {reward.status === "CLAIMED" ? (
                        <ProofCardShareButton
                          kind="payout"
                          payoutKind="epoch"
                          label={`${reward.treeName} · ${stageMeta.label}`}
                          amountPi={reward.amountPi}
                          claimedAt={reward.claimedAt}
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
