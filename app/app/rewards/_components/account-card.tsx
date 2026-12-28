"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import {
  CheckCircle2,
  Coins,
  HeartHandshake,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import {
  operationalPointsConfig,
  subscriptionConfig,
} from "@/config/rules";
import type { EpochRewardsData } from "@/lib/validations/epoch-rewards";

type AccountCardProps = {
  account: EpochRewardsData["account"];
  claimingRefill: boolean;
  onClaimRefill: () => void;
};

function formatTrustTier(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

export function AccountCard({
  account,
  claimingRefill,
  onClaimRefill,
}: AccountCardProps) {
  const supporterUntil = account.supporterUntil;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const refill = account.operationalRefill;
  const refillAmount = operationalPointsConfig.rescueRefillAmount;

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const supporterActive =
    supporterUntil !== null && supporterUntil.getTime() > nowMs;

  return (
    <section
      aria-labelledby="account-rewards-heading"
      className="space-y-5 rounded-sm border border-border bg-card p-5 text-card-foreground"
    >
      <div className="space-y-1">
        <h2
          id="account-rewards-heading"
          className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground"
        >
          Trust Tier &amp; Operational Points
        </h2>
        <p className="max-w-2xl break-words text-sm leading-relaxed text-muted-foreground">
          Trust Score and operational Ecosystem Points track your standing and
          access to planting, verification, and Local Bounty actions. Pi
          rewards settle separately through Reward Epochs and Survival Escrow
          tranches.
        </p>
      </div>

      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5 rounded-sm border border-border bg-background p-4">
          <dt className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Trust Tier
          </dt>
          <dd className="font-display text-2xl font-extrabold uppercase leading-none tracking-[-0.015em] text-foreground">
            {formatTrustTier(account.trustTier)}
          </dd>
        </div>

        <div className="space-y-1.5 rounded-sm border border-border bg-background p-4">
          <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
            Trust Score
          </dt>
          <dd className="font-display text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
            {account.trustScore}
          </dd>
        </div>

        <div className="space-y-1.5 rounded-sm border border-border bg-background p-4">
          <dt className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
            <Coins className="h-3.5 w-3.5" aria-hidden="true" />
            Operational Points
          </dt>
          <dd className="font-display text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
            {account.points}
          </dd>
        </div>
      </dl>

      <div className="space-y-3 rounded-sm border border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 font-display text-base font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
            <HeartHandshake className="h-4 w-4 text-primary" aria-hidden="true" />
            Supporter Perks
          </p>
          {supporterActive ? (
            <StatusBadge
              tone="success"
              icon={<CheckCircle2 />}
            >
              Supporter active
            </StatusBadge>
          ) : (
            <StatusBadge tone="neutral">No active Supporter</StatusBadge>
          )}
        </div>

        {supporterActive && supporterUntil ? (
          <div className="space-y-2 text-sm text-muted-foreground">
            <p className="break-words tabular-nums">
              Supporter status active until{" "}
              <span className="font-semibold text-foreground">
                {format(supporterUntil, "PPP p")}
              </span>
              .
            </p>
            <p className="flex items-start gap-1.5 tabular-nums">
              <Sparkles
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>
                Free AI Tree Recommendations remaining:{" "}
                <span className="font-semibold text-foreground">
                  {account.freeAiRecsRemaining}
                </span>
              </span>
            </p>
          </div>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
            A {subscriptionConfig.fee} Pi subscription is a non-dilutive perk:
            it adds +{subscriptionConfig.userPointsPerPi} operational points,{" "}
            {operationalPointsConfig.supporterDurationDays} days of Supporter
            status, and {operationalPointsConfig.supporterFreeAiRecs} free AI
            Tree Recommendations without minting Epoch shares.
          </p>
        )}
      </div>

      <div className="space-y-3 rounded-sm border border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-base font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
            Operational Rescue Refill
          </p>
          {refill.eligible ? (
            <StatusBadge tone="success">Eligible</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">Not eligible</StatusBadge>
          )}
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
          Users below {refillAmount} operational points with no pending Trees
          can claim +{refillAmount} points once every{" "}
          {operationalPointsConfig.rescueRefillCooldownDays} days. Restricted
          accounts are not eligible.
        </p>

        {refill.eligible ? (
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            disabled={claimingRefill}
            onClick={onClaimRefill}
          >
            {claimingRefill ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Claiming refill...
              </>
            ) : (
              `Claim +${refillAmount} Rescue Refill`
            )}
          </Button>
        ) : (
          <div className="space-y-1 text-xs leading-relaxed text-muted-foreground">
            {refill.reason ? <p>{refill.reason}.</p> : null}
            {refill.nextEligibleAt ? (
              <p className="tabular-nums">
                Next eligible:{" "}
                <span className="font-semibold text-foreground">
                  {format(refill.nextEligibleAt, "PPP p")}
                </span>
              </p>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
