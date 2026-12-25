import { ArrowRight, Coins, Shield, Trees } from "lucide-react";

import {
  MIN_POLICING_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  TREE_RECOMMENDATION_COST,
  VERIFIER_ECOSYSTEM_REWARD,
  subscriptionConfig,
  treeLogicConfig,
} from "@/config/rules";
import { DepotCourse } from "@/components/marketing/depot-primitives";

export function PointsSystemExplainer() {
  return (
    <DepotCourse id="how-it-works" tone="prose" className="py-10 sm:py-14">
      <div className="mb-8 max-w-[62ch]">
        <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)] sm:text-5xl">
          How Your Support Powers the Dual-Points Ecosystem
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
          Planting rewards and fraud oversight stay separate so verified
          reforestation runs without hype.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="border-t-2 border-[var(--depot-green)] bg-[var(--depot-calico-band)]/65 p-6 dark:border-[var(--depot-yellow)] dark:bg-[#09271f]/65">
          <div className="flex items-center justify-between gap-3 pb-4">
            <div>
              <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Ecosystem Points
              </h3>
              <p className="text-xs font-semibold text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                Primary participation balance
              </p>
            </div>
            <Trees
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
            />
          </div>

          <dl className="divide-y divide-dashed divide-[#0e3a2e]/25 text-sm dark:divide-[#ffd200]/25">
            <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <dt>Plant a Tree stake</dt>
              <dd className="font-bold tabular-nums">
                {treeLogicConfig.minPlanterPoints} pts (+
                {PLANTER_ECOSYSTEM_REWARD} verified)
              </dd>
            </div>
            <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <dt>Verify a nearby Tree stake</dt>
              <dd className="font-bold tabular-nums">
                {treeLogicConfig.minVerifierPoints} pts (+
                {VERIFIER_ECOSYSTEM_REWARD} matching)
              </dd>
            </div>
            <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <dt>AI Tree Recommendation</dt>
              <dd className="font-bold tabular-nums">
                {TREE_RECOMMENDATION_COST} pts
              </dd>
            </div>
          </dl>
        </div>

        <div className="border-t-2 border-[var(--depot-green)] bg-[var(--depot-calico-band)]/65 p-6 dark:border-[var(--depot-yellow)] dark:bg-[#09271f]/65">
          <div className="flex items-center justify-between gap-3 pb-4">
            <div>
              <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
                Policing Points
              </h3>
              <p className="text-xs font-semibold text-[var(--depot-calico-muted)] dark:text-[var(--depot-on-green-muted)]">
                Community oversight reputation
              </p>
            </div>
            <Shield
              aria-hidden="true"
              className="h-6 w-6 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
            />
          </div>

          <dl className="divide-y divide-dashed divide-[#0e3a2e]/25 text-sm dark:divide-[#ffd200]/25">
            <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <dt>Report a suspicious authentic Tree</dt>
              <dd className="font-bold tabular-nums">
                {MIN_POLICING_POINTS} pt stake
              </dd>
            </div>
            <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <dt>Contest a false fake verdict (planter)</dt>
              <dd className="font-bold tabular-nums">
                {MIN_POLICING_POINTS} pt stake (refunded if upheld)
              </dd>
            </div>
            <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <dt>Confirmed outsider Tree Report bonus</dt>
              <dd className="font-bold tabular-nums">
                +{POLICING_REWARDS} Policing Points
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="depot-weave-green mt-8 p-6 text-[var(--depot-on-green)] sm:p-8">
        <p className="depot-label mb-5 text-xs font-bold text-[var(--depot-yellow)]">
          Conversion Rate Reference
        </p>
        <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center">
          <div className="flex items-center gap-3 border border-[#ffd200]/40 bg-[#09271f]/60 p-4">
            <Coins aria-hidden="true" className="h-6 w-6 shrink-0 text-[var(--depot-yellow)]" />
            <div>
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                {subscriptionConfig.fee} Pi Token
              </p>
              <p className="text-xs text-[var(--depot-on-green-muted)]">
                Inbound support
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
                {subscriptionConfig.userPointsPerPi} Points
              </p>
              <p className="text-xs text-[var(--depot-on-green-muted)]">
                Ecosystem Points issued
              </p>
            </div>
          </div>

          <ArrowRight
            aria-hidden="true"
            className="hidden h-5 w-5 text-[var(--depot-yellow)] md:block"
          />

          <div className="flex items-center gap-3 border border-[#ffd200]/40 bg-[#09271f]/60 p-4">
            <Trees aria-hidden="true" className="h-6 w-6 shrink-0 text-[var(--depot-yellow)]" />
            <div>
              <p className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                ≈ {subscriptionConfig.treesPlantedPerPi} Trees
              </p>
              <p className="text-xs text-[var(--depot-on-green-muted)]">
                Estimated plantings funded
              </p>
            </div>
          </div>
        </div>
      </div>
    </DepotCourse>
  );
}
