import Link from "next/link";
import { ArrowRight, Coins, MapPin, Trees } from "lucide-react";

import {
  DepotButtonLabel,
  DepotCourse,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import {
  STARTER_POINTS,
  epochEconomyConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import { cn } from "@/lib/utils";

export function PublicTreesCtaCourse() {
  return (
    <DepotCourse tone="deep" className="py-10 sm:py-14">
      <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
        Take Part On Pi Mainnet
      </h2>

      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <article className="flex flex-col gap-4 border border-[#ffd200]/35 bg-[#0e3a2e]/55 p-6 text-[var(--depot-on-green)]">
          <div className="flex h-11 w-11 items-center justify-center border border-[#ffd200]/50 text-[var(--depot-yellow)]">
            <Trees className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="depot-display text-2xl font-bold text-[var(--depot-on-green)]">
            Plant Where You Live
          </h3>
          <p className="text-sm leading-relaxed text-[var(--depot-on-green-muted)]">
            Start with {STARTER_POINTS} free operational points. Pin a real
            tree, snap a live photo, and earn Pi shares across planting, 90-day,
            and 1-year survival checks.
          </p>
          <div className="mt-auto pt-2">
            <Link
              href="/app/plant-tree"
              className={cn(
                depotPrimaryBtnClass,
                "inline-flex items-center justify-center",
              )}
            >
              <DepotButtonLabel>Plant a Tree</DepotButtonLabel>
            </Link>
          </div>
        </article>

        <article className="flex flex-col gap-4 border border-[#ffd200]/35 bg-[#0e3a2e]/55 p-6 text-[var(--depot-on-green)]">
          <div className="flex h-11 w-11 items-center justify-center border border-[#ffd200]/50 text-[var(--depot-yellow)]">
            <MapPin className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="depot-display text-2xl font-bold text-[var(--depot-on-green)]">
            Verify Nearby Trees
          </h3>
          <p className="text-sm leading-relaxed text-[var(--depot-on-green-muted)]">
            No land needed. Inspect trees within{" "}
            {treeLogicConfig.maxVerifierDistance} km from within{" "}
            {verificationV2Config.maxPhysicalVerifyMeters} m with a fresh photo
            and earn Pi on every {epochEconomyConfig.epochDurationDays}-day
            cycle.
          </p>
          <div className="mt-auto pt-2">
            <Link
              href="/app/verify-tree"
              className={cn(
                depotPrimaryBtnClass,
                "inline-flex items-center justify-center",
              )}
            >
              <DepotButtonLabel>Check Nearby Trees</DepotButtonLabel>
            </Link>
          </div>
        </article>

        <article className="flex flex-col gap-4 border border-[#ffd200]/35 bg-[#0e3a2e]/55 p-6 text-[var(--depot-on-green)]">
          <div className="flex h-11 w-11 items-center justify-center border border-[#ffd200]/50 text-[var(--depot-yellow)]">
            <Coins className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="depot-display text-2xl font-bold text-[var(--depot-on-green)]">
            Fund Real Growth
          </h3>
          <p className="text-sm leading-relaxed text-[var(--depot-on-green-muted)]">
            Donate Pi to open 70/5/5/20 pools or sponsor a local tree drive with
            staged survival payouts.
          </p>
          <div className="mt-auto flex flex-col gap-3 pt-2">
            <Link
              href="/donate"
              className={cn(
                depotPrimaryBtnClass,
                "inline-flex items-center justify-center",
              )}
            >
              <DepotButtonLabel>Fund Trees With Pi</DepotButtonLabel>
            </Link>
            <Link
              href="/revenue-pots"
              className="depot-label inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
            >
              <span>Inspect Open Pi Pools</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </article>
      </div>
    </DepotCourse>
  );
}
