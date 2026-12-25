"use client";

import { useState } from "react";
import { Trees } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { subscriptionConfig } from "@/config/rules";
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

export function DonationOptions() {
  const [customAmount, setCustomAmount] = useState(1);
  const safeAmount =
    Number.isFinite(customAmount) && customAmount > 0 ? customAmount : 0;

  return (
    <DepotCourse id="one-time-impact" tone="green" className="py-10 sm:py-14">
      <div className="mb-8 max-w-[60ch]">
        <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-5xl">
          Make a One-Time Impact
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--depot-on-green-muted)] sm:text-base">
          Pick a preset Pi contribution or enter a custom amount to fund
          verified planting and peer Tree Verifications.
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
                      π {option.amount} Pi
                    </p>
                    <p className="text-xs text-[var(--depot-on-green-muted)] tabular-nums">
                      {option.label} · ≈{" "}
                      {option.amount * subscriptionConfig.treesPlantedPerPi}{" "}
                      trees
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
                Enter Pi Token Amount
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
              <div className="space-y-2 border-y border-dashed border-[#0e3a2e]/30 py-4">
                <p className="depot-display text-3xl font-extrabold text-[var(--depot-green)] tabular-nums">
                  {(
                    safeAmount * subscriptionConfig.userPointsPerPi
                  ).toLocaleString()}{" "}
                  Ecosystem Points
                </p>
                <p className="text-sm text-[var(--depot-calico-muted)] tabular-nums">
                  Funds roughly{" "}
                  <strong className="font-bold text-[var(--depot-calico-ink)]">
                    {Math.ceil(
                      safeAmount * subscriptionConfig.treesPlantedPerPi
                    ).toLocaleString()}{" "}
                    verified trees
                  </strong>{" "}
                  ({subscriptionConfig.userPointsPerPi} Ecosystem Points per
                  Pi).
                </p>
              </div>
            ) : (
              <p className="border-y border-dashed border-[#0e3a2e]/30 py-4 text-sm text-[var(--depot-calico-muted)]">
                Enter at least 1 Pi to preview the estimated Ecosystem Points
                and plantings funded.
              </p>
            )}
          </div>

          <div className="pt-6 space-y-3">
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
              buttonText={`Subscribe (${subscriptionConfig.fee} Pi for ${subscriptionConfig.userPointsPerPi} pts)`}
            />
          </div>
        </div>
      </div>
    </DepotCourse>
  );
}
