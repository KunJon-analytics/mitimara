import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { ACTIVE_COUNTRIES } from "@/config/site";
import { getSiteStats } from "@/lib/queries";
import { numberFormatter } from "@/lib/utils";
import { DepotCourse } from "@/components/marketing/depot-primitives";

export async function Stats() {
  const siteStats = await getSiteStats();
  const potTotal = siteStats.totalBalance ?? 0;

  const metrics = [
    {
      label: "Trees Planted",
      value: numberFormatter(siteStats.trees),
    },
    {
      label: "Tree Verifications",
      value: numberFormatter(siteStats.treeVerifications),
    },
    {
      label: "Active Users",
      value: numberFormatter(siteStats.users),
    },
    {
      label: "Open Pot Balance",
      value: `π ${potTotal.toFixed(2)}`,
    },
  ];

  return (
    <DepotCourse tone="green" className="py-8 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <p className="depot-label text-xs font-bold text-[var(--depot-yellow)] sm:text-sm">
          Pi Mainnet Live Telemetry
        </p>
        <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-[var(--depot-on-green-muted)] tabular-nums">
          <span>{ACTIVE_COUNTRIES} Active Countries</span>
          <Link
            href="/trees"
            className="depot-label inline-flex items-center gap-1 text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
          >
            <span>Trees Map</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link
            href="/revenue-pots"
            className="depot-label inline-flex items-center gap-1 text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
          >
            <span>Revenue Pots</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="flex flex-col justify-between border border-[#ffd200]/45 bg-[#09271f]/55 px-4 py-4 sm:px-5 sm:py-5"
          >
            <dd className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-4xl">
              {metric.value}
            </dd>
            <dt className="depot-label mt-1.5 text-xs font-semibold text-[var(--depot-on-green)]">
              {metric.label}
            </dt>
          </div>
        ))}
      </dl>
    </DepotCourse>
  );
}
