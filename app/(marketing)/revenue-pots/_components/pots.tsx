import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, CalendarClock, Coins } from "lucide-react";

import {
  getActiveRewardEpoch,
  getPublicOpenPots,
  getReservedEpochClaimsPi,
} from "@/lib/queries";
import { computePotProgressPercent } from "@/lib/queries/rules";
import { DepotCourse } from "@/components/marketing/depot-primitives";
import { epochEconomyConfig } from "@/config/rules";
import {
  policingRewardPot,
  referralRewardPot,
  treeRewardPot,
} from "@/lib/pots/constants";
import { EpochCountdown } from "./epoch-countdown";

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
    epochEconomyConfig.potReleaseFraction * 100,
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
      <DepotCourse tone="calico" seamTop={false} className="py-10 sm:py-14">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="depot-display break-words text-[clamp(2.6rem,8vw,4.5rem)] font-extrabold text-[var(--depot-calico-ink)]">
              Open Pi Pools
            </h1>
            <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-[var(--depot-calico-muted)] sm:text-base">
              See every Pi balance live. Donations and 1 Pi Supporter
              subscriptions split 100% across four public pools that pay
              confirmed planting and checking work every{" "}
              {epochEconomyConfig.epochDurationDays} days.
            </p>
            <Link
              href="/docs/points-and-rewards"
              className="depot-label mt-4 inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-green)] underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-green)]"
            >
              <span>Want the exact payout rules? Read the full Docs</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="depot-weave-green min-w-0 max-w-full px-6 py-5 text-[var(--depot-on-green)] sm:shrink-0">
            <p className="depot-label flex items-center gap-1.5 text-xs font-bold text-[var(--depot-on-green-muted)]">
              <Coins
                aria-hidden="true"
                className="h-3.5 w-3.5 text-[var(--depot-yellow)]"
              />
              Total in Open Pools
            </p>
            <p className="depot-display mt-1 break-words text-4xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-5xl">
              π {totalBalance.toFixed(2)}
            </p>
            {reservedClaimsPi > 0 ? (
              <p className="mt-2 max-w-[34ch] text-xs leading-relaxed text-[var(--depot-on-green-muted)] tabular-nums">
                Plus π {formatBudget(reservedClaimsPi)} reserved for open cycle
                claims
              </p>
            ) : null}
          </div>
        </div>
      </DepotCourse>

      <DepotCourse tone="green" className="py-10 sm:py-14">
        <section
          aria-labelledby="active-reward-epoch-heading"
          className="mb-6 border border-[#ffd200]/45 bg-[#09271f]/60 p-5"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <CalendarClock
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 text-[var(--depot-yellow)]"
                />
                <h2
                  id="active-reward-epoch-heading"
                  className="depot-display min-w-0 break-words text-2xl font-bold text-[var(--depot-on-green)] sm:text-3xl"
                >
                  {activeEpoch
                    ? `Payout Cycle #${activeEpoch.epochNumber}`
                    : "Payout Cycle #1 has not opened yet"}
                </h2>
              </div>
              <p className="max-w-[62ch] text-sm leading-relaxed text-[var(--depot-on-green-muted)]">
                {activeEpoch
                  ? `Every ${epochEconomyConfig.epochDurationDays} days, up to ${releasePct}% of each active pool becomes available for confirmed planting and checking work. The rest stays in the pool for later cycles.`
                  : `Payout cycles open once the first pools are funded. Each ${epochEconomyConfig.epochDurationDays}-day cycle releases up to ${releasePct}% of each active pool based on confirmed work.`}
              </p>
            </div>

            {activeEpoch ? (
              <div className="min-w-0 max-w-full border border-[#ffd200]/45 px-4 py-3 text-[var(--depot-on-green)] lg:shrink-0">
                <p className="depot-label break-words text-xs font-bold text-[var(--depot-on-green-muted)] tabular-nums">
                  Cycle #{activeEpoch.epochNumber} ends{" "}
                  {format(activeEpoch.endsAt, "PPP p")}
                </p>
                <p className="depot-display mt-1 break-words text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-3xl">
                  <EpochCountdown endsAt={activeEpoch.endsAt.toISOString()} />
                </p>
              </div>
            ) : null}
          </div>

          {activeEpoch ? (
            <dl className="mt-5 grid gap-3 sm:grid-cols-3">
              {epochPools.map((pool) => (
                <div
                  key={pool.key}
                  className="border border-[#ffd200]/30 bg-[#071b15] p-4"
                >
                  <dt className="depot-label text-xs font-bold text-[var(--depot-on-green-muted)]">
                    {pool.label} payout this cycle
                  </dt>
                  <dd className="depot-display mt-1 text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                    π {formatBudget(pool.budgetPi)}
                  </dd>
                  <dd className="mt-1 text-xs text-[var(--depot-on-green-muted)] tabular-nums">
                    Up to {releasePct}% of {pool.potName}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </section>

        {sortedPots.length > 0 ? (
          <ul className="grid gap-4 md:grid-cols-2">
            {sortedPots.map((pot) => {
              const barValue = computePotProgressPercent(
                pot.balance,
                totalBalance
              );
              const sharePct = pot.revenueFraction * 100;
              return (
                <li
                  key={pot.name}
                  className="flex min-w-0 flex-col justify-between border border-[#ffd200]/45 bg-[#09271f]/60 p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="depot-display min-w-0 break-words text-2xl font-bold text-[var(--depot-on-green)]">
                      {pot.name}
                    </h2>
                    <span className="depot-label shrink-0 border border-[#ffd200]/45 px-2 py-0.5 text-xs font-bold text-[var(--depot-yellow)] tabular-nums">
                      {sharePct.toFixed(1)}%
                    </span>
                  </div>

                  <div className="mt-6">
                    <p className="depot-display break-words text-3xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-4xl">
                      π {pot.balance.toFixed(2)}
                    </p>
                    <p className="mt-1 break-words text-xs text-[var(--depot-on-green-muted)] tabular-nums">
                      {sharePct.toFixed(1)}% of new Pi ·{" "}
                      {barValue.toFixed(1)}% of open pools
                    </p>
                    <div className="mt-3 h-2.5 w-full bg-[#071b15]">
                      <div
                        className="h-full bg-[var(--depot-yellow)]"
                        style={{ width: `${Math.max(0, Math.min(100, barValue))}%` }}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="border border-dashed border-[#ffd200]/45 p-8 text-center text-sm text-[var(--depot-on-green-muted)]">
            No public Pi pools are open right now. Check back shortly.
          </div>
        )}
      </DepotCourse>
    </>
  );
}
