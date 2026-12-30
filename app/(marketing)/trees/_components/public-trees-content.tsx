import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Suspense } from "react";

import { Breadcrumbs } from "@/components/content/breadcrumbs";
import {
  DepotButtonLabel,
  depotOutlineOnCalicoBtnClass,
  depotPrimaryBtnOnCalicoClass,
} from "@/components/marketing/depot-primitives";
import { LoginButton } from "@/components/marketing/layout/login-button";
import { Button } from "@/components/ui/button";
import { treeLogicConfig } from "@/config/rules";
import { ACTIVE_COUNTRIES } from "@/config/site";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import { cn } from "@/lib/utils";
import { PublicTreesExplorer } from "./public-trees-explorer";
import { PublicTreesView } from "./public-trees-view";

type PublicTreesContentProps = {
  trees: TreeMapItemWithDistance[];
};

export function PublicTreesContent({ trees }: PublicTreesContentProps) {
  const verifiedCount = trees.filter(
    (tree) =>
      (tree.status === "ESTABLISHED" || tree.status === "MATURED") &&
      tree.isAuthentic === true,
  ).length;
  const verifyingCount = trees.filter(
    (tree) => tree.status === "LISTED" || tree.status === "VERIFYING",
  ).length;
  const totalCounts = {
    all: trees.length,
    verifying: verifyingCount,
    verified: verifiedCount,
  };

  const breadcrumbs = (
    <Breadcrumbs
      items={[{ label: "Home", href: "/" }, { label: "Trees Map" }]}
    />
  );

  const hero = (
    <div className="min-w-0 space-y-5 lg:col-span-7">
      <h1 className="depot-display text-[clamp(2.6rem,8vw,4.5rem)] font-extrabold text-[var(--depot-calico-ink)] [text-wrap:balance]">
        Live Trees Map
      </h1>
      <p className="max-w-[56ch] text-base leading-relaxed text-[var(--depot-calico-muted)] sm:text-lg">
        Real trees planted across {ACTIVE_COUNTRIES} countries, checked with
        fresh photos by neighbors nearby. Open any tree to see its photos and
        pinned location, or find one within{" "}
        {treeLogicConfig.maxVerifierDistance} km to check yourself.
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
            id="public-trees-signin-cta"
            buttonText="Start in Pi Browser"
            loggedInText="Open MitiMara App"
            className={cn(
              depotPrimaryBtnOnCalicoClass,
              "mx-auto w-[calc(100%-0.75rem)] sm:mx-0 sm:w-auto",
            )}
          />
        </Suspense>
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
      <Link
        href="/docs/verification-and-survival"
        className="depot-label inline-flex items-center gap-1.5 text-xs font-bold text-[var(--depot-calico-muted)] underline-offset-4 hover:text-[var(--depot-green)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-green)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-calico)]"
      >
        <span>How 2-of-3 verification works</span>
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );

  return (
    <Suspense
      fallback={
        <PublicTreesView
          trees={trees}
          totalCounts={totalCounts}
          breadcrumbs={breadcrumbs}
          hero={hero}
          interactive={false}
        />
      }
    >
      <PublicTreesExplorer
        trees={trees}
        totalCounts={totalCounts}
        breadcrumbs={breadcrumbs}
        hero={hero}
      />
    </Suspense>
  );
}
