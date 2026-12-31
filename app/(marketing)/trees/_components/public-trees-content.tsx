import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Suspense } from "react";

import { Breadcrumbs } from "@/components/content/breadcrumbs";
import { LoginButton } from "@/components/marketing/layout/login-button";
import { Button } from "@/components/ui/button";
import { treeLogicConfig } from "@/config/rules";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import { PublicTreesExplorer } from "./public-trees-explorer";
import { PublicTreesView } from "./public-trees-view";

type PublicTreesContentProps = {
  trees: TreeMapItemWithDistance[];
  activeCountries: number;
  treesSubmitted: number;
};

export function PublicTreesContent({
  trees,
  activeCountries,
  treesSubmitted,
}: PublicTreesContentProps) {
  const countryLabel =
    activeCountries > 0
      ? `across ${activeCountries} ${activeCountries === 1 ? "country" : "countries"}`
      : "around the world";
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
    <div className="flex min-w-0 flex-col gap-5 lg:col-span-7">
      <h1 className="font-serif text-[clamp(2.75rem,8vw,4.5rem)] font-semibold leading-[1.04] tracking-[-0.025em] text-foreground [text-wrap:balance]">
        Live Trees Map
      </h1>
      <p className="max-w-[56ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
        Real trees planted {countryLabel}, checked with fresh photos by
        neighbors nearby. Open any tree to see its photos and pinned location,
        or find one within {treeLogicConfig.maxVerifierDistance} km to check
        yourself.
      </p>
      <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
        <Suspense
          fallback={
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link href="/app">Open in Pi Browser</Link>
            </Button>
          }
        >
          <LoginButton
            id="public-trees-signin-cta"
            size="lg"
            buttonText="Open in Pi Browser"
            loggedInText="Open MitiMara App"
            className="w-full sm:w-auto"
          />
        </Suspense>
        <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
          <Link href="/donate">Fund Trees With Pi</Link>
        </Button>
      </div>
      <Link
        href="/docs/verification-and-survival"
        className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span>How 2-of-3 verification works</span>
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </div>
  );

  return (
    <Suspense
      fallback={
        <PublicTreesView
          trees={trees}
          totalCounts={totalCounts}
          activeCountries={activeCountries}
          treesSubmitted={treesSubmitted}
          breadcrumbs={breadcrumbs}
          hero={hero}
          interactive={false}
        />
      }
    >
      <PublicTreesExplorer
        trees={trees}
        totalCounts={totalCounts}
        activeCountries={activeCountries}
        treesSubmitted={treesSubmitted}
        breadcrumbs={breadcrumbs}
        hero={hero}
      />
    </Suspense>
  );
}
