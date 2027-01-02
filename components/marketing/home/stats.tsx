import Link from "next/link";
import {
  ArrowRight,
  HeartHandshake,
  Hexagon,
  MapPin,
  Sprout,
  Trees,
} from "lucide-react";

import { GrowthRingsVisual } from "@/components/marketing/growth-rings-visual";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  adoptionConfig,
  epochEconomyConfig,
  verificationV2Config,
} from "@/config/rules";
import { getSiteStats } from "@/lib/queries";
import { cn, numberFormatter } from "@/lib/utils";

const potSegmentClasses = [
  "bg-primary",
  "bg-pi",
  "bg-info",
  "bg-muted-foreground/45",
] as const;

const treeRange = `${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi`;
const hexRange = `${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi`;

const waysToTakePart = [
  {
    title: "Plant a tree",
    detail: "Log it on your phone with a live photo and a locked map pin.",
    icon: Trees,
  },
  {
    title: "Verify nearby",
    detail: "Walk over and confirm it with a fresh photo from close by.",
    icon: MapPin,
  },
  {
    title: "Adopt a tree",
    detail: `${treeRange} backs one tree's survival checks with a ${adoptionConfig.maxDedicationLength}-character dedication. The earliest supporter earns the First Guardian badge.`,
    icon: HeartHandshake,
  },
  {
    title: "Guard a hex",
    detail: `${hexRange} guards your neighborhood on the Living Grid and earns the Hex Pi Guardian badge.`,
    icon: Hexagon,
  },
  {
    title: "Sponsor a Grove",
    detail:
      "Group local tree drives under one public page with a Verified Impact Widget and audit pack.",
    icon: Sprout,
  },
] as const;

