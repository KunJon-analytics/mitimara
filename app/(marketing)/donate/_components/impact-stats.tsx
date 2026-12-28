import { getSiteStats } from "@/lib/queries";
import { numberFormatter } from "@/lib/utils";
import { ACTIVE_COUNTRIES } from "@/config/site";
import { DepotCourse } from "@/components/marketing/depot-primitives";

export async function ImpactStats() {
  const { trees, treeVerifications, users, totalBalance } =
    await getSiteStats();

  const impactData = [
    {
      value: numberFormatter(trees),
      label: "Trees Planted",
    },
    {
      value: numberFormatter(treeVerifications),
      label: "Nearby Checks",
    },
    {
      value: numberFormatter(users),
      label: "Active Users",
    },
    {
      value: `π ${(totalBalance ?? 0).toFixed(2)}`,
      label: "Open Pi Pool",
    },
  ];

  return (
    <DepotCourse tone="green" className="py-8 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-5">
        <h2 className="depot-label text-xs font-bold text-[var(--depot-yellow)] sm:text-sm">
          Live on Pi Mainnet
        </h2>
        <span className="text-xs font-semibold text-[var(--depot-on-green-muted)]">
          {ACTIVE_COUNTRIES} active countries · live counts from real work
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {impactData.map((stat) => (
          <div
            key={stat.label}
            className="flex flex-col justify-between border border-[#ffd200]/45 bg-[#09271f]/55 px-4 py-4 sm:px-5 sm:py-5"
          >
            <dd className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-4xl">
              {stat.value}
            </dd>
            <dt className="depot-label mt-1.5 text-xs font-semibold text-[var(--depot-on-green)]">
              {stat.label}
            </dt>
          </div>
        ))}
      </dl>
    </DepotCourse>
  );
}
