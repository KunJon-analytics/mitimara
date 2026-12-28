import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Coins, MapPin, Trees } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ACTIVE_COUNTRIES } from "@/config/site";
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineOnCalicoBtnClass,
  depotPrimaryBtnOnCalicoClass,
} from "@/components/marketing/depot-primitives";
import NearestTreesButton from "@/app/app/(geo-needed)/verify-tree/_components/nearest-trees-button";
import { LoginButton } from "../layout/login-button";

const waysToTakePart = [
  {
    title: "Plant a tree",
    detail: "Log it on your phone with a live photo and a locked map pin.",
    icon: Trees,
  },
  {
    title: "Check a nearby tree",
    detail: "Walk over and confirm it with a fresh photo from close by.",
    icon: MapPin,
  },
  {
    title: "Fund local growth",
    detail: "Give Pi or sponsor a local tree drive where you choose.",
    icon: Coins,
  },
] as const;

export function Hero() {
  return (
    <DepotCourse
      tone="calico"
      seamTop={false}
      className="py-8 sm:py-12 lg:py-14"
    >
      <div className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-10">
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <h1 className="depot-display text-[clamp(2.85rem,9.2vw,4.9rem)] font-extrabold text-[var(--depot-calico-ink)] [text-wrap:balance]">
            Plant Trees.
            <br />
            Verify Nearby.
            <br />
            Fund Real Growth.
          </h1>

          <p className="max-w-[50ch] text-base leading-relaxed text-[var(--depot-calico-muted)] sm:text-lg">
            Log a real tree on your phone, check a nearby tree with a fresh
            photo, or fund local growth with Pi. MitiMara is live on Pi Mainnet
            across {ACTIVE_COUNTRIES} countries, with every tree and open pool
            visible to anyone.
          </p>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <Suspense
              fallback={
                <Button
                  asChild
                  className={cn(
                    depotPrimaryBtnOnCalicoClass,
                    "mx-auto w-[calc(100%-0.75rem)] sm:mx-0 sm:w-auto",
                  )}
                >
                  <Link href="/app">
                    <DepotButtonLabel>Start in Pi Browser</DepotButtonLabel>
                  </Link>
                </Button>
              }
            >
              <LoginButton
                id="hero-start-cta"
                buttonText="Start in Pi Browser"
                loggedInText="Open MitiMara App"
                className={cn(
                  depotPrimaryBtnOnCalicoClass,
                  "mx-auto w-[calc(100%-0.75rem)] sm:mx-0 sm:w-auto",
                )}
              />
            </Suspense>

            <NearestTreesButton
              buttontext="Explore Live Trees"
              hrefBase="/trees"
              searchParams={{}}
              variant="outline"
              className={cn(
                depotOutlineOnCalicoBtnClass,
                "mx-auto w-[calc(100%-0.75rem)] sm:mx-0 sm:w-auto",
              )}
            />

            <Link
              href="/donate"
              className={cn(
                depotOutlineOnCalicoBtnClass,
                "mx-auto inline-flex w-[calc(100%-0.75rem)] items-center justify-center sm:mx-0 sm:w-auto",
              )}
            >
              <DepotButtonLabel>Fund Trees With Pi</DepotButtonLabel>
            </Link>
          </div>
        </div>

        <div className="hidden lg:col-span-5 lg:block">
          <div className="depot-weave-green border border-[#0b2d23] p-6 text-[var(--depot-on-green)]">
            <div className="flex items-center justify-between gap-2 pb-4">
              <span className="depot-label text-xs font-bold text-[var(--depot-yellow)]">
                Pi Mainnet
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--depot-on-green)] tabular-nums">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 bg-[var(--depot-yellow)]"
                />
                {ACTIVE_COUNTRIES} Countries
              </span>
            </div>

            <div className="depot-seam-on-green" />

            <ul className="divide-y divide-dashed divide-[#ffd200]/30 py-2 text-sm">
              {waysToTakePart.map((item) => (
                <li key={item.title} className="flex items-start gap-3 py-3">
                  <item.icon
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--depot-yellow)]"
                  />
                  <div>
                    <p className="depot-label text-xs font-bold text-[var(--depot-on-green)]">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--depot-on-green-muted)]">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="depot-seam-on-green flex flex-wrap items-center gap-x-5 gap-y-2 pt-4">
              <Link
                href="/donate"
                className="depot-label inline-flex items-center gap-2 text-xs font-bold text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
              >
                <span>Fund Trees With Pi</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/docs"
                className="depot-label inline-flex items-center gap-2 text-xs font-bold text-[var(--depot-on-green-muted)] underline-offset-4 hover:text-[var(--depot-yellow)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
              >
                <span>Read the Full Docs</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </DepotCourse>
  );
}
