"use client";

import type { ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";

import { DepotCourse } from "@/components/marketing/depot-primitives";
import { DynamicTreesMap } from "@/components/trees/dynamic-trees-map";
import { TreeExplorerCard } from "@/components/trees/tree-explorer-card";
import { TreesFilters, type TreesViewMode } from "@/components/trees/trees-filters";
import { TreesMapLegend } from "@/components/trees/trees-map-legend";
import { formatDistanceKm } from "@/lib/app/status-mappers";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import type { PublicTreeStatusFilter } from "@/lib/trees/map-search-params";
import { defaultRadius } from "@/lib/trees/map-search-params";
import { canVerifyTree } from "@/lib/trees/map-utils";
import { PublicTreesCtaCourse } from "./public-trees-cta-course";
import { PublicTreesLedger } from "./public-trees-ledger";
import { PublicTreesNearbyBanner } from "./public-trees-nearby-banner";
import {
  PublicTreesTelemetry,
  type PublicTreesStatusCounts,
} from "./public-trees-telemetry";

type PublicTreesViewProps = {
  trees: TreeMapItemWithDistance[]; totalCounts: PublicTreesStatusCounts;
  counts?: PublicTreesStatusCounts; activeStatus?: PublicTreeStatusFilter | null;
  hasLocation?: boolean; radius?: number;
  onTelemetryFilter?: (status: PublicTreeStatusFilter | null) => void;
  onShowAllTrees?: () => void; breadcrumbs: ReactNode; hero: ReactNode;
  interactive?: boolean; shallow?: boolean;
};

export function PublicTreesView(props: PublicTreesViewProps) {
  const {
    trees, totalCounts, counts, activeStatus = null, hasLocation = false,
    radius = defaultRadius, onTelemetryFilter, onShowAllTrees, breadcrumbs, hero,
    interactive = true, shallow = false,
  } = props;
  const [viewMode, setViewMode] = useState<TreesViewMode>("split");
  const [selectedTreeId, setSelectedTreeId] = useState<string | null>(null);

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
        <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 border border-dashed border-[#0e3a2e]/35 p-6 text-center text-sm text-[#3a564c] dark:border-[#ffd200]/35 dark:text-[#c2d4cb]">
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
            trees={trees} treeDetailHrefBase="/trees" emptyPlantHref="/app/plant-tree"
            shallow={shallow} selectedTreeId={selectedTreeId} onSelectTreeId={setSelectedTreeId}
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
          <PublicTreesTelemetry totalCounts={totalCounts} activeStatus={activeStatus}
            onTelemetryFilter={onTelemetryFilter} interactive={interactive} />
        </div>
      </DepotCourse>

      <DepotCourse id="trees-explorer" tone="prose" className="py-8 sm:py-10">
        <div className="space-y-4">
          {interactive ? (
            <TreesFilters
              treeCount={trees.length} locationMode="opt-in" shallow={shallow}
              variant="public" counts={counts} viewMode={viewMode} onViewModeChange={setViewMode}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-none border-2 border-[#0e3a2e] bg-[#f2efe6] p-3 text-[#0e2b22] dark:border-[#ffd200]/60 dark:bg-[#0d2f25] dark:text-[#f2efe6]">
              <p className="mr-auto font-display text-sm font-bold uppercase leading-none tracking-[-0.015em] tabular-nums">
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

          {viewMode === "list" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {trees.length > 0 ? (
                trees.map((tree) => renderCard(tree, focusTreeOnMap))
              ) : (
                <div className="border border-dashed border-[#0e3a2e]/35 p-8 text-center text-sm text-[#3a564c] sm:col-span-2 lg:col-span-3 dark:border-[#ffd200]/35 dark:text-[#c2d4cb]">
                  No trees match these filters.
                </div>
              )}
            </div>
          ) : viewMode === "map" ? (
            <div className="h-[500px] sm:h-[580px] lg:h-[640px]">{mapPane}</div>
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

      <PublicTreesLedger trees={trees} interactive={interactive} />
      <PublicTreesCtaCourse />
    </div>
  );
}
