import Link from "next/link";
import { ArrowUpRight, Eye, FileCode2, ShieldCheck } from "lucide-react";

import { getSiteStats } from "@/lib/queries";
import { siteConfig } from "@/config/site";
import { env } from "@/env.mjs";
import { cn } from "@/lib/utils";
import PaymentButton from "@/components/payments/payment-button";
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineAdaptiveBtnClass,
  depotOutlineOnGreenBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";

export async function TransparencySection() {
  const { pots } = await getSiteStats();
  const sortedPots = [...(pots ?? [])].sort(
    (a, b) => b.revenueFraction - a.revenueFraction
  );

  const explorerHref = `${env.PI_EXPLORER_LINK}/accounts/${env.NEXT_PUBLIC_WALLET_ADDRESS}`;

  return (
    <DepotCourse id="transparency" tone="prose" className="py-10 sm:py-14">
      <div className="mb-8 max-w-[62ch]">
        <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)] sm:text-5xl">
          Open Books You Can Check
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
          See how Pi splits across the four open pools, inspect the platform
          wallet on Pi Explorer, and read the source code on GitHub.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="border-t-2 border-[var(--depot-green)] bg-[var(--depot-calico-band)]/65 p-6 dark:border-[var(--depot-yellow)] dark:bg-[#09271f]/65 sm:p-8 lg:col-span-6">
          <div className="flex items-baseline justify-between gap-3 pb-4">
            <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
              Where Pi Goes
            </h3>
            <Link
              href="/revenue-pots"
              className="depot-label text-xs font-bold text-[var(--depot-green)] underline underline-offset-4 hover:opacity-80 dark:text-[var(--depot-yellow)]"
            >
              All Open Pools
            </Link>
          </div>

          {sortedPots.length > 0 ? (
            <div className="space-y-4">
              {sortedPots.map((item) => {
                const pct = Math.max(0, Math.min(100, item.revenueFraction * 100));
                return (
                  <div key={item.name} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 font-semibold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)]">
                        {item.name}
                      </span>
                      <span className="shrink-0 whitespace-nowrap tabular-nums text-[var(--depot-green)] dark:text-[var(--depot-yellow)]">
                        π {item.balance.toFixed(2)}{" "}
                        <span className="text-xs text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                          ({pct.toFixed(1)}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-[#0e3a2e]/15 dark:bg-[#071b15]">
                      <div
                        className="h-full bg-[var(--depot-green)] dark:bg-[var(--depot-yellow)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
              Open pool balances are temporarily unavailable.
            </p>
          )}
        </div>

        <ul className="divide-y divide-dashed divide-[#0e3a2e]/25 border-y border-[var(--depot-green)]/25 dark:divide-[#ffd200]/25 dark:border-[#ffd200]/30 lg:col-span-6">
          <li className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldCheck
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
              />
              <div>
                <h3 className="depot-display text-xl font-bold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)]">
                  On-Chain Wallet
                </h3>
                <p className="mt-1 max-w-[40ch] text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                  Every inbound gift and payout is visible on Pi Explorer.
                </p>
              </div>
            </div>
            <Link
              href={explorerHref}
              target="_blank"
              rel="noreferrer"
              className={cn(
                depotOutlineAdaptiveBtnClass,
                "inline-flex shrink-0 items-center justify-center"
              )}
            >
              <DepotButtonLabel>
                <span>View Explorer</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </DepotButtonLabel>
            </Link>
          </li>

          <li className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Eye
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
              />
              <div>
                <h3 className="depot-display text-xl font-bold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)]">
                  Community Checked
                </h3>
                <p className="mt-1 max-w-[40ch] text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                  Neighbors confirm trees with fresh photos, and reports keep
                  the record honest.
                </p>
              </div>
            </div>
            <Link
              href="/app/verify-tree"
              className={cn(
                depotOutlineAdaptiveBtnClass,
                "inline-flex shrink-0 items-center justify-center"
              )}
            >
              <DepotButtonLabel>
                <span>Join Checkers</span>
              </DepotButtonLabel>
            </Link>
          </li>

          <li className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <FileCode2
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--depot-green)] dark:text-[var(--depot-yellow)]"
              />
              <div>
                <h3 className="depot-display text-xl font-bold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)]">
                  Open Source
                </h3>
                <p className="mt-1 max-w-[40ch] text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)]">
                  Read the MitiMara code and exact rules on GitHub.
                </p>
              </div>
            </div>
            <Link
              href={siteConfig.links.github}
              target="_blank"
              rel="noreferrer"
              className={cn(
                depotOutlineAdaptiveBtnClass,
                "inline-flex shrink-0 items-center justify-center"
              )}
            >
              <DepotButtonLabel>
                <span>View on GitHub</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </DepotButtonLabel>
            </Link>
          </li>
        </ul>
      </div>

      <div className="depot-weave-green mt-10 flex flex-col gap-6 p-6 text-[var(--depot-on-green)] sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <h3 className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] sm:text-3xl">
            Fund Real Trees on Pi Mainnet
          </h3>
          <p className="mt-1.5 max-w-[50ch] text-sm text-[var(--depot-on-green-muted)]">
            Send a one-time gift to the open pools, or subscribe for 1 Pi to add
            Supporter perks.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:shrink-0">
          <PaymentButton
            purpose="subscribe"
            size="lg"
            className={cn(depotPrimaryBtnClass, "w-full sm:w-auto")}
            buttonText="Start Subscription"
          />
          <PaymentButton
            purpose="donate"
            size="lg"
            className={cn(depotOutlineOnGreenBtnClass, "w-full sm:w-auto")}
            buttonText="Donate 100 Pi"
            defaultAmount={100}
          />
        </div>
      </div>
    </DepotCourse>
  );
}
