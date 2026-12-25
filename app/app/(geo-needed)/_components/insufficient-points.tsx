"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import Subscribe from "@/components/payments/subscribe";
import { subscriptionConfig } from "@/config/rules";

type InsufficientPointsProps = {
  title: string;
  bodyText?: string;
  pointsBalance: number;
  minPoints: number;
};

const InsufficientPoints = ({
  minPoints,
  pointsBalance,
  title,
  bodyText,
}: InsufficientPointsProps) => {
  const have = Math.max(0, Math.trunc(pointsBalance) || 0);
  const need = Math.max(1, Math.trunc(minPoints) || 0);
  const shortfall = Math.max(0, need - have);
  const progress = Math.min(100, Math.round((have / need) * 100));
  const actionLabel = bodyText?.trim();
  const modalDescription = actionLabel
    ? `You need ${shortfall} more Ecosystem Points to ${actionLabel}. You have ${have} and need ${need}. Subscribe with ${subscriptionConfig.fee} Pi to receive ${subscriptionConfig.userPointsPerPi} Ecosystem Points.`
    : `You need ${shortfall} more Ecosystem Points for this action. You have ${have} and need ${need}. Subscribe with ${subscriptionConfig.fee} Pi to receive ${subscriptionConfig.userPointsPerPi} Ecosystem Points.`;

  return (
    <section className="mx-auto w-full max-w-xl rounded-sm border border-border bg-card p-5 text-card-foreground sm:p-6">
      <div className="space-y-1.5">
        <h2 className="font-display text-2xl font-extrabold uppercase leading-none tracking-[-0.015em] text-foreground">
          {title}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {actionLabel
            ? `You need more Ecosystem Points to ${actionLabel}.`
            : "You need more Ecosystem Points to continue."}
        </p>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-2">
        <div className="rounded-sm border border-border bg-background p-3">
          <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
            Have
          </dt>
          <dd className="mt-1 font-display text-2xl font-extrabold leading-none tabular-nums text-foreground">
            {have}
          </dd>
        </div>
        <div className="rounded-sm border border-border bg-background p-3">
          <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
            Need
          </dt>
          <dd className="mt-1 font-display text-2xl font-extrabold leading-none tabular-nums text-foreground">
            {need}
          </dd>
        </div>
        <div className="rounded-sm border border-destructive/40 bg-destructive/10 p-3">
          <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
            Shortfall
          </dt>
          <dd className="mt-1 font-display text-2xl font-extrabold leading-none tabular-nums text-destructive">
            {shortfall}
          </dd>
        </div>
      </dl>

      <div className="mt-4 space-y-1.5">
        <div
          role="progressbar"
          aria-label="Ecosystem Points balance toward requirement"
          aria-valuemin={0}
          aria-valuemax={need}
          aria-valuenow={Math.min(have, need)}
          className="h-2.5 w-full overflow-hidden rounded-sm border border-border bg-muted"
        >
          <div
            className="h-full bg-primary"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="text-xs tabular-nums text-muted-foreground">
          {have} of {need} Ecosystem Points
        </p>
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Subscribe
          buttonText="Get Ecosystem Points"
          modalDescription={modalDescription}
          className="w-full sm:w-auto"
        />
        <Button variant="outline" asChild className="w-full sm:w-auto">
          <Link href="/app">Back to Home</Link>
        </Button>
      </div>
    </section>
  );
};

export default InsufficientPoints;
