import Link from "next/link";
import { ArrowRight, Coins, MapPin, Trees } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  epochEconomyConfig,
  localBountyLogicConfig,
  operationalPointsConfig,
  subscriptionConfig,
  survivalEscrowConfig,
} from "@/config/rules";

const releasePct = Math.round(epochEconomyConfig.potReleaseFraction * 100);
const taxPct = Math.round(localBountyLogicConfig.tax * 100);

const rowClass =
  "flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4";
const valueClass = "font-medium tabular-nums text-foreground";

export function PointsSystemExplainer() {
  return (
    <section id="how-it-works" className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-8 flex max-w-[62ch] flex-col gap-2">
          <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            How your Pi grows real trees
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every gift goes to work through open pools. Here is how the money
            moves, when it pays out, and how a local tree drive fits in.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="flex flex-col gap-4 p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
                  Open Pi Pools
                </h3>
                <p className="text-xs font-medium text-muted-foreground">
                  Every Pi split in public
                </p>
              </div>
              <Trees
                aria-hidden="true"
                className="size-5 shrink-0 text-primary"
              />
            </div>

            <dl className="flex flex-col divide-y divide-border text-sm">
              <div className={rowClass}>
                <dt className="text-muted-foreground">
                  Planter &amp; Verifier Rewards
                </dt>
                <dd className={valueClass}>70%</dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">Community Policing</dt>
                <dd className={valueClass}>5%</dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">Referrals</dt>
                <dd className={valueClass}>5%</dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">Platform Development</dt>
                <dd className={valueClass}>20%</dd>
              </div>
            </dl>

            <p className="text-xs leading-relaxed text-muted-foreground">
              Every pool balance updates live on the Open Pi Pools page.
            </p>
          </Card>

          <Card className="flex flex-col gap-4 p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
                  Payouts Every {epochEconomyConfig.epochDurationDays} Days
                </h3>
                <p className="text-xs font-medium text-muted-foreground">
                  Confirmed work gets paid
                </p>
              </div>
              <Coins
                aria-hidden="true"
                className="size-5 shrink-0 text-primary"
              />
            </div>

            <dl className="flex flex-col divide-y divide-border text-sm">
              <div className={rowClass}>
                <dt className="text-muted-foreground">Cycle length</dt>
                <dd className={valueClass}>
                  {epochEconomyConfig.epochDurationDays} days
                </dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">Active pool released</dt>
                <dd className={valueClass}>Up to {releasePct}%</dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">Who gets paid</dt>
                <dd className={valueClass}>Planters and nearby checkers</dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">Unclaimed rewards</dt>
                <dd className={valueClass}>
                  Back to the pool after {epochEconomyConfig.claimExpiryDays}{" "}
                  days
                </dd>
              </div>
            </dl>

            <p className="text-xs leading-relaxed text-muted-foreground">
              Fair caps keep payouts spread across real people instead of one
              large earner.
            </p>
          </Card>

          <Card className="flex flex-col gap-4 p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
                  Sponsor a Local Tree Drive
                </h3>
                <p className="text-xs font-medium text-muted-foreground">
                  Fund one place and season
                </p>
              </div>
              <MapPin
                aria-hidden="true"
                className="size-5 shrink-0 text-primary"
              />
            </div>

            <dl className="flex flex-col divide-y divide-border text-sm">
              <div className={rowClass}>
                <dt className="text-muted-foreground">Cost to start</dt>
                <dd className={valueClass}>
                  {localBountyLogicConfig.minCreatorPoints} operational points
                </dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">
                  Deposit fee to open pools
                </dt>
                <dd className={valueClass}>{taxPct}%</dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">Payout stages</dt>
                <dd className={valueClass}>Planting, 90 days, 1 year</dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">
                  Staged payouts from
                </dt>
                <dd className={valueClass}>
                  {survivalEscrowConfig.defaultMinPi} Pi
                </dd>
              </div>
              <div className={rowClass}>
                <dt className="text-muted-foreground">Smaller drives</dt>
                <dd className={valueClass}>Simple quick payout</dd>
              </div>
            </dl>

            <p className="text-xs leading-relaxed text-muted-foreground">
              Sponsors choose the area and dates. Rewards release as trees are
              planted and pass each check-in.
            </p>
          </Card>
        </div>

        <Card className="mt-8 flex flex-col gap-5 bg-secondary/60 p-6 sm:p-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                1 Pi Supporter
              </h3>
              <p className="max-w-[60ch] text-sm text-muted-foreground">
                A one-time 1 Pi payment for 30 days of Supporter status. It
                does not renew automatically, and one-time gifts add no points.
              </p>
            </div>
            <Badge variant="pi" className="w-fit">
              One-time 30-day perk
            </Badge>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="flex items-start gap-3 rounded-lg border border-border bg-card p-4">
              <Coins
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 text-primary"
              />
              <div className="flex flex-col gap-1">
                <p className="font-serif text-xl font-semibold tabular-nums text-foreground">
                  {subscriptionConfig.fee} Pi
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Splits 100% across the four open pools
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-lg border border-border bg-card p-4">
              <div className="flex flex-col gap-1">
                <p className="font-serif text-xl font-semibold tabular-nums text-foreground">
                  +{subscriptionConfig.userPointsPerPi} activity points
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {operationalPointsConfig.supporterDurationDays}-day Supporter
                  badge
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-lg border border-border bg-card p-4">
              <Trees
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 text-primary"
              />
              <div className="flex flex-col gap-1">
                <p className="font-serif text-xl font-semibold tabular-nums text-foreground">
                  {operationalPointsConfig.supporterFreeAiRecs} free AI tree
                  tips
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Zero reward-share dilution
                </p>
              </div>
            </div>
          </div>

          <p className="max-w-[70ch] text-xs leading-relaxed text-muted-foreground">
            One-time donations do not add points. Only the one-time 1 Pi
            Supporter payment adds the activity points above, and it adds no
            reward shares. Activity points help keep spam out and never convert
            to Pi.
          </p>

          <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-4 text-sm font-medium">
            <Link
              href="/docs/points-and-rewards"
              className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Full points and rewards rules
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href="/docs/local-bounties-and-escrow"
              className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Local drive and escrow rules
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </Card>
      </div>
    </section>
  );
}
