import Link from "next/link";
import { ArrowUpRight, Eye, FileCode2, ShieldCheck } from "lucide-react";

import PaymentButton from "@/components/payments/payment-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  operationalPointsConfig,
  subscriptionConfig,
} from "@/config/rules";
import { siteConfig } from "@/config/site";
import { env } from "@/env.mjs";
import { getSiteStats } from "@/lib/queries";

export async function TransparencySection() {
  const { pots } = await getSiteStats();
  const sortedPots = [...(pots ?? [])].sort(
    (a, b) => b.revenueFraction - a.revenueFraction
  );

  const explorerHref = `${env.PI_EXPLORER_LINK}/accounts/${env.NEXT_PUBLIC_WALLET_ADDRESS}`;

  return (
    <section id="transparency" className="bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-8 flex max-w-[62ch] flex-col gap-2">
          <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Open books you can check
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            See how Pi splits across the four open pools, inspect the platform
            wallet on Pi Explorer, and read the source code on GitHub.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="flex flex-col gap-4 p-6 sm:p-8 lg:col-span-6">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                Where Pi goes
              </h3>
              <Link
                href="/revenue-pots"
                className="text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                All Open Pools
              </Link>
            </div>

            {sortedPots.length > 0 ? (
              <div className="flex flex-col gap-4">
                {sortedPots.map((item) => {
                  const pct = Math.max(
                    0,
                    Math.min(100, item.revenueFraction * 100)
                  );
                  return (
                    <div key={item.name} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate font-medium text-foreground">
                          {item.name}
                        </span>
                        <span className="shrink-0 whitespace-nowrap font-medium text-foreground tabular-nums">
                          π {item.balance.toFixed(2)}{" "}
                          <span className="text-xs font-normal text-muted-foreground">
                            ({pct.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                      <Progress
                        value={pct}
                        aria-label={`${item.name} share of new Pi`}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Open pool balances are temporarily unavailable.
              </p>
            )}
          </Card>

          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card text-card-foreground lg:col-span-6">
            <li className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <ShieldCheck
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-primary"
                />
                <div className="flex flex-col gap-1">
                  <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
                    On-chain wallet
                  </h3>
                  <p className="max-w-[40ch] text-sm leading-relaxed text-muted-foreground">
                    Every inbound gift and payout is visible on Pi Explorer.
                  </p>
                </div>
              </div>
              <Button asChild variant="outline" className="shrink-0">
                <Link href={explorerHref} target="_blank" rel="noreferrer">
                  View Explorer
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </li>

            <li className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Eye
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-primary"
                />
                <div className="flex flex-col gap-1">
                  <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
                    Community checked
                  </h3>
                  <p className="max-w-[40ch] text-sm leading-relaxed text-muted-foreground">
                    Neighbors confirm trees with fresh photos, and reports keep
                    the record honest.
                  </p>
                </div>
              </div>
              <Button asChild variant="outline" className="shrink-0">
                <Link href="/app/verify-tree">Join Checkers</Link>
              </Button>
            </li>

            <li className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <FileCode2
                  aria-hidden="true"
                  className="mt-0.5 size-5 shrink-0 text-primary"
                />
                <div className="flex flex-col gap-1">
                  <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
                    Open source
                  </h3>
                  <p className="max-w-[40ch] text-sm leading-relaxed text-muted-foreground">
                    Read the MitiMara code and exact rules on GitHub.
                  </p>
                </div>
              </div>
              <Button asChild variant="outline" className="shrink-0">
                <Link
                  href={siteConfig.links.github}
                  target="_blank"
                  rel="noreferrer"
                >
                  View on GitHub
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>
            </li>
          </ul>
        </div>

        <Card className="mt-10 flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex flex-col gap-1.5">
            <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Fund real trees on Pi Mainnet
            </h3>
            <p className="max-w-[50ch] text-sm leading-relaxed text-muted-foreground">
              Send a one-time gift to the open pools, or add{" "}
              {operationalPointsConfig.supporterDurationDays} days of Supporter
              perks for a one-time {subscriptionConfig.fee} Pi payment.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:shrink-0 sm:flex-row">
            <PaymentButton
              purpose="subscribe"
              variant="default"
              size="lg"
              className="w-full sm:w-auto"
              buttonText="Add 30-Day Supporter"
            />
            <PaymentButton
              purpose="donate"
              variant="pi"
              size="lg"
              className="w-full sm:w-auto"
              buttonText="Donate 10 Pi"
              defaultAmount={10}
            />
          </div>
        </Card>
      </div>
    </section>
  );
}
