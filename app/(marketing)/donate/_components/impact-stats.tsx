import { Card } from "@/components/ui/card";
import { ACTIVE_COUNTRIES } from "@/config/site";
import { getSiteStats } from "@/lib/queries";
import { numberFormatter } from "@/lib/utils";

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
    <section className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Live on Pi Mainnet
          </h2>
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {ACTIVE_COUNTRIES} active countries · live counts from real work
          </span>
        </div>

        <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {impactData.map((stat) => (
            <Card key={stat.label} className="flex flex-col gap-2 p-5">
              <dt className="order-2 text-xs font-medium text-muted-foreground sm:text-sm">
                {stat.label}
              </dt>
              <dd className="order-1 font-serif text-3xl font-semibold tabular-nums text-foreground sm:text-4xl">
                {stat.value}
              </dd>
            </Card>
          ))}
        </dl>
      </div>
    </section>
  );
}
