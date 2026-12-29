import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, MapPin } from "lucide-react";

import { Breadcrumbs } from "@/components/content/breadcrumbs";
import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineOnCalicoBtnClass,
  depotPrimaryBtnOnCalicoClass,
} from "@/components/marketing/depot-primitives";
import { LoginButton } from "@/components/marketing/layout/login-button";
import { TreesFilters } from "@/components/trees/trees-filters";
import { TreesMap } from "@/components/trees/trees-map";
import { UserLocationLegend } from "@/components/trees/user-location-legend";
import { Button } from "@/components/ui/button";
import { getTreeStageMeta } from "@/lib/app/status-mappers";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import { TREE_MARKER_COLORS } from "@/lib/trees/map-utils";
import { cn } from "@/lib/utils";

const LEDGER_LIMIT = 24;

type PublicTreesContentProps = {
  trees: TreeMapItemWithDistance[];
};

export function PublicTreesContent({ trees }: PublicTreesContentProps) {
  const verifiedCount = trees.filter(
    (tree) =>
      (tree.status === "ESTABLISHED" || tree.status === "MATURED") &&
      tree.isAuthentic,
  ).length;
  const needsVerificationCount = trees.filter(
    (tree) => tree.status === "LISTED" || tree.status === "VERIFYING",
  ).length;
  const ledgerTrees = trees.slice(0, LEDGER_LIMIT);

  return (
    <div className="flex w-full flex-col">
      <DepotCourse tone="calico" seamTop={false} className="py-8 sm:py-12">
        <Breadcrumbs
          items={[{ label: "Home", href: "/" }, { label: "Trees Map" }]}
        />

        <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-10">
          <div className="min-w-0 space-y-5 lg:col-span-7">
            <h1 className="depot-display text-[clamp(2.6rem,8vw,4.5rem)] font-extrabold text-[var(--depot-calico-ink)] [text-wrap:balance]">
              Live Trees Map
            </h1>
            <p className="max-w-[56ch] text-base leading-relaxed text-[var(--depot-calico-muted)] sm:text-lg">
              Every tree here was planted by someone real and checked with fresh
              photos by people nearby. Open any tree to see its photos and
              pinned location, or find one within 2 km to check yourself.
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

          <dl className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:col-span-5">
            <div className="depot-weave-green col-span-2 flex flex-col-reverse border border-[#0b2d23] px-3.5 py-4 text-[var(--depot-on-green)] sm:col-span-1">
              <dt className="depot-label mt-1 text-xs font-bold text-[var(--depot-on-green-muted)]">
                Trees Shown
              </dt>
              <dd className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-3xl">
                {trees.length}
              </dd>
            </div>
            <div className="depot-weave-green flex flex-col-reverse border border-[#0b2d23] px-3.5 py-4 text-[var(--depot-on-green)]">
              <dt className="depot-label mt-1 text-xs font-bold text-[var(--depot-on-green-muted)]">
                Confirmed Real
              </dt>
              <dd className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-3xl">
                {verifiedCount}
              </dd>
            </div>
            <div className="depot-weave-green flex flex-col-reverse border border-[#0b2d23] px-3.5 py-4 text-[var(--depot-on-green)]">
              <dt className="depot-label mt-1 text-xs font-bold text-[var(--depot-on-green-muted)]">
                Waiting for a Check
              </dt>
              <dd className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-3xl">
                {needsVerificationCount}
              </dd>
            </div>
          </dl>
        </div>
      </DepotCourse>

      <DepotCourse tone="prose" className="py-8 sm:py-10">
        <div className="space-y-4">
          <TreesFilters treeCount={trees.length} locationMode="opt-in" />

          <div className="relative h-[62dvh] min-h-[420px] max-h-[680px] w-full overflow-hidden border-2 border-[#0b2d23] dark:border-[#ffd200]/55">
            <TreesMap
              trees={trees}
              treeDetailHrefBase="/trees"
              emptyPlantHref="/app/plant-tree"
            />

            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10">
              <div className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-none border border-[#0b2d23]/40 bg-[#f2efe6] px-3 py-2 text-xs font-medium text-[#0e2b22] dark:border-[#ffd200]/45 dark:bg-[#09271f] dark:text-[#f2efe6]">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: TREE_MARKER_COLORS.verifying }}
                  />
                  Needs a Check
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: TREE_MARKER_COLORS.verified }}
                  />
                  Confirmed Real
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: TREE_MARKER_COLORS.rejected }}
                  />
                  Reported Fake
                </span>
                <UserLocationLegend />
              </div>
            </div>
          </div>
        </div>
      </DepotCourse>

      <DepotCourse tone="green" className="py-10 sm:py-14">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
              Recorded Trees
            </h2>
            <p className="mt-1.5 text-sm text-[var(--depot-on-green-muted)] tabular-nums">
              {ledgerTrees.length > 0
                ? `Showing ${ledgerTrees.length} of ${trees.length} matching trees.`
                : "No trees match the active filters."}
            </p>
          </div>
          <Link
            href="/revenue-pots"
            className="depot-label inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
          >
            <span>Open Pi Pools</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        {ledgerTrees.length > 0 ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ledgerTrees.map((tree) => {
              const stage = getTreeStageMeta(tree.status, tree.isAuthentic);
              const badgeLabel = tree.verificationBadge ?? stage.shortLabel;
              const shortId = tree.id.slice(-6);
              return (
                <li
                  key={tree.id}
                  className="flex flex-col justify-between border border-[#ffd200]/45 bg-[#09271f]/65 p-5 text-[var(--depot-on-green)]"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="depot-display text-2xl font-bold text-[var(--depot-on-green)] tabular-nums">
                        Tree #{shortId}
                      </h3>
                      <span className="depot-label shrink-0 border border-[#ffd200]/45 px-2 py-0.5 text-xs font-bold text-[var(--depot-yellow)]">
                        {badgeLabel}
                      </span>
                    </div>

                    <dl className="space-y-1.5 text-xs text-[var(--depot-on-green-muted)]">
                      <div className="flex items-baseline justify-between gap-2">
                        <dt>Planter</dt>
                        <dd className="truncate font-semibold text-[var(--depot-on-green)]">
                          @{tree.planter.username}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt>Planted</dt>
                        <dd className="tabular-nums text-[var(--depot-on-green)]">
                          {new Date(tree.createdAt).toLocaleDateString()}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" aria-hidden="true" />
                          Pinned
                        </dt>
                        <dd className="font-mono tabular-nums text-[var(--depot-on-green)]">
                          {tree.latitude.toFixed(4)}, {tree.longitude.toFixed(4)}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-5 border-t border-dashed border-[#ffd200]/30 pt-3">
                    <Link
                      href={`/trees/${tree.id}`}
                      className="depot-label inline-flex items-center gap-1.5 text-xs font-bold text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
                    >
                      <span>See Photos and Pin</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="border border-dashed border-[#ffd200]/45 p-8 text-center text-sm text-[var(--depot-on-green-muted)]">
            No trees match these filters. Reset the filters on the map above or{" "}
            <Link
              href="/trees"
              className="font-semibold text-[var(--depot-yellow)] underline underline-offset-4"
            >
              view all trees
            </Link>
            .
          </div>
        )}
      </DepotCourse>
    </div>
  );
}
