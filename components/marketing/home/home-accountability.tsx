import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";

import {
  MIN_POLICING_POINTS,
  POLICING_REWARDS,
  TREE_RECOMMENDATION_COST,
  epochShareWeights,
  treeLogicConfig,
} from "@/config/rules";
import { getSiteStats } from "@/lib/queries";
import { cn } from "@/lib/utils";
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineOnGreenBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";

export async function HomeAccountability() {
  const { pots } = await getSiteStats();
  const sortedPots = [...(pots ?? [])].sort(
    (a, b) => b.revenueFraction - a.revenueFraction
  );

  return (
    <DepotCourse tone="green" className="py-10 sm:py-14">
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="depot-weave-calico flex flex-col justify-between p-6 text-[var(--depot-calico-ink)] sm:p-8 lg:col-span-6">
          <div>
            <div className="flex items-center justify-between gap-2 pb-4">
              <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] sm:text-4xl">
                Operational Points &amp; Community Policing
              </h2>
              <ShieldCheck
                aria-hidden="true"
                className="h-6 w-6 shrink-0 text-[var(--depot-green)]"
              />
            </div>

            <div className="depot-seam-on-calico pt-4" />

            <p className="text-sm leading-relaxed text-[var(--depot-calico-muted)] sm:text-base">
              Operational Ecosystem Points cover planting and verification
              stakes, while non-transferable Reward Epoch shares settle into Pi
              payouts. Policing Points reward catching fraud on verified Trees.
            </p>

            <dl className="mt-5 divide-y divide-dashed divide-[#0e3a2e]/25 text-sm">
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="font-medium text-[var(--depot-calico-ink)]">
                  Plant a Tree stake
                </dt>
                <dd className="font-bold text-[var(--depot-green)] tabular-nums">
                  {treeLogicConfig.minPlanterPoints} Ecosystem Points
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="font-medium text-[var(--depot-calico-ink)]">
                  Verify a nearby Tree stake
                </dt>
                <dd className="font-bold text-[var(--depot-green)] tabular-nums">
                  {treeLogicConfig.minVerifierPoints} Ecosystem Points
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="font-medium text-[var(--depot-calico-ink)]">
                  AI Tree Recommendation
                </dt>
                <dd className="font-bold text-[var(--depot-green)] tabular-nums">
                  {TREE_RECOMMENDATION_COST} Ecosystem Points
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="font-medium text-[var(--depot-calico-ink)]">
                  Authentic milestone shares
                </dt>
                <dd className="font-bold text-[var(--depot-green)] tabular-nums">
                  {epochShareWeights.planting} / {epochShareWeights.survival90d} /{" "}
                  {epochShareWeights.survival365d}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="font-medium text-[var(--depot-calico-ink)]">
                  File a Tree Report
                </dt>
                <dd className="font-bold text-[var(--depot-green)] tabular-nums">
                  {MIN_POLICING_POINTS} Policing Point (+{POLICING_REWARDS}{" "}
                  reward)
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-dashed border-[#0e3a2e]/25 pt-4 text-xs font-bold">
            <Link
              href="/blog/mitimara-dual-point-system"
              className="depot-label inline-flex items-center gap-1 text-[var(--depot-green)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-green)]"
            >
              <span>Points Guide</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/blog/introducing-mitimara-community-policing"
              className="depot-label inline-flex items-center gap-1 text-[var(--depot-green)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-green)]"
            >
              <span>Policing Rules</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="flex flex-col justify-between border border-[#ffd200]/45 bg-[#09271f]/60 p-6 sm:p-8 lg:col-span-6">
          <div>
            <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
              Open Revenue Pots
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--depot-on-green-muted)] sm:text-base">
              Inbound Pi donations and subscriptions split openly across public
              Revenue Pots funding 28-day Reward Epochs, Survival Escrow
              bounties, and operations.
            </p>

            {sortedPots.length > 0 ? (
              <div className="mt-5 space-y-4">
                {sortedPots.map((pot) => {
                  const pct = Math.max(0, Math.min(100, pot.revenueFraction * 100));
                  return (
                    <div key={pot.name} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 font-semibold text-[var(--depot-on-green)]">
                          {pot.name}
                        </span>
                        <span className="shrink-0 whitespace-nowrap tabular-nums text-[var(--depot-yellow)]">
                          π {pot.balance.toFixed(2)}{" "}
                          <span className="text-xs text-[var(--depot-on-green-muted)]">
                            ({pct.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-2.5 w-full bg-[#071b15]">
                        <div
                          className="h-full bg-[var(--depot-yellow)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-5 border border-dashed border-[#ffd200]/40 p-4 text-sm text-[var(--depot-on-green-muted)]">
                Live Revenue Pot balances are temporarily unavailable. View the
                full pot breakdown on the{" "}
                <Link
                  href="/revenue-pots"
                  className="underline text-[var(--depot-yellow)] underline-offset-4 hover:opacity-85"
                >
                  Revenue Pots page
                </Link>
                .
              </div>
            )}
          </div>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/donate"
              className={cn(
                depotPrimaryBtnClass,
                "inline-flex items-center justify-center w-full sm:w-auto"
              )}
            >
              <DepotButtonLabel>Donate Pi</DepotButtonLabel>
            </Link>
            <Link
              href="/revenue-pots"
              className={cn(
                depotOutlineOnGreenBtnClass,
                "inline-flex items-center justify-center w-full sm:w-auto"
              )}
            >
              <DepotButtonLabel>All Revenue Pots</DepotButtonLabel>
            </Link>
          </div>
        </div>
      </div>
    </DepotCourse>
  );
}

export function AccountabilitySkeleton() {
  return (
    <DepotCourse tone="green" className="py-10 sm:py-14">
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="h-80 animate-pulse bg-[#f2efe6]/20 lg:col-span-6" />
        <div className="h-80 animate-pulse border border-[#ffd200]/30 bg-[#09271f]/55 lg:col-span-6" />
      </div>
    </DepotCourse>
  );
}
