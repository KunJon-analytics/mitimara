import { Card } from "@/components/ui/card";
import { getSiteStats } from "@/lib/queries";
import { numberFormatter } from "@/lib/utils";

function formatReservedClaimsPi(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export async function ImpactStats() {
  const {
    treesSubmitted,
    totalVerifications,
    registeredUsers,
    openPoolBalancePi,
    reservedClaimsPi,
    activeCountries,
  } = await getSiteStats();

  const impactData = [
    {
      value: numberFormatter(treesSubmitted),
      label: "Trees Logged",
      note: undefined as string | undefined,
    },
    {
      value: numberFormatter(totalVerifications),
      label: "Tree Verifications",
      note: undefined as string | undefined,
    },
    {
      value: numberFormatter(registeredUsers),
      label: "Registered Users",
      note: undefined as string | undefined,
    },
    {
      value: `π ${openPoolBalancePi.toFixed(2)}`,
      label: "Open Pi Pools",
      note:
        reservedClaimsPi > 0
          ? `Plus π ${formatReservedClaimsPi(reservedClaimsPi)} reserved for open cycle claims`
          : undefined,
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
            {activeCountries > 0
              ? `${activeCountries} active ${activeCountries === 1 ? "country" : "countries"} · live counts from real work`
              : "Live counts from real work"}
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
              {stat.note ? (
                <dd className="order-3 text-xs leading-relaxed text-muted-foreground tabular-nums">
                  {stat.note}
                </dd>
              ) : null}
            </Card>
          ))}
        </dl>
      </div>
    </section>
  );
}
