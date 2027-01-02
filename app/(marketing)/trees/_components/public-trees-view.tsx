"use client";

import type { ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

import { DynamicTreesMap } from "@/components/trees/dynamic-trees-map";
import { TreeExplorerCard } from "@/components/trees/tree-explorer-card";
import { TreesFilters, type TreesViewMode } from "@/components/trees/trees-filters";
import { TreesMapLegend } from "@/components/trees/trees-map-legend";
import { TreesMapModeToggle } from "@/components/trees/trees-map-mode-toggle";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { formatDistanceKm } from "@/lib/app/status-mappers";
import type {
  LivingGridCellItem,
  LivingGridStageFilter,
  LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import type {
  PublicTreeStatusFilter,
  TreeMapMode,
} from "@/lib/trees/map-search-params";
import { defaultRadius } from "@/lib/trees/map-search-params";
import { canVerifyTree } from "@/lib/trees/map-utils";
import { cn } from "@/lib/utils";
import { PublicTreesCtaCourse } from "./public-trees-cta-course";
import { PublicTreesLedger } from "./public-trees-ledger";
import { PublicTreesNearbyBanner } from "./public-trees-nearby-banner";
import {
  PublicTreesTelemetry,
  type PublicTreesStatusCounts,
} from "./public-trees-telemetry";

type PublicTreesViewProps = {
  trees: TreeMapItemWithDistance[]; totalCounts: PublicTreesStatusCounts;
  initialGridCells?: LivingGridCellItem[];
  activeCountries: number; treesSubmitted: number;
  counts?: PublicTreesStatusCounts; activeStatus?: PublicTreeStatusFilter | null;
  activeStage?: LivingGridStageFilter;
  activeBountiesOnly?: boolean;
  timeRange?: LivingGridTimeRange;
  hasLocation?: boolean; radius?: number;
  onTelemetryFilter?: (status: PublicTreeStatusFilter | null) => void;
  onShowAllTrees?: () => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  hasActiveFilters?: boolean;
  totalMatching?: number | null;
  breadcrumbs: ReactNode; hero: ReactNode;
  interactive?: boolean; shallow?: boolean;
  initialViewMode?: TreesViewMode;
  initialZoom?: number;
};

function EmptyTreesState({
  className,
  hasAnyTrees = true,
}: {
  className?: string;
  hasAnyTrees?: boolean;
}) {
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyTitle as="h2">
          {hasAnyTrees
            ? "No trees match these filters"
            : "No public trees listed yet"}
        </EmptyTitle>
        <EmptyDescription>
          {hasAnyTrees
            ? "Reset filters above or widen your search radius to see more recorded trees."
            : "Plant or check a tree in Pi Browser to add it to the public map."}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function PublicTreesView(props: PublicTreesViewProps) {
  const {
    trees, totalCounts, initialGridCells, activeCountries, treesSubmitted, counts,
    activeStatus = null,
    activeStage = "all",
    activeBountiesOnly = false,
    timeRange = "all",
    hasLocation = false,
    radius = defaultRadius, onTelemetryFilter, onShowAllTrees,
    onLoadMore, hasMore = false, isLoadingMore = false,
    hasActiveFilters = false, totalMatching = null,
    breadcrumbs, hero,
    interactive = true, shallow = false,
    initialViewMode = "split",
    initialZoom,
  } = props;
  const [viewMode, setViewMode] = useState<TreesViewMode>(initialViewMode);
  const [selectedTreeId, setSelectedTreeId] = useState<string | null>(null);

  const handleModeChange = useCallback((nextMode: TreeMapMode) => {
    if (nextMode === "adopt-hex") {
      setViewMode((current) => (current === "list" ? "map" : current));
    }
  }, []);

  const focusTreeOnMap = useCallback(
    (treeId: string) => {
      setSelectedTreeId(treeId);
      if (viewMode === "list") {
        setViewMode("map");
        if (typeof window !== "undefined") {
          const reduceMotion =
            window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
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

  const loadMoreButton =
    hasMore && onLoadMore ? (
      <div className="flex justify-center pt-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={onLoadMore}
          disabled={isLoadingMore}
        >
          {isLoadingMore ? (
            <Loader2
              className="size-4 motion-safe:animate-spin"
              aria-hidden="true"
            />
          ) : null}
          {isLoadingMore ? "Loading more Trees…" : "Load more Trees"}
        </Button>
      </div>
    ) : null;

  const renderCard = (
    tree: TreeMapItemWithDistance,
    onFocusMap: ((treeId: string) => void) | undefined,
  ) => (
    <TreeExplorerCard
      key={tree.id}
      tree={tree}
      variant="public"
      detailHrefBase="/trees"
      selected={selectedTreeId === tree.id}
      onFocusMap={onFocusMap}
    />
  );
  const renderCards = (className?: string) => (
    <div className={className}>
      {trees.length > 0 ? (
        trees.map((tree) =>
          renderCard(tree, interactive ? focusTreeOnMap : undefined),
        )
      ) : (
        <EmptyTreesState
          hasAnyTrees={totalCounts.all > 0}
          className="flex-1 justify-start pt-8"
        />
      )}
      {loadMoreButton}
    </div>
  );

  const mapPane = (
    <div
      id="trees-map-pane"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card"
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
            initialGridCells={initialGridCells}
            livingGridEnabled
            stageFilter={activeStage}
            activeBountiesOnly={activeBountiesOnly}
            timeRange={timeRange}
            initialZoom={initialZoom}
            isVisible={viewMode !== "list"}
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
      <section className="border-b border-border bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
          {breadcrumbs}
          <div className="mt-6 grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-10">
            {hero}
            <PublicTreesTelemetry totalCounts={totalCounts}
              activeCountries={activeCountries} treesSubmitted={treesSubmitted}
              activeStatus={activeStatus}
              onTelemetryFilter={onTelemetryFilter} interactive={interactive} />
          </div>
        </div>
      </section>

      <section id="trees-explorer" className="border-b border-border bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          {interactive ? (
            <>
              <TreesMapModeToggle
                shallow={shallow}
                onModeChange={handleModeChange}
              />
              <TreesFilters
                treeCount={trees.length} locationMode="opt-in" shallow={shallow}
                variant="public" counts={counts} viewMode={viewMode} onViewModeChange={setViewMode}
              />
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 text-card-foreground">
              <p className="mr-auto font-sans text-sm font-semibold leading-none tracking-tight tabular-nums">
                {trees.length} {trees.length === 1 ? "Tree" : "Trees"}
              </p>
            </div>
          )}

          <PublicTreesNearbyBanner
            interactive={interactive} hasLocation={hasLocation}
            nearbyVerifiableCount={nearbyVerifiableCount}
            closestDistanceLabel={closestDistanceLabel} treesCount={trees.length}
            radius={radius} onShowAllTrees={onShowAllTrees}
          />

          <div
            className={cn(
              viewMode === "list"
                ? "hidden"
                : viewMode === "map"
                  ? "block"
                  : "grid gap-4 lg:h-[620px] lg:grid-cols-12 lg:items-stretch",
            )}
          >
            <div
              className={cn(
                viewMode === "map"
                  ? "h-[500px] sm:h-[580px] lg:h-[640px]"
                  : "col-span-full h-[500px] sm:h-[580px] lg:col-span-7 lg:h-full",
              )}
            >
              {mapPane}
            </div>
            {viewMode === "split" ? (
              <div className="hidden min-h-0 flex-col lg:col-span-5 lg:flex">
                {renderCards("flex flex-1 flex-col gap-3 overflow-y-auto p-1")}
              </div>
            ) : null}
          </div>
          {viewMode === "list" ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {trees.length > 0 ? (
                  trees.map((tree) => renderCard(tree, focusTreeOnMap))
                ) : (
                  <EmptyTreesState
                    hasAnyTrees={totalCounts.all > 0}
                    className="sm:col-span-2 lg:col-span-3"
                  />
                )}
              </div>
              {loadMoreButton}
            </>
          ) : null}
        </div>
      </section>

      <PublicTreesLedger
        trees={trees}
        interactive={interactive}
        totalCount={totalCounts.all}
        hasActiveFilters={hasActiveFilters}
        totalMatching={totalMatching}
      />
      <PublicTreesCtaCourse />
    </div>
  );
}