function formatReservedClaimsPi(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export async function Stats() {
  const siteStats = await getSiteStats();
  const potTotal = siteStats.openPoolBalancePi;
  const reservedClaimsPi = siteStats.reservedClaimsPi;
  const sortedPots = [...(siteStats.pots ?? [])].sort(
    (a, b) => b.revenueFraction - a.revenueFraction || a.name.localeCompare(b.name)
  );
  const potRows = sortedPots.slice(0, 4).map((pot, index) => {
    const pct = Math.max(0, Math.min(100, pot.revenueFraction * 100));
    return {
      ...pot,
      pct,
      segmentClass: potSegmentClasses[index % potSegmentClasses.length],
    };
  });
  const releasePct = Math.round(epochEconomyConfig.potReleaseFraction * 100);

  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-6 rounded-xl border border-border bg-canopy p-6 text-canopy-foreground sm:p-7 lg:col-span-5">
            <div className="flex flex-col gap-3">
              <h2 className="font-serif text-2xl font-semibold tracking-tight text-canopy-foreground sm:text-3xl">
                Growth verified over time
              </h2>
              <p className="max-w-[42ch] text-sm leading-relaxed text-canopy-muted">
                Each tree proves itself at planting, at 90 days, and at one
                year. Those three survival stages decide how it earns Pi.
              </p>
            </div>

            <GrowthRingsVisual />

            <dl className="grid grid-cols-2 gap-4 border-t border-canopy-foreground/15 pt-5">
              <div className="flex flex-col gap-1">
                <dt className="text-xs font-medium text-canopy-muted">
                  Trees Logged
                </dt>
                <dd className="font-serif text-3xl font-semibold tabular-nums text-canopy-accent">
                  {numberFormatter(siteStats.treesSubmitted)}
                </dd>
                <p className="text-xs leading-relaxed text-canopy-muted tabular-nums">
                  {numberFormatter(siteStats.treesConfirmedPlanting)} confirmed ·{" "}
                  {numberFormatter(siteStats.treesPublicListed)} listed
                </p>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="text-xs font-medium text-canopy-muted">
                  Registered Users
                </dt>
                <dd className="font-serif text-3xl font-semibold tabular-nums text-canopy-foreground">
                  {numberFormatter(siteStats.registeredUsers)}
                </dd>
              </div>
            </dl>
            {siteStats.activeCountries > 0 ? (
              <p className="text-xs leading-relaxed text-canopy-muted tabular-nums">
                Trees logged across {siteStats.activeCountries}{" "}
                {siteStats.activeCountries === 1 ? "country" : "countries"}.
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-4 lg:col-span-4">
            <Card className="flex flex-col gap-4 rounded-xl p-5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-serif text-lg font-semibold tracking-tight text-foreground">
                  Open Pi Pools
                </h2>
                <Link
                  href="/revenue-pots"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  View pools
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="flex flex-col gap-1">
                <p className="font-serif text-3xl font-semibold tabular-nums text-foreground">
                  π {potTotal.toFixed(2)}
                </p>
                <p className="text-xs font-medium text-muted-foreground tabular-nums">
                  {sortedPots.length > 0
                    ? `${sortedPots.length} open pools live`
                    : "Balances updating live"}
                </p>
                {reservedClaimsPi > 0 ? (
                  <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                    Plus π {formatReservedClaimsPi(reservedClaimsPi)} reserved
                    for open cycle claims
                  </p>
                ) : null}
              </div>

              {potRows.length > 0 ? (
                <>
                  <div
                    aria-hidden="true"
                    className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
                  >
                    {potRows.map((pot) => (
                      <span
                        key={pot.name}
                        className={cn("h-full", pot.segmentClass)}
                        style={{ width: `${pot.pct}%` }}
                      />
                    ))}
                  </div>

                  <ul className="flex flex-col gap-1.5 text-xs tabular-nums">
                    {potRows.map((pot) => (
                      <li
                        key={pot.name}
                        className="flex items-center justify-between gap-3"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-2 shrink-0 rounded-full",
                              pot.segmentClass
                            )}
                          />
                          <span className="truncate text-muted-foreground">
                            {pot.name}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-muted-foreground">
                            {pot.pct.toFixed(0)}%
                          </span>
                          <span className="font-medium text-foreground">
                            π {pot.balance.toFixed(2)}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="rounded-lg border border-dashed border-border p-4 text-xs leading-relaxed text-muted-foreground">
                  Open pool balances are temporarily unavailable. Check the{" "}
                  <Link
                    href="/revenue-pots"
                    className="font-medium text-primary underline underline-offset-4"
                  >
                    Open Pi Pools page
                  </Link>{" "}
                  for the latest split.
                </p>
              )}
            </Card>

            <Card className="flex flex-col gap-3 rounded-xl p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-serif text-lg font-semibold tracking-tight text-foreground">
                  Tree Verifications
                </h2>
                <Badge variant="neutral" className="tabular-nums">
                  {numberFormatter(siteStats.totalVerifications)} recorded
                </Badge>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="flex flex-col gap-0.5 rounded-lg border border-success/25 bg-success/15 p-2 text-success">
                  <span className="font-semibold tabular-nums">Check 01</span>
                  <span>Confirmed</span>
                </div>
                <div className="flex flex-col gap-0.5 rounded-lg border border-pi/25 bg-pi-soft p-2 text-pi">
                  <span className="font-semibold tabular-nums">Check 02</span>
                  <span>
                    Within {verificationV2Config.maxPhysicalVerifyMeters} m
                  </span>
                </div>
                <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-muted p-2 text-muted-foreground">
                  <span className="font-semibold tabular-nums">Slot 03</span>
                  <span>Tie-breaker</span>
                </div>
              </div>

              <div className="relative h-2 w-full rounded-full bg-muted">
                <span
                  aria-hidden="true"
                  className="block h-full w-1/3 rounded-l-full bg-success"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-[66.67%] z-10 w-1 -translate-x-1/2 rounded-full bg-pi ring-2 ring-card"
                />
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground">
                2-of-3 neighbor quorum: two fresh-photo checks within{" "}
                {verificationV2Config.maxPhysicalVerifyMeters} m confirm each
                planting.
              </p>
            </Card>
          </div>

          <div className="flex flex-col gap-4 lg:col-span-3">
            <Card className="flex flex-1 flex-col justify-between gap-4 rounded-xl p-5">
              <div className="flex flex-col gap-3">
                <h2 className="font-serif text-lg font-semibold tracking-tight text-foreground">
                  Ways to take part
                </h2>
                <ul className="flex flex-col gap-3">
                  {waysToTakePart.map((item) => (
                    <li key={item.title} className="flex items-start gap-3">
                      <item.icon
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-primary"
                      />
                      <div className="flex flex-col gap-0.5">
                        <p className="text-sm font-medium text-foreground">
                          {item.title}
                        </p>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {item.detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs font-medium">
                <Link
                  href="/trees"
                  className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Living Grid
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/donate#adopt"
                  className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Adopt a Tree or Hex
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/trees?view=map&mode=adopt-hex"
                  className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Guard a Hex
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/groves"
                  className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Sponsor Groves
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/docs"
                  className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  Full Docs
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            </Card>

            <div className="flex flex-col gap-2 rounded-xl border border-border bg-secondary p-5">
              <p className="font-serif text-base font-semibold tracking-tight text-foreground">
                {epochEconomyConfig.epochDurationDays}-day payout cycles
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Up to {releasePct}% of each active pool pays out to confirmed
                work every {epochEconomyConfig.epochDurationDays} days.
              </p>
              <Link
                href="/docs/points-and-rewards"
                className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Read pool rules
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
