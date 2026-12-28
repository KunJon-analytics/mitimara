import Link from "next/link";
import { ArrowRight, Coins, MapPin, Trees } from "lucide-react";

import {
  epochEconomyConfig,
  localBountyLogicConfig,
  operationalPointsConfig,
  subscriptionConfig,
  survivalEscrowConfig,
} from "@/config/rules";
import { DepotCourse } from "@/components/marketing/depot-primitives";

const releasePct = Math.round(epochEconomyConfig.potReleaseFraction * 100);
const taxPct = Math.round(localBountyLogicConfig.tax * 100);

const cardClass =
  "border-t-2 border-[var(--depot-green)] bg-[var(--depot-calico-band)]/65 p-6 dark:border-[var(--depot-yellow)] dark:bg-[#09271f]/65";
const rowClass =
  "flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4";
const valueClass = "font-bold tabular-nums";

export function PointsSystemExplainer() {
  return (
    <DepotCourse id="how-it-works" tone="prose" className="py-10 sm:py-14">
      <div className="mb-8 max-w-[62ch]">
        <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)] sm:text-5xl">
          How Your Pi Grows Real Trees
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
          Every gift goes to work through open pools. Here is how the money
          moves, when it pays out, and how a local tree drive fits in.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className={cardClass}>
          <div className="flex items-center justify-between gap-3 pb-4">
            <div>
              <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Open Pi Pools
              </h3>
              <p className="text-xs font-semibold text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                Every Pi split in public
              </p>
            </div>
            <Trees
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
            />
          </div>

          <dl className="divide-y divide-dashed divide-[#0e3a2e]/25 text-sm dark:divide-[#ffd200]/25">
            <div className={rowClass}>
              <dt>Planter &amp; Verifier Rewards</dt>
              <dd className={valueClass}>70%</dd>
            </div>
            <div className={rowClass}>
              <dt>Community Policing</dt>
              <dd className={valueClass}>5%</dd>
            </div>
            <div className={rowClass}>
              <dt>Referrals</dt>
              <dd className={valueClass}>5%</dd>
            </div>
            <div className={rowClass}>
              <dt>Platform Development</dt>
              <dd className={valueClass}>20%</dd>
            </div>
          </dl>

          <p className="mt-4 text-xs leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
            Every pool balance updates live on the Open Pi Pools page.
          </p>
        </div>

        <div className={cardClass}>
          <div className="flex items-center justify-between gap-3 pb-4">
            <div>
              <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Payouts Every {epochEconomyConfig.epochDurationDays} Days
              </h3>
              <p className="text-xs font-semibold text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                Confirmed work gets paid
              </p>
            </div>
            <Coins
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
            />
          </div>

          <dl className="divide-y divide-dashed divide-[#0e3a2e]/25 text-sm dark:divide-[#ffd200]/25">
            <div className={rowClass}>
              <dt>Cycle length</dt>
              <dd className={valueClass}>
                {epochEconomyConfig.epochDurationDays} days
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Active pool released</dt>
              <dd className={valueClass}>Up to {releasePct}%</dd>
            </div>
            <div className={rowClass}>
              <dt>Who gets paid</dt>
              <dd className={valueClass}>Planters and nearby checkers</dd>
            </div>
            <div className={rowClass}>
              <dt>Unclaimed rewards</dt>
              <dd className={valueClass}>
                Back to the pool after {epochEconomyConfig.claimExpiryDays} days
              </dd>
            </div>
          </dl>

          <p className="mt-4 text-xs leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
            Fair caps keep payouts spread across real people instead of one
            large earner.
          </p>
        </div>

        <div className={cardClass}>
          <div className="flex items-center justify-between gap-3 pb-4">
            <div>
              <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Sponsor a Local Tree Drive
              </h3>
              <p className="text-xs font-semibold text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                Fund one place and season
              </p>
            </div>
            <MapPin
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
            />
          </div>

          <dl className="divide-y divide-dashed divide-[#0e3a2e]/25 text-sm dark:divide-[#ffd200]/25">
            <div className={rowClass}>
              <dt>Cost to start</dt>
              <dd className={valueClass}>
                {localBountyLogicConfig.minCreatorPoints} operational points
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Deposit fee to open pools</dt>
              <dd className={valueClass}>{taxPct}%</dd>
            </div>
            <div className={rowClass}>
              <dt>Payout stages</dt>
              <dd className={valueClass}>Planting, 90 days, 1 year</dd>
            </div>
            <div className={rowClass}>
              <dt>Staged payouts from</dt>
              <dd className={valueClass}>
                {survivalEscrowConfig.defaultMinPi} Pi
              </dd>
            </div>
            <div className={rowClass}>
              <dt>Smaller drives</dt>
              <dd className={valueClass}>Simple quick payout</dd>
            </div>
          </dl>

          <p className="mt-4 text-xs leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
            Sponsors choose the area and dates. Rewards release as trees are
            planted and pass each check-in.
          </p>
        </div>
      </div>

      <div className="depot-weave-green mt-8 p-6 text-[var(--depot-on-green)] sm:p-8">
        <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)]">
          1 Pi Supporter
        </h3>
        <p className="mt-1.5 max-w-[60ch] text-sm text-[var(--depot-on-green-muted)]">
          A separate monthly perk. One-time gifts add no points.
        </p>

        <div className="mt-5 grid gap-4 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center">
          <div className="flex items-center gap-3 border border-[#ffd200]/40 bg-[#09271f]/60 p-4">
            <Coins
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-yellow)]"
            />
            <div>
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                {subscriptionConfig.fee} Pi
              </p>
              <p className="text-xs text-[var(--depot-on-green-muted)]">
                Splits 100% across the four open pools
              </p>
            </div>
          </div>

          <ArrowRight
            aria-hidden="true"
            className="hidden h-5 w-5 text-[var(--depot-yellow)] md:block"
          />

          <div className="flex items-center gap-3 border border-[#ffd200]/40 bg-[#09271f]/60 p-4">
            <div>
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                +{subscriptionConfig.userPointsPerPi} activity points
              </p>
              <p className="text-xs text-[var(--depot-on-green-muted)]">
                {operationalPointsConfig.supporterDurationDays}-day Supporter
                badge
              </p>
            </div>
          </div>

          <ArrowRight
            aria-hidden="true"
            className="hidden h-5 w-5 text-[var(--depot-yellow)] md:block"
          />

          <div className="flex items-center gap-3 border border-[#ffd200]/40 bg-[#09271f]/60 p-4">
            <Trees
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-yellow)]"
            />
            <div>
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                {operationalPointsConfig.supporterFreeAiRecs} free AI tree tips
              </p>
              <p className="text-xs text-[var(--depot-on-green-muted)]">
                Zero reward-share dilution
              </p>
            </div>
          </div>
        </div>

        <p className="mt-5 max-w-[70ch] text-xs leading-relaxed text-[var(--depot-on-green-muted)]">
          One-time donations do not add points. Only the 1 Pi Supporter
          subscription adds the activity points above, and it adds no reward
          shares. Activity points help keep spam out and never convert to Pi.
        </p>

        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-dashed border-[#ffd200]/25 pt-4 text-xs font-bold">
          <Link
            href="/docs/points-and-rewards"
            className="depot-label inline-flex items-center gap-1 text-[var(--depot-yellow)] underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
          >
            <span>Full points and rewards rules</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            href="/docs/local-bounties-and-escrow"
            className="depot-label inline-flex items-center gap-1 text-[var(--depot-yellow)] underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
          >
            <span>Local drive and escrow rules</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </DepotCourse>
  );
}
