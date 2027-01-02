"use client";

import Link from "next/link";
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

import { InfoPopover } from "@/components/app/info-surface";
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
      className="flex flex-col rounded-xl border border-border bg-card p-5 text-card-foreground gap-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="account-rewards-heading"
          className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-card-foreground"
        >
          Trust Level &amp; Points
        </h2>
        <InfoPopover
          label="How Trust Score and points work"
          title="Trust Score and points"
          align="start"
        >
          <p>
            Your Trust Score and points show what you can do: plant, check
            trees, create Local Bounties, and more. Pi rewards are paid
            separately through 28-day cycles and Local Bounty stages.
          </p>
        </InfoPopover>
      </div>

      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col rounded-xl border border-border bg-background p-4 gap-1.5">
          <dt className="flex items-center gap-1.5 font-sans text-xs font-bold text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Trust Level
          </dt>
          <dd className="font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground">
            {formatTrustTier(account.trustTier)}
          </dd>
        </div>

        <div className="flex flex-col rounded-xl border border-border bg-background p-4 gap-1.5">
          <dt className="font-sans text-xs font-bold text-muted-foreground">
            Trust Score
          </dt>
          <dd className="font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
            {account.trustScore}
          </dd>
        </div>

        <div className="flex flex-col rounded-xl border border-border bg-background p-4 gap-1.5">
          <dt className="flex items-center gap-1.5 font-sans text-xs font-bold text-muted-foreground">
            <Coins className="size-3.5" aria-hidden="true" />
            Operational Points
          </dt>
          <dd className="font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
            {account.points}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col rounded-xl border border-border bg-background p-4 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex items-center gap-2 font-sans text-base font-bold leading-none tracking-[-0.015em] text-foreground">
              <HeartHandshake
                className="size-4 text-primary"
                aria-hidden="true"
              />
              Supporter Perks
            </p>
            <InfoPopover
              label="What the one-time Supporter payment includes"
              title="1 Pi Supporter payment"
              align="start"
            >
              <p>
                A one-time {subscriptionConfig.fee} Pi Supporter payment adds{" "}
                <span className="font-semibold text-foreground">
                  +{subscriptionConfig.userPointsPerPi} operational points
                </span>
                , {operationalPointsConfig.supporterDurationDays} days of
                Supporter status, and{" "}
                {operationalPointsConfig.supporterFreeAiRecs} free AI tree tips.
                It does not renew automatically and does not add any reward
                shares.
              </p>
            </InfoPopover>
          </div>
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
          <div className="flex flex-col text-sm text-muted-foreground gap-2">
            <p className="break-words tabular-nums">
              Supporter status active until{" "}
              <span className="font-semibold text-foreground">
                {format(supporterUntil, "PPP p")}
              </span>
              .
            </p>
            <p className="flex items-start gap-1.5 tabular-nums">
              <Sparkles
                className="mt-0.5 size-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>
                Free AI tree tips left:{" "}
                <span className="font-semibold text-foreground">
                  {account.freeAiRecsRemaining}
                </span>
              </span>
            </p>
          </div>
        ) : (
          <div className="flex flex-col text-sm leading-relaxed text-muted-foreground tabular-nums gap-2">
            {account.freeAiRecsRemaining > 0 ? (
              <p className="flex items-start gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-foreground">
                <Sparkles
                  className="mt-0.5 size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  Banked free AI tree tips:{" "}
                  <span className="font-semibold">
                    {account.freeAiRecsRemaining}
                  </span>{" "}
                  — ready once Supporter is active.
                </span>
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Link
                href="/donate"
                className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Activate Supporter on Donate
              </Link>
              <span aria-hidden="true">·</span>
              <Link
                href="/docs/points-and-rewards"
                className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Points and rewards rules
              </Link>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-background p-4 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-sans text-base font-bold leading-none tracking-[-0.015em] text-foreground">
              Free +{refillAmount} Point Top-Up
            </p>
            <InfoPopover
              label="Who can claim the free point top-up"
              title="Free point top-up"
              align="start"
            >
              <p className="tabular-nums">
                If you have fewer than {refillAmount} points, no trees waiting
                for a check, and your trust level is not Restricted, you can
                claim +{refillAmount} points once every{" "}
                {operationalPointsConfig.rescueRefillCooldownDays} days.
              </p>
            </InfoPopover>
          </div>
          {refill.eligible ? (
            <StatusBadge tone="success">Eligible</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">Not eligible</StatusBadge>
          )}
        </div>

        {refill.eligible ? (
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            disabled={claimingRefill}
            onClick={onClaimRefill}
          >
            {claimingRefill ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Claiming top-up...
              </>
            ) : (
              `Claim +${refillAmount} Points`
            )}
          </Button>
        ) : (
          <div className="flex flex-col text-xs leading-relaxed text-muted-foreground gap-1">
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
