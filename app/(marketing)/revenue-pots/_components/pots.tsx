import { Coins } from "lucide-react";

import { getPublicOpenPots } from "@/lib/queries";
import { computePotProgressPercent } from "@/lib/queries/rules";
import { DepotCourse } from "@/components/marketing/depot-primitives";

export default async function Pots() {
  const pots = await getPublicOpenPots();
  const sortedPots = [...pots].sort(
    (a, b) => b.revenueFraction - a.revenueFraction
  );
  const totalBalance = sortedPots.reduce((sum, pot) => sum + pot.balance, 0);

  return (
    <>
      <DepotCourse tone="calico" seamTop={false} className="py-10 sm:py-14">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="depot-display text-[clamp(2.6rem,8vw,4.5rem)] font-extrabold text-[var(--depot-calico-ink)]">
              Open Revenue Pots
            </h1>
            <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-[var(--depot-calico-muted)] sm:text-base">
              Public Pi Revenue Pots, live balances, and exact inbound revenue
              splits funding verified planting rewards.
            </p>
          </div>

          <div className="depot-weave-green shrink-0 px-6 py-5 text-[var(--depot-on-green)]">
            <p className="depot-label flex items-center gap-1.5 text-xs font-bold text-[var(--depot-on-green-muted)]">
              <Coins aria-hidden="true" className="h-3.5 w-3.5 text-[var(--depot-yellow)]" />
              Total Open Pool
            </p>
            <p className="depot-display mt-1 text-4xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-5xl">
              π {totalBalance.toFixed(2)}
            </p>
          </div>
        </div>
      </DepotCourse>

      <DepotCourse tone="green" className="py-10 sm:py-14">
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
                  className="flex flex-col justify-between border border-[#ffd200]/45 bg-[#09271f]/60 p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="depot-display text-2xl font-bold text-[var(--depot-on-green)]">
                      {pot.name}
                    </h2>
                    <span className="depot-label shrink-0 border border-[#ffd200]/45 px-2 py-0.5 text-xs font-bold text-[var(--depot-yellow)] tabular-nums">
                      {sharePct.toFixed(1)}%
                    </span>
                  </div>

                  <div className="mt-6">
                    <p className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-4xl">
                      π {pot.balance.toFixed(2)}
                    </p>
                    <p className="mt-1 text-xs text-[var(--depot-on-green-muted)] tabular-nums">
                      {sharePct.toFixed(1)}% of inbound revenue ·{" "}
                      {barValue.toFixed(1)}% of open pool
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
            No public Revenue Pots are currently available. Please check back
            shortly.
          </div>
        )}
      </DepotCourse>
    </>
  );
}
