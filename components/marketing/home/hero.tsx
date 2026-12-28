import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ACTIVE_COUNTRIES } from "@/config/site";
import {
  CUTOFF_VERIFICATIONS,
  epochShareWeights,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineOnCalicoBtnClass,
  depotPrimaryBtnOnCalicoClass,
} from "@/components/marketing/depot-primitives";
import NearestTreesButton from "@/app/app/(geo-needed)/verify-tree/_components/nearest-trees-button";
import { LoginButton } from "../layout/login-button";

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
            Plant Real Trees.
            <br />
            Verify 2 of 3.
            <br />
            Earn Pi.
          </h1>

          <p className="max-w-[50ch] text-base leading-relaxed text-[var(--depot-calico-muted)] sm:text-lg">
            Geotag planted trees in Pi Browser. Nearby Users within{" "}
            <strong className="font-semibold text-[var(--depot-calico-ink)] tabular-nums">
              {treeLogicConfig.maxVerifierDistance} km
            </strong>{" "}
            inspect from within{" "}
            <strong className="font-semibold text-[var(--depot-calico-ink)] tabular-nums">
              {verificationV2Config.maxPhysicalVerifyMeters} m
            </strong>{" "}
            and complete{" "}
            <strong className="font-semibold text-[var(--depot-calico-ink)] tabular-nums">
              {CUTOFF_VERIFICATIONS}-of-{treeLogicConfig.maxNoOfTreeVerifications}
            </strong>{" "}
            Tree Verifications to earn Reward Epoch shares backed by open Pi
            Revenue Pots.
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
              buttontext="Explore Verified Trees"
              hrefBase="/trees"
              searchParams={{}}
              variant="outline"
              className={cn(
                depotOutlineOnCalicoBtnClass,
                "mx-auto w-[calc(100%-0.75rem)] sm:mx-0 sm:w-auto",
              )}
            />
          </div>
        </div>

        <div className="hidden lg:col-span-5 lg:block">
          <div className="depot-weave-green border border-[#0b2d23] p-6 text-[var(--depot-on-green)]">
            <div className="flex items-center justify-between gap-2 pb-4">
              <span className="depot-label text-xs font-bold text-[var(--depot-yellow)]">
                Pi Mainnet Status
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

            <dl className="divide-y divide-dashed divide-[#ffd200]/30 py-2 text-sm">
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-[var(--depot-on-green-muted)]">
                  Discovery Radius
                </dt>
                <dd className="depot-display text-2xl font-bold text-[var(--depot-yellow)] tabular-nums">
                  {treeLogicConfig.maxVerifierDistance} km
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-[var(--depot-on-green-muted)]">
                  Physical Check
                </dt>
                <dd className="depot-display text-2xl font-bold text-[var(--depot-yellow)] tabular-nums">
                  {verificationV2Config.maxPhysicalVerifyMeters} m
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-[var(--depot-on-green-muted)]">
                  Verification Quorum
                </dt>
                <dd className="depot-display text-2xl font-bold text-[var(--depot-yellow)] tabular-nums">
                  {CUTOFF_VERIFICATIONS} of{" "}
                  {treeLogicConfig.maxNoOfTreeVerifications}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-[var(--depot-on-green-muted)]">
                  Planter Shares
                </dt>
                <dd className="depot-display text-2xl font-bold text-[var(--depot-yellow)] tabular-nums">
                  {epochShareWeights.planting} / {epochShareWeights.survival90d} /{" "}
                  {epochShareWeights.survival365d}
                </dd>
              </div>
            </dl>

            <div className="depot-seam-on-green pt-4">
              <Link
                href="/donate"
                className="depot-label inline-flex items-center gap-2 text-xs font-bold text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
              >
                <span>Fund Open Revenue Pots</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </DepotCourse>
  );
}
