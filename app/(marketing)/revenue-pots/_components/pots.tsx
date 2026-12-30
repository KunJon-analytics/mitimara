import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, CalendarClock, Coins } from "lucide-react";

import { EpochCountdown } from "./epoch-countdown";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { epochEconomyConfig } from "@/config/rules";
import {
  policingRewardPot,
  referralRewardPot,
  treeRewardPot,
} from "@/lib/pots/constants";
import {
  getActiveRewardEpoch,
  getPublicOpenPots,
  getReservedEpochClaimsPi,
} from "@/lib/queries";
import { computePotProgressPercent } from "@/lib/queries/rules";

function formatBudget(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return "0.00";
  }
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export default async function Pots() {
  const [pots, activeEpoch, reservedClaimsPi] = await Promise.all([
    getPublicOpenPots(),
    getActiveRewardEpoch(),
    getReservedEpochClaimsPi(),
  ]);
  const sortedPots = [...pots].sort(
    (a, b) => b.revenueFraction - a.revenueFraction
  );
  const totalBalance = sortedPots.reduce((sum, pot) => sum + pot.balance, 0);
  const releasePct = Math.round(
    epochEconomyConfig.potReleaseFraction * 100
  );

  const epochPools = activeEpoch
    ? [
        {
          key: "WORK",
          label: "Planter & Verifier",
          potName: treeRewardPot.name as string,
          budgetPi: activeEpoch.workBudgetPi,
        },
        {
          key: "POLICING",
          label: "Community Policing",
          potName: policingRewardPot.name as string,
          budgetPi: activeEpoch.policingBudgetPi,
        },
        {
          key: "REFERRAL",
          label: "Referral",
          potName: referralRewardPot.name as string,
          budgetPi: activeEpoch.referralBudgetPi,
        },
      ]
    : [];

  return (
    <>
      <section className="border-b border-border bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <h1 className="break-words font-serif text-[clamp(2.5rem,7vw,4.5rem)] font-semibold leading-[1.06] tracking-[-0.025em] text-foreground [text-wrap:balance]">
                Open Pi Pools
              </h1>
              <p className="mt-3 max-w-[54ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
                See every Pi balance live. Donations and 1 Pi Supporter
                subscriptions split 100% across four public pools that pay
                confirmed planting and checking work every{" "}
                {epochEconomyConfig.epochDurationDays} days.
              </p>
              <Link
                href="/docs/points-and-rewards"
                className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Want the exact payout rules? Read the full Docs
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>

            <Card className="flex min-w-0 max-w-full flex-col gap-1 p-5 sm:shrink-0 sm:p-6">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Coins
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-primary"
                />
                Total in Open Pools
              </p>
              <p className="break-words font-serif text-3xl font-semibold tabular-nums text-foreground sm:text-4xl">
                π {totalBalance.toFixed(2)}
              </p>
              {reservedClaimsPi > 0 ? (
                <p className="max-w-[34ch] text-xs leading-relaxed text-muted-foreground tabular-nums">
                  Plus π {formatBudget(reservedClaimsPi)} reserved for open
                  cycle claims
                </p>
              ) : null}
            </Card>
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
          <section
            aria-labelledby="active-reward-epoch-heading"
            className="mb-6"
          >
            <Card className="flex flex-col gap-5 p-5 sm:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CalendarClock
                      aria-hidden="true"
                      className="size-5 shrink-0 text-primary"
                    />
                    <h2
                      id="active-reward-epoch-heading"
                      className="min-w-0 break-words font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
                    >
                      {activeEpoch
                        ? `Payout Cycle #${activeEpoch.epochNumber}`
                        : "Payout Cycle #1 has not opened yet"}
                    </h2>
                  </div>
                  <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
                    {activeEpoch
                      ? `Every ${epochEconomyConfig.epochDurationDays} days, up to ${releasePct}% of each active pool becomes available for confirmed planting and checking work. The rest stays in the pool for later cycles.`
                      : `Payout cycles open once the first pools are funded. Each ${epochEconomyConfig.epochDurationDays}-day cycle releases up to ${releasePct}% of each active pool based on confirmed work.`}
                  </p>
                </div>

                {activeEpoch ? (
                  <div className="min-w-0 max-w-full rounded-lg border border-border bg-secondary/50 px-4 py-3 lg:shrink-0">
                    <p className="break-words text-xs font-medium text-muted-foreground tabular-nums">
                      Cycle #{activeEpoch.epochNumber} ends{" "}
                      {format(activeEpoch.endsAt, "PPP p")}
                    </p>
                    <p className="mt-1 break-words font-serif text-2xl font-semibold text-foreground tabular-nums sm:text-3xl">
                      <EpochCountdown
                        endsAt={activeEpoch.endsAt.toISOString()}
                      />
                    </p>
                  </div>
                ) : null}
              </div>

              {activeEpoch ? (
                <dl className="grid gap-3 sm:grid-cols-3">
                  {epochPools.map((pool) => (
                    <div
                      key={pool.key}
                      className="flex flex-col gap-1 rounded-lg border border-border bg-secondary/40 p-4"
                    >
                      <dt className="text-xs font-medium text-muted-foreground">
                        {pool.label} payout this cycle
                      </dt>
                      <dd className="font-serif text-2xl font-semibold text-foreground tabular-nums">
                        π {formatBudget(pool.budgetPi)}
                      </dd>
                      <dd className="text-xs text-muted-foreground tabular-nums">
                        Up to {releasePct}% of {pool.potName}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </Card>
          </section>

          {sortedPots.length > 0 ? (
            <ul className="grid gap-4 md:grid-cols-2">
              {sortedPots.map((pot) => {
                const barValue = computePotProgressPercent(
                  pot.balance,
                  totalBalance
                );
                const sharePct = pot.revenueFraction * 100;
                const clampedBarValue = Math.max(
                  0,
                  Math.min(100, barValue)
                );
                return (
                  <li key={pot.name} className="min-w-0">
                    <Card className="flex h-full min-w-0 flex-col justify-between gap-5 p-5 sm:p-6">
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="min-w-0 break-words font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                          {pot.name}
                        </h2>
                        <Badge
                          variant="neutral"
                          className="shrink-0 tabular-nums"
                        >
                          {sharePct.toFixed(1)}%
                        </Badge>
                      </div>

                      <div className="flex flex-col gap-2">
                        <p className="break-words font-serif text-3xl font-semibold text-foreground tabular-nums sm:text-4xl">
                          π {pot.balance.toFixed(2)}
                        </p>
                        <p className="break-words text-xs text-muted-foreground tabular-nums">
                          {sharePct.toFixed(1)}% of new Pi ·{" "}
                          {barValue.toFixed(1)}% of open pools
                        </p>
                        <Progress
                          value={clampedBarValue}
                          className="mt-1"
                          aria-label={`${pot.name} share of open pools`}
                        />
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon" aria-hidden="true">
                  <Coins />
                </EmptyMedia>
                <EmptyTitle>No open pools yet</EmptyTitle>
                <EmptyDescription>
                  No public Pi pools are open right now. Check back shortly.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </section>
    </>
  );
}
