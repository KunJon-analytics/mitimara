import Link from "next/link";
import { Suspense } from "react";

import { Breadcrumbs } from "@/components/content/breadcrumbs";
import {
  DepotButtonLabel,
  depotOutlineOnCalicoBtnClass,
  depotPrimaryBtnOnCalicoClass,
} from "@/components/marketing/depot-primitives";
import { LoginButton } from "@/components/marketing/layout/login-button";
import { Button } from "@/components/ui/button";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import { cn } from "@/lib/utils";
import { PublicTreesExplorer } from "./public-trees-explorer";
import { PublicTreesView } from "./public-trees-view";

type PublicTreesContentProps = {
  trees: TreeMapItemWithDistance[];
};

export function PublicTreesContent({ trees }: PublicTreesContentProps) {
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
        Every tree here was planted by someone real and checked with fresh
        photos by people nearby. Open any tree to see its photos and pinned
        location, or find one within 2 km to check yourself.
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
                <DepotButtonLabel>Sign in with Pi</DepotButtonLabel>
              </Link>
            </Button>
          }
        >
          <LoginButton
            id="public-trees-signin-cta"
            buttonText="Sign in with Pi"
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
    </div>
  );

  return (
    <Suspense
      fallback={
        <PublicTreesView
          trees={trees}
          breadcrumbs={breadcrumbs}
          hero={hero}
          interactive={false}
        />
      }
    >
      <PublicTreesExplorer
        trees={trees}
        breadcrumbs={breadcrumbs}
        hero={hero}
      />
    </Suspense>
  );
}
