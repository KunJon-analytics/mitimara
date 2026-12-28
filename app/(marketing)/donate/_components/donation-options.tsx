"use client";

import { useState } from "react";
import { Trees } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { operationalPointsConfig, subscriptionConfig } from "@/config/rules";
import { pots } from "@/lib/pots/constants";
import { cn } from "@/lib/utils";
import PaymentButton from "@/components/payments/payment-button";
import {
  DepotCourse,
  depotOutlineOnCalicoBtnClass,
  depotPrimaryBtnClass,
  depotPrimaryBtnOnCalicoClass,
} from "@/components/marketing/depot-primitives";

const quickAmounts = [
  { amount: 10, label: "Starter Grove" },
  { amount: 25, label: "Neighborhood Grove" },
  { amount: 50, label: "Community Plot" },
  { amount: 100, label: "Watershed Grant" },
] as const;

const poolSplit = [...pots]
  .map((pot) => ({
    name: (pot.name ?? "Open pool").replace(/\s+Pot$/, ""),
    fraction: Number(pot.revenueFraction ?? 0),
  }))
  .filter((pot) => Number.isFinite(pot.fraction) && pot.fraction > 0)
  .sort((a, b) => b.fraction - a.fraction)
  .map((pot) => ({
    name: pot.name,
    pct: Math.round(pot.fraction * 100),
  }));

export function DonationOptions() {
  const [customAmount, setCustomAmount] = useState(1);
  const safeAmount =
    Number.isFinite(customAmount) && customAmount > 0 ? customAmount : 0;

  return (
    <DepotCourse id="one-time-impact" tone="green" className="py-10 sm:py-14">
      <div className="mb-8 max-w-[60ch]">
        <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-5xl">
          Make a One-Time Gift
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--depot-on-green-muted)] sm:text-base">
          Pick a preset or enter your own amount. Every Pi splits across the
          four open pools right away, and you can follow each balance live.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="border border-[#ffd200]/45 bg-[#09271f]/60 p-6 sm:p-8 lg:col-span-7">
          <h3 className="depot-display pb-4 text-2xl font-extrabold text-[var(--depot-on-green)]">
            Quick Donations
          </h3>
          <ul className="divide-y divide-dashed divide-[#ffd200]/30">
            {quickAmounts.map((option) => (
              <li
                key={option.amount}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3">
                  <Trees
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-[var(--depot-yellow)]"
                  />
                  <div>
                    <p className="depot-display text-2xl font-bold text-[var(--depot-yellow)] tabular-nums">
                      π {option.amount}
                    </p>
                    <p className="text-xs text-[var(--depot-on-green-muted)]">
                      {option.label}
                    </p>
                  </div>
                </div>

                <PaymentButton
                  purpose="donate"
                  size="sm"
                  className={cn(
                    depotPrimaryBtnClass,
                    "min-h-10 px-5 py-2 text-xs sm:w-auto"
                  )}
                  buttonText="Donate"
                  defaultAmount={option.amount}
                />
              </li>
            ))}
          </ul>
        </div>

        <div className="depot-weave-calico flex flex-col justify-between p-6 text-[var(--depot-calico-ink)] sm:p-8 lg:col-span-5">
          <div className="space-y-5">
            <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)]">
              Custom Amount
            </h3>

            <div className="space-y-2">
              <Label
                htmlFor="custom-pi-donation"
                className="depot-label text-xs font-bold text-[var(--depot-calico-ink)]"
              >
                Enter Pi Amount
              </Label>
              <Input
                id="custom-pi-donation"
                type="number"
                min={1}
                step={1}
                placeholder="Enter amount..."
                value={customAmount || ""}
                onChange={(e) => setCustomAmount(Number(e.target.value))}
                className="h-12 rounded-none border-[1.5px] border-[var(--depot-green)] bg-white/80 text-lg font-bold text-[var(--depot-calico-ink)] tabular-nums focus-visible:ring-[var(--depot-yellow)]"
              />
            </div>

            {safeAmount > 0 ? (
              <div className="space-y-3 border-y border-dashed border-[#0e3a2e]/30 py-4">
                <p className="depot-label text-xs font-bold text-[var(--depot-green)]">
                  Where Your Gift Goes
                </p>
                <ul className="divide-y divide-dashed divide-[#0e3a2e]/20 text-sm">
                  {poolSplit.map((pool) => (
                    <li
                      key={pool.name}
                      className="flex items-baseline justify-between gap-3 py-2"
                    >
                      <span className="text-[var(--depot-calico-ink)]">
                        {pool.name}
                      </span>
                      <span className="shrink-0 whitespace-nowrap font-bold text-[var(--depot-green)] tabular-nums">
                        π {((safeAmount * pool.pct) / 100).toFixed(2)}{" "}
                        <span className="text-xs font-semibold text-[var(--depot-calico-muted)]">
                          ({pool.pct}%)
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs leading-relaxed text-[var(--depot-calico-muted)]">
                  100% of your one-time gift funds these open pools. One-time
                  gifts do not add points.
                </p>
              </div>
            ) : (
              <p className="border-y border-dashed border-[#0e3a2e]/30 py-4 text-sm text-[var(--depot-calico-muted)]">
                Enter at least 1 Pi to see how your gift splits across the four
                open pools.
              </p>
            )}
          </div>

          <div className="space-y-3 pt-6">
            <PaymentButton
              purpose="donate"
              size="lg"
              className={cn(depotPrimaryBtnOnCalicoClass, "w-full")}
              disabled={safeAmount <= 0}
              buttonText={
                safeAmount > 0 ? `Donate ${safeAmount} Pi` : "Enter Pi Amount"
              }
              defaultAmount={safeAmount}
            />
            <PaymentButton
              purpose="subscribe"
              variant="outline"
              size="lg"
              className={cn(depotOutlineOnCalicoBtnClass, "w-full")}
              buttonText={`Become a ${subscriptionConfig.fee} Pi Supporter`}
            />
            <p className="text-xs leading-relaxed text-[var(--depot-calico-muted)]">
              Separate from a one-time gift: the {subscriptionConfig.fee} Pi
              Supporter subscription adds +
              {subscriptionConfig.userPointsPerPi} activity points,{" "}
              {operationalPointsConfig.supporterDurationDays} days of Supporter
              status, and {operationalPointsConfig.supporterFreeAiRecs} free AI
              tree tips.
            </p>
          </div>
        </div>
      </div>
    </DepotCourse>
  );
}
