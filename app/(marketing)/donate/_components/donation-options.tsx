"use client";

import { useState } from "react";
import { Check } from "lucide-react";

import PaymentButton from "@/components/payments/payment-button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Field,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import { operationalPointsConfig, subscriptionConfig } from "@/config/rules";
import { pots } from "@/lib/pots/constants";
import { cn } from "@/lib/utils";

const amountOptions = ["5", "10", "25", "50", "custom"] as const;
type AmountOption = (typeof amountOptions)[number];

const splitColors = [
  "bg-primary",
  "bg-pi",
  "bg-info",
  "bg-muted-foreground/45",
] as const;

const poolSplit = [...pots]
  .map((pot) => ({
    name: (pot.name ?? "Open pool").replace(/\s+Pot$/, ""),
    fraction: Number(pot.revenueFraction ?? 0),
  }))
  .filter((pot) => Number.isFinite(pot.fraction) && pot.fraction > 0)
  .sort((a, b) => b.fraction - a.fraction || a.name.localeCompare(b.name))
  .map((pot) => ({
    name: pot.name,
    pct: Math.round(pot.fraction * 100),
  }));

const supporterBenefits = [
  `A one-time ${subscriptionConfig.fee} Pi payment splits 100% across the four open pools.`,
  `Adds +${subscriptionConfig.userPointsPerPi} activity points and ${operationalPointsConfig.supporterDurationDays} days of Supporter status.`,
  `No automatic renewal. ${operationalPointsConfig.supporterFreeAiRecs} free AI tree tips during those ${operationalPointsConfig.supporterDurationDays} days.`,
  "Adds no reward shares, so it never reduces what planters and checkers earn.",
] as const;

export function DonationOptions() {
  const [selection, setSelection] = useState<AmountOption>("10");
  const [customAmount, setCustomAmount] = useState("");

  const parsedCustom = Number(customAmount);
  const safeAmount =
    selection === "custom"
      ? Number.isFinite(parsedCustom) && parsedCustom > 0
        ? parsedCustom
        : 0
      : Number(selection);

  return (
    <section
      id="one-time-impact"
      className="scroll-mt-20 border-b border-border bg-background"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="flex flex-col gap-6 p-6 sm:p-8 lg:col-span-7">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Choose your one-time gift
            </h2>

            <SegmentedControl
              value={selection}
              onValueChange={(value) => setSelection(value as AmountOption)}
              aria-label="One-time donation amount"
              className="grid w-full grid-cols-3 gap-1 sm:grid-cols-5"
            >
              {amountOptions.map((amount) => (
                <SegmentedControlItem key={amount} value={amount}>
                  {amount === "custom" ? "Custom" : `${amount} Pi`}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>

            {selection === "custom" ? (
              <Field>
                <FieldLabel htmlFor="custom-pi-donation">
                  Custom Pi amount
                </FieldLabel>
                <Input
                  id="custom-pi-donation"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Enter amount..."
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="tabular-nums"
                />
              </Field>
            ) : null}

            <div className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/40 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-semibold text-foreground">
                  Where your gift goes
                </h3>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  100% to open pools
                </span>
              </div>

              <div
                aria-hidden="true"
                className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
              >
                {poolSplit.map((pool, index) => (
                  <span
                    key={pool.name}
                    className={cn(
                      "h-full",
                      splitColors[index % splitColors.length]
                    )}
                    style={{ width: `${pool.pct}%` }}
                  />
                ))}
              </div>

              <ul className="flex flex-col gap-2 text-sm tabular-nums">
                {poolSplit.map((pool, index) => (
                  <li
                    key={pool.name}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          splitColors[index % splitColors.length]
                        )}
                      />
                      <span className="truncate text-muted-foreground">
                        {pool.name}
                      </span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap font-medium text-foreground">
                      π {((safeAmount * pool.pct) / 100).toFixed(2)}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        ({pool.pct}%)
                      </span>
                    </span>
                  </li>
                ))}
              </ul>

              <p className="text-xs leading-relaxed text-muted-foreground">
                100% of your one-time gift funds these open pools. One-time gifts
                do not add points.
              </p>
            </div>

            <PaymentButton
              purpose="donate"
              variant="pi"
              size="lg"
              className="w-full"
              disabled={safeAmount <= 0}
              buttonText={
                safeAmount > 0 ? `Donate ${safeAmount} Pi` : "Enter Pi amount"
              }
              defaultAmount={safeAmount}
            />
          </Card>

          <Card className="flex flex-col justify-between gap-6 bg-secondary/50 p-6 sm:p-8 lg:col-span-5">
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                    1 Pi Supporter
                  </h2>
                  <Badge variant="pi">One-time 30-day perk</Badge>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  A separate one-time payment for 30 days of Supporter status.
                  It does not renew automatically, and one-time gifts add no
                  points.
                </p>
              </div>

              <ul className="flex flex-col gap-3 text-sm">
                {supporterBenefits.map((benefit) => (
                  <li key={benefit} className="flex items-start gap-3">
                    <Check
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-primary"
                    />
                    <span className="text-foreground">{benefit}</span>
                  </li>
                ))}
              </ul>
            </div>

            <PaymentButton
              purpose="subscribe"
              variant="outline"
              size="lg"
              className="w-full"
              buttonText={`Become a ${subscriptionConfig.fee} Pi Supporter`}
            />
          </Card>
        </div>
      </div>
    </section>
  );
}
