import Link from "next/link";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  STARTER_POINTS,
  verificationV2Config,
} from "@/config/rules";
import { getSiteStats } from "@/lib/queries";

const fairnessPoints = [
  `Free starter points: every new planter begins with ${STARTER_POINTS} points and earns small top-ups for confirmed work.`,
  `Nearby fresh-photo checks: a neighbor within ${verificationV2Config.maxPhysicalVerifyMeters} m confirms each tree before it counts.`,
  "Community dispute protection: reports and a small review panel correct mistakes on the record.",
] as const;

export async function HomeAccountability() {
  const { pots } = await getSiteStats();
  const sortedPots = [...(pots ?? [])].sort(
    (a, b) => b.revenueFraction - a.revenueFraction
  );

  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="flex flex-col justify-between gap-6 p-6 sm:p-8">
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  Built to stay fair and honest
                </h2>
                <ShieldCheck
                  aria-hidden="true"
                  className="size-6 shrink-0 text-primary"
                />
              </div>

              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Real trees deserve fair rewards. Simple points, nearby photo
                checks, and a clear way to report mistakes keep the record
                honest for planters and Pi donors alike.
              </p>

              <ul className="flex flex-col divide-y divide-border text-sm">
                {fairnessPoints.map((point) => (
                  <li key={point} className="flex items-start gap-3 py-3">
                    <Check
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-primary"
                    />
                    <span className="text-foreground">{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-4 text-sm font-medium">
              <Link
                href="/docs/points-and-rewards"
                className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Points and Rewards Rules
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/docs/policing-and-disputes"
                className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Policing and Disputes Rules
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </Card>

          <Card className="flex flex-col justify-between gap-6 p-6 sm:p-8">
            <div className="flex flex-col gap-4">
              <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Open Pi pools live
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Donations, 1 Pi Supporter payments, local tree drive fees, and
                adoption payments split across four public pools. You can also
                adopt a tree, adopt a neighborhood area, or group local drives
                under a Sponsor Grove. Every balance updates live from Pi
                Mainnet.
              </p>

              {sortedPots.length > 0 ? (
                <div className="flex flex-col gap-4">
                  {sortedPots.map((pot) => {
                    const pct = Math.max(
                      0,
                      Math.min(100, pot.revenueFraction * 100)
                    );
                    return (
                      <div key={pot.name} className="flex flex-col gap-1.5">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate font-medium text-foreground">
                            {pot.name}
                          </span>
                          <span className="shrink-0 whitespace-nowrap font-medium text-foreground tabular-nums">
                            π {pot.balance.toFixed(2)}{" "}
                            <span className="text-xs font-normal text-muted-foreground">
                              ({pct.toFixed(1)}%)
                            </span>
                          </span>
                        </div>
                        <Progress
                          value={pct}
                          aria-label={`${pot.name} share of new Pi`}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-border p-4 text-sm leading-relaxed text-muted-foreground">
                  Live pool balances are temporarily unavailable. View the full
                  breakdown on the{" "}
                  <Link
                    href="/revenue-pots"
                    className="font-medium text-primary underline underline-offset-4"
                  >
                    Open Pi Pools page
                  </Link>
                  .
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Button asChild variant="pi" className="min-h-11">
                <Link href="/donate">Fund Trees With Pi</Link>
              </Button>
              <Link
                href="/revenue-pots"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Inspect Open Pi Pools
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}

export function AccountabilitySkeleton() {
  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-80 w-full rounded-xl" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      </div>
    </section>
  );
}
