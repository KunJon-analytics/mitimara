"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Coins,
  MapPin,
  Target,
  TreePine,
  Trees,
} from "lucide-react";

import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineAdaptiveBtnClass,
  depotOutlineOnGreenBtnClass,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import { DynamicTreesMap } from "@/components/trees/dynamic-trees-map";
import { TreeExplorerCard } from "@/components/trees/tree-explorer-card";
import { TreesFilters, type TreesViewMode } from "@/components/trees/trees-filters";
import { TreesMapLegend } from "@/components/trees/trees-map-legend";
import {
  STARTER_POINTS,
  epochEconomyConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import { ACTIVE_COUNTRIES } from "@/config/site";
import { formatDistanceKm, getTreeStageMeta } from "@/lib/app/status-mappers";
import { toCloudinaryThumbnailUrl } from "@/lib/media/thumbnail";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import type { PublicTreeStatusFilter } from "@/lib/trees/map-search-params";
import { defaultRadius } from "@/lib/trees/map-search-params";
import { canVerifyTree } from "@/lib/trees/map-utils";
import { cn } from "@/lib/utils";

const LEDGER_PAGE_SIZE = 18;

type StatusCounts = {
  all: number;
  verifying: number;
  verified: number;
};

type PublicTreesViewProps = {
  trees: TreeMapItemWithDistance[];
  totalCounts: StatusCounts;
  counts?: StatusCounts;
  activeStatus?: PublicTreeStatusFilter | null;
  hasLocation?: boolean;
  radius?: number;
  onTelemetryFilter?: (status: PublicTreeStatusFilter | null) => void;
  onShowAllTrees?: () => void;
  breadcrumbs: ReactNode;
  hero: ReactNode;
  interactive?: boolean;
  shallow?: boolean;
};

function getLedgerBadge(tree: TreeMapItemWithDistance): {
  label: string;
  pending: boolean;
} {
  const stage = getTreeStageMeta(tree.status, tree.isAuthentic);
  if (stage.tone === "warning" || stage.tone === "info") {
    return { label: "Needs a Check", pending: true };
  }
  if (stage.tone === "destructive") {
    return { label: "Reported Fake", pending: false };
  }
  if (stage.tone === "success") {
    const badge = tree.verificationBadge?.trim();
    return {
      label: badge && badge !== "Planted" ? badge : "Confirmed Real",
      pending: false,
    };
  }
  return { label: stage.shortLabel, pending: false };
}

export function PublicTreesView({
  trees,
  totalCounts,
  counts,
  activeStatus = null,
  hasLocation = false,
  radius = defaultRadius,
  onTelemetryFilter,
  onShowAllTrees,
  breadcrumbs,
  hero,
  interactive = true,
  shallow = false,
}: PublicTreesViewProps) {
  const [viewMode, setViewMode] = useState<TreesViewMode>("split");
  const [selectedTreeId, setSelectedTreeId] = useState<string | null>(null);
  const [ledgerPage, setLedgerPage] = useState<{
    trees: TreeMapItemWithDistance[];
    count: number;
  }>({ trees, count: LEDGER_PAGE_SIZE });
  const visibleLedgerCount =
    ledgerPage.trees === trees ? ledgerPage.count : LEDGER_PAGE_SIZE;

  const focusTreeOnMap = useCallback(
    (treeId: string) => {
      setSelectedTreeId(treeId);
      if (viewMode === "list") {
        setViewMode("map");
        if (typeof window !== "undefined") {
          const reduceMotion =
            window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
            false;
          window.requestAnimationFrame(() => {
            document.getElementById("trees-map-pane")?.scrollIntoView({
              behavior: reduceMotion ? "auto" : "smooth",
              block: "start",
            });
          });
        }
      }
    },
    [viewMode],
  );

  const nearbyVerifiableCount = useMemo(
    () => trees.filter((tree) => canVerifyTree(tree)).length,
    [trees],
  );

  const closestDistanceLabel = useMemo(() => {
    const closest = trees.reduce<number | null>((best, tree) => {
      if (typeof tree.distance !== "number" || !Number.isFinite(tree.distance)) {
        return best;
      }
      return best === null ? tree.distance : Math.min(best, tree.distance);
    }, null);
    return formatDistanceKm(closest ?? undefined);
  }, [trees]);

  const ledgerTrees = trees.slice(0, visibleLedgerCount);
  const remainingLedgerCount = Math.max(
    0,
    trees.length - ledgerTrees.length,
  );
  const radiusLabel = radius.toLocaleString("en-US");

  const tiles: {
    key: string;
    label: string;
    value: number;
    note?: string;
    status: PublicTreeStatusFilter | null;
    highlight?: boolean;
  }[] = [
    {
      key: "all",
      label: "Live Trees",
      value: totalCounts.all,
      note: `${ACTIVE_COUNTRIES} countries`,
      status: null,
    },
    {
      key: "verified",
      label: "Confirmed Real",
      value: totalCounts.verified,
      status: "MATURED",
    },
    {
      key: "verifying",
      label: "Need a Check",
      value: totalCounts.verifying,
      status: "VERIFYING",
      highlight: true,
    },
  ];

  const tileClass = (tile: (typeof tiles)[number], selected: boolean) =>
    cn(
      "depot-weave-green flex h-full flex-col border-2 px-3.5 py-4 text-left text-[var(--depot-on-green)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-calico)]",
      tile.highlight
        ? "border-[#ffd200]"
        : "border-[#0b2d23] dark:border-[#ffd200]/45",
      selected &&
        "ring-2 ring-[#ffd200] ring-offset-2 ring-offset-[var(--depot-calico)]",
    );

  const renderCards = (className?: string) => (
    <div className={className}>
      {trees.length > 0 ? (
        trees.map((tree) => (
          <TreeExplorerCard
            key={tree.id}
            tree={tree}
            variant="public"
            detailHrefBase="/trees"
            selected={selectedTreeId === tree.id}
            onFocusMap={interactive ? focusTreeOnMap : undefined}
          />
        ))
      ) : (
        <div className="border border-dashed border-[#0e3a2e]/35 p-6 text-center text-sm text-[#3a564c] dark:border-[#ffd200]/35 dark:text-[#c2d4cb]">
          No trees match these filters.
        </div>
      )}
    </div>
  );

  const mapPane = (
    <div
      id="trees-map-pane"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-none border-2 border-[#0e3a2e] bg-[#f2efe6] dark:border-[#ffd200]/55 dark:bg-[#09271f]"
    >
      <div className="relative min-h-0 flex-1">
        {interactive ? (
          <DynamicTreesMap
            trees={trees}
            treeDetailHrefBase="/trees"
            emptyPlantHref="/app/plant-tree"
            shallow={shallow}
            selectedTreeId={selectedTreeId}
            onSelectTreeId={setSelectedTreeId}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-card text-sm text-muted-foreground">
            Loading map…
          </div>
        )}
      </div>
      <TreesMapLegend variant="public" showUserLegend={interactive} />
    </div>
  );

  return (
    <div className="flex w-full flex-col">
      <DepotCourse tone="calico" seamTop={false} className="py-8 sm:py-12">
        {breadcrumbs}

        <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-10">
          {hero}

          {interactive ? (
            <div
              role="group"
              aria-label="Filter Trees by verification status"
              className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:col-span-5"
            >
              {tiles.map((tile) => (
                <button
                  key={tile.key}
                  type="button"
                  aria-pressed={activeStatus === tile.status}
                  onClick={() => onTelemetryFilter?.(tile.status)}
                  className={cn(
                    tileClass(tile, activeStatus === tile.status),
                    tile.key === "all" && "col-span-2 sm:col-span-1",
                  )}
                >
                  <span className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-3xl">
                    {tile.value.toLocaleString("en-US")}
                  </span>
                  {tile.note ? (
                    <span className="mt-1 text-[11px] font-medium text-[var(--depot-on-green-muted)] tabular-nums">
                      {tile.note}
                    </span>
                  ) : null}
                  <span className="depot-label mt-1.5 text-xs font-bold text-[var(--depot-on-green-muted)]">
                    {tile.label}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <dl className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:col-span-5">
              {tiles.map((tile) => (
                <div
                  key={tile.key}
                  className={cn(
                    tileClass(tile, false),
                    "flex-col-reverse",
                    tile.key === "all" && "col-span-2 sm:col-span-1",
                  )}
                >
                  <dt className="depot-label mt-1.5 text-xs font-bold text-[var(--depot-on-green-muted)]">
                    {tile.label}
                  </dt>
                  <dd className="flex flex-col">
                    <span className="depot-display text-2xl font-extrabold text-[var(--depot-yellow)] tabular-nums sm:text-3xl">
                      {tile.value.toLocaleString("en-US")}
                    </span>
                    {tile.note ? (
                      <span className="mt-1 text-[11px] font-medium text-[var(--depot-on-green-muted)] tabular-nums">
                        {tile.note}
                      </span>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </DepotCourse>

      <DepotCourse id="trees-explorer" tone="prose" className="py-8 sm:py-10">
        <div className="space-y-4">
          {interactive ? (
            <TreesFilters
              treeCount={trees.length}
              locationMode="opt-in"
              shallow={shallow}
              variant="public"
              counts={counts}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-none border-2 border-[#0e3a2e] bg-[#f2efe6] p-3 text-[#0e2b22] dark:border-[#ffd200]/60 dark:bg-[#0d2f25] dark:text-[#f2efe6]">
              <p className="mr-auto font-display text-sm font-bold uppercase leading-none tracking-[-0.015em] tabular-nums">
                {trees.length} {trees.length === 1 ? "Tree" : "Trees"}
              </p>
            </div>
          )}

          {interactive && hasLocation ? (
            nearbyVerifiableCount > 0 ? (
              <div className="depot-weave-green flex flex-col gap-3 border-2 border-[#ffd200] px-4 py-4 text-[var(--depot-on-green)] sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <div className="min-w-0 space-y-1">
                  <p className="depot-display text-xl font-extrabold text-[var(--depot-yellow)] tabular-nums">
                    {nearbyVerifiableCount}{" "}
                    {nearbyVerifiableCount === 1 ? "tree" : "trees"} within{" "}
                    {treeLogicConfig.maxVerifierDistance} km need a neighbor
                    check
                  </p>
                  <p className="text-sm leading-relaxed text-[var(--depot-on-green-muted)]">
                    Walk within{" "}
                    {verificationV2Config.maxPhysicalVerifyMeters} m, snap a
                    fresh photo, and earn Pi shares in the{" "}
                    {epochEconomyConfig.epochDurationDays}-day payout cycle.
                  </p>
                </div>
                <Link
                  href="/app/verify-tree"
                  className={cn(
                    depotPrimaryBtnClass,
                    "inline-flex shrink-0 items-center justify-center self-start sm:self-center",
                  )}
                >
                  <DepotButtonLabel>Check Nearest Tree</DepotButtonLabel>
                </Link>
              </div>
            ) : trees.length > 0 ? (
              <div className="flex flex-col gap-3 rounded-none border-2 border-[#0e3a2e]/25 bg-[#e7e2d4] px-4 py-4 text-[#0e2b22] sm:flex-row sm:items-center sm:justify-between sm:gap-6 dark:border-[#ffd200]/40 dark:bg-[#09271f] dark:text-[#f2efe6]">
                <p className="text-sm leading-relaxed">
                  No trees within {treeLogicConfig.maxVerifierDistance} km need
                  a check right now.
                  {closestDistanceLabel
                    ? ` Closest matching tree is ${closestDistanceLabel} away.`
                    : ""}
                </p>
                <Link
                  href="/app/plant-tree"
                  className={cn(
                    depotOutlineAdaptiveBtnClass,
                    "inline-flex shrink-0 items-center justify-center self-start sm:self-center",
                  )}
                >
                  <DepotButtonLabel>Plant a Tree Here</DepotButtonLabel>
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-3 rounded-none border-2 border-dashed border-[#ffd200] bg-[#0e3a2e] px-4 py-4 text-[#f2efe6] sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <p className="text-sm leading-relaxed">
                  No trees pinned within {radiusLabel} km yet — be the first
                  planter in your neighborhood.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onShowAllTrees?.()}
                    disabled={!onShowAllTrees}
                    className={cn(
                      depotPrimaryBtnClass,
                      "inline-flex items-center justify-center disabled:pointer-events-none disabled:opacity-60",
                    )}
                  >
                    <DepotButtonLabel>Show All Global Trees</DepotButtonLabel>
                  </button>
                  <Link
                    href="/app/plant-tree"
                    className={cn(
                      depotOutlineOnGreenBtnClass,
                      "inline-flex items-center justify-center",
                    )}
                  >
                    <DepotButtonLabel>Plant the First Tree</DepotButtonLabel>
                  </Link>
                </div>
              </div>
            )
          ) : null}

          {viewMode === "list" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {trees.length > 0 ? (
                trees.map((tree) => (
                  <TreeExplorerCard
                    key={tree.id}
                    tree={tree}
                    variant="public"
                    detailHrefBase="/trees"
                    selected={selectedTreeId === tree.id}
                    onFocusMap={focusTreeOnMap}
                  />
                ))
              ) : (
                <div className="border border-dashed border-[#0e3a2e]/35 p-8 text-center text-sm text-[#3a564c] sm:col-span-2 lg:col-span-3 dark:border-[#ffd200]/35 dark:text-[#c2d4cb]">
                  No trees match these filters.
                </div>
              )}
            </div>
          ) : viewMode === "map" ? (
            <div className="h-[500px] sm:h-[580px] lg:h-[640px]">
              {mapPane}
            </div>
          ) : (
            <div className="grid gap-4 lg:h-[620px] lg:grid-cols-12 lg:items-stretch">
              <div className="col-span-full h-[500px] sm:h-[580px] lg:col-span-7 lg:h-full">
                {mapPane}
              </div>
              <div className="hidden min-h-0 flex-col lg:col-span-5 lg:flex">
                {renderCards("flex-1 space-y-3 overflow-y-auto p-1")}
              </div>
            </div>
          )}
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
          <>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ledgerTrees.map((tree) => {
                const badge = getLedgerBadge(tree);
                const shortId = tree.id.slice(-6);
                const speciesName = tree.speciesName?.trim() || null;
                const altText = speciesName
                  ? `${speciesName} — Tree #${shortId}`
                  : `Tree #${shortId}`;
                const thumbnailUrl = toCloudinaryThumbnailUrl(
                  tree.thumbnailUrl,
                  { width: 640, height: 400 },
                );
                const distanceLabel = formatDistanceKm(tree.distance);
                const checkCount = tree.verificationCount ?? 0;

                return (
                  <li
                    key={tree.id}
                    className="flex flex-col border border-[#ffd200]/45 bg-[#09271f]/65 text-[var(--depot-on-green)]"
                  >
                    <div
                      className={cn(
                        "relative aspect-[16/10] w-full overflow-hidden border-b border-[#ffd200]/30",
                        thumbnailUrl ? "bg-[#e7e2d4]" : "bg-[#09271f]",
                      )}
                    >
                      {thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbnailUrl}
                          alt={altText}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          role="img"
                          aria-label={altText}
                          className="flex h-full w-full items-center justify-center"
                        >
                          <TreePine
                            className="h-10 w-10 text-[#ffd200]/80"
                            aria-hidden="true"
                          />
                        </div>
                      )}
                    </div>

                    {badge.pending ? (
                      <div
                        aria-hidden="true"
                        className="h-1 w-full bg-[#ffd200]"
                      />
                    ) : null}

                    <div className="flex flex-1 flex-col gap-3 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3
                            className={cn(
                              "depot-display text-2xl font-bold text-[var(--depot-on-green)]",
                              !speciesName && "tabular-nums",
                            )}
                          >
                            {speciesName ?? `Tree #${shortId}`}
                          </h3>
                          {speciesName ? (
                            <p className="mt-1 font-mono text-[11px] leading-none tabular-nums text-[var(--depot-on-green-muted)]">
                              Tree #{shortId}
                            </p>
                          ) : null}
                        </div>
                        <span className="depot-label shrink-0 border border-[#ffd200]/45 px-2 py-0.5 text-xs font-bold text-[var(--depot-yellow)]">
                          {badge.label}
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
                          <dt>Checks</dt>
                          <dd className="tabular-nums text-[var(--depot-on-green)]">
                            {checkCount}{" "}
                            {checkCount === 1 ? "check" : "checks"}
                          </dd>
                        </div>
                        {distanceLabel ? (
                          <div className="flex items-baseline justify-between gap-2">
                            <dt>Distance</dt>
                            <dd className="tabular-nums text-[var(--depot-on-green)]">
                              {distanceLabel}
                            </dd>
                          </div>
                        ) : null}
                        <div className="flex items-baseline justify-between gap-2">
                          <dt className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            Pinned
                          </dt>
                          <dd className="font-mono tabular-nums text-[var(--depot-on-green)]">
                            {tree.latitude.toFixed(4)},{" "}
                            {tree.longitude.toFixed(4)}
                          </dd>
                        </div>
                        {tree.localBounty ? (
                          <div className="flex items-start justify-between gap-2">
                            <dt className="inline-flex shrink-0 items-center gap-1">
                              <Target className="h-3 w-3" aria-hidden="true" />
                              Local Bounty
                            </dt>
                            <dd className="min-w-0 truncate text-right font-semibold text-[var(--depot-on-green)]">
                              {tree.localBounty.title}
                            </dd>
                          </div>
                        ) : null}
                      </dl>

                      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-dashed border-[#ffd200]/30 pt-3">
                        <Link
                          href={`/trees/${tree.id}`}
                          className="depot-label inline-flex items-center gap-1.5 text-xs font-bold text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
                        >
                          <span>See Photos and Pin</span>
                          <ArrowRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </Link>
                        {canVerifyTree(tree) ? (
                          <Link
                            href="/app/verify-tree"
                            className="depot-label inline-flex items-center gap-1.5 text-xs font-bold text-[var(--depot-on-green)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
                          >
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Verify Nearby</span>
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {interactive && remainingLedgerCount > 0 ? (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={() =>
                    setLedgerPage({
                      trees,
                      count: visibleLedgerCount + LEDGER_PAGE_SIZE,
                    })
                  }
                  className={cn(
                    depotOutlineOnGreenBtnClass,
                    "inline-flex items-center justify-center",
                  )}
                >
                  <DepotButtonLabel>
                    Show More Trees ({remainingLedgerCount} more)
                  </DepotButtonLabel>
                </button>
              </div>
            ) : null}
          </>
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
              tree, snap a live photo, and earn Pi shares across planting,
              90-day, and 1-year survival checks.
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
              {verificationV2Config.maxPhysicalVerifyMeters} m with a fresh
              photo and earn Pi on every{" "}
              {epochEconomyConfig.epochDurationDays}-day cycle.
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
              Donate Pi to open 70/5/5/20 pools or sponsor a local tree drive
              with staged survival payouts.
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
    </div>
  );
}
