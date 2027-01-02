"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";

import { DynamicTreesMap } from "@/components/trees/dynamic-trees-map";
import { TreeExplorerCard } from "@/components/trees/tree-explorer-card";
import { TreesFilters, type TreesViewMode } from "@/components/trees/trees-filters";
import { TreesMapLegend } from "@/components/trees/trees-map-legend";
import { TreesMapModeToggle } from "@/components/trees/trees-map-mode-toggle";
import { Button } from "@/components/ui/button";
import { treeLogicConfig } from "@/config/rules";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import { formatDistanceKm } from "@/lib/app/status-mappers";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import {
  defaultRadius,
  resolveStageFilter,
  resolveTimeRange,
  resolveTreeViewMode,
  type TreeMapMode,
} from "@/lib/trees/map-search-params";
import { canVerifyTree } from "@/lib/trees/map-utils";
import { cn } from "@/lib/utils";

type AppTreesExplorerProps = {
  trees: TreeMapItemWithDistance[];
  counts?: {
    all: number;
    verifying: number;
    verified: number;
  };
};

export function AppTreesExplorer({ trees, counts }: AppTreesExplorerProps) {
  const {
    searchParams: {
      latitude,
      longitude,
      radius,
      status,
      stage,
      bounties,
      range,
      view,
      zoom,
      mode,
      hex,
    },
  } = useMapSearchParams();
  const [viewMode, setViewMode] = useState<TreesViewMode>(() =>
    hex ? "map" : resolveTreeViewMode(view, zoom, mode),
  );
  const [selectedTreeId, setSelectedTreeId] = useState<string | null>(null);

  const hasLocation = latitude !== null && longitude !== null;
  const radiusLabel = (radius ?? defaultRadius).toLocaleString("en-US");
  const activeStage = resolveStageFilter(stage, status);
  const activeBountiesOnly = Boolean(bounties);
  const activeTimeRange = resolveTimeRange(range);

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
            window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
            false;
          window.requestAnimationFrame(() => {
            document.getElementById("app-trees-map-pane")?.scrollIntoView({
              behavior: reduceMotion ? "auto" : "smooth",
              block: "start",
            });
          });
        }
      }
    },
    [viewMode],
  );

  const renderCards = (className?: string) => (
    <div className={className}>
      {trees.length > 0 ? (
        trees.map((tree) => (
          <TreeExplorerCard
            key={tree.id}
            tree={tree}
            variant="operate"
            detailHrefBase="/app/tree"
            selected={selectedTreeId === tree.id}
            onFocusMap={focusTreeOnMap}
          />
        ))
      ) : (
        <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
          No Trees match these filters.
        </div>
      )}
    </div>
  );

  const mapPane = (
    <div
      id="app-trees-map-pane"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="relative min-h-0 flex-1">
        <DynamicTreesMap
          trees={trees}
          treeDetailHrefBase="/app/tree"
          emptyPlantHref="/app/plant-tree"
          selectedTreeId={selectedTreeId}
          onSelectTreeId={setSelectedTreeId}
          stageFilter={activeStage}
          activeBountiesOnly={activeBountiesOnly}
          timeRange={activeTimeRange}
          isVisible={viewMode !== "list"}
        />
      </div>
      <TreesMapLegend variant="operate" showUserLegend />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <TreesMapModeToggle onModeChange={handleModeChange} />
      <TreesFilters
        treeCount={trees.length}
        locationMode="provider"
        variant="operate"
        counts={counts}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {hasLocation ? (
        nearbyVerifiableCount > 0 ? (
          <div className="flex flex-col gap-3 rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-card-foreground sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-success"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-foreground">
                <span className="tabular-nums">{nearbyVerifiableCount}</span>{" "}
                {nearbyVerifiableCount === 1 ? "Tree" : "Trees"} within{" "}
                {treeLogicConfig.maxVerifierDistance} km ready for Tree
                Verification
              </p>
            </div>
            <Button
              asChild
              size="sm"
              className="min-h-11 shrink-0 self-start sm:self-center"
            >
              <Link href="/app/verify-tree">Open Verify Queue</Link>
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card px-4 py-3 text-card-foreground sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              {trees.length > 0
                ? closestDistanceLabel
                  ? `No Trees within ${treeLogicConfig.maxVerifierDistance} km are waiting for Tree Verification. Closest matching Tree is ${closestDistanceLabel} away.`
                  : `No Trees are waiting for Tree Verification within ${treeLogicConfig.maxVerifierDistance} km right now.`
                : `No Trees found within ${radiusLabel} km of your location yet.`}
            </p>
            <Button
              asChild
              variant="outline"
              className="min-h-11 shrink-0 self-start sm:self-center"
            >
              <Link href="/app/plant-tree">Plant a Tree</Link>
            </Button>
          </div>
        )
      ) : null}

      <div
        className={cn(
          viewMode === "list"
            ? "hidden"
            : viewMode === "map"
              ? "block"
              : "grid gap-4 lg:h-[calc(100dvh-15rem)] lg:min-h-[560px] lg:grid-cols-12 lg:items-stretch",
        )}
      >
        <div
          className={cn(
            viewMode === "map"
              ? "h-[440px] sm:h-[540px] lg:h-[600px]"
              : "col-span-full h-[440px] sm:h-[540px] lg:col-span-7 lg:h-full",
          )}
        >
          {mapPane}
        </div>
        {viewMode === "split" ? (
          <div className="hidden min-h-0 flex-col lg:col-span-5 lg:flex">
            {renderCards("flex flex-col flex-1 overflow-y-auto p-1 gap-3")}
          </div>
        ) : null}
      </div>
      {viewMode === "list" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {trees.length > 0 ? (
            trees.map((tree) => (
              <TreeExplorerCard
                key={tree.id}
                tree={tree}
                variant="operate"
                detailHrefBase="/app/tree"
                selected={selectedTreeId === tree.id}
                onFocusMap={focusTreeOnMap}
              />
            ))
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground sm:col-span-2 lg:col-span-3">
              No Trees match these filters.
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
