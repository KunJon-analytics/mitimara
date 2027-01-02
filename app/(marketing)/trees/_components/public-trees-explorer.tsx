"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { useMapSearchParams } from "@/hooks/use-map-search-params";
import {
  DEFAULT_TREES_RADIUS_KM,
  filterAndSortTreesByDistance,
  isValidCoordinate,
} from "@/lib/queries/rules";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import type {
  LivingGridCellItem,
  LivingGridStageFilter,
  LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import type {
  PublicTreeStatusFilter,
  SortBy,
} from "@/lib/trees/map-search-params";
import {
  defaultRadius,
  resolveStageFilter,
  resolveTimeRange,
  resolveTreeViewMode,
} from "@/lib/trees/map-search-params";
import { matchesTreeSearchQuery } from "@/lib/trees/map-utils";
import {
  buildPublicTreesFilterSignature,
  buildPublicTreesQueryString,
  getDefaultPublicTreesFilterParams,
  hasActivePublicTreesFilters,
} from "@/lib/trees/public-trees-query";

import { PublicTreesView } from "./public-trees-view";

const LOAD_MORE_PAGE_SIZE = 24;
const FILTER_PAGE_SIZE = 48;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_FILTER_SIGNATURE = buildPublicTreesFilterSignature(
  getDefaultPublicTreesFilterParams(),
);

type PublicTreesPageResponse = {
  trees: TreeMapItemWithDistance[];
  hasMore: boolean;
  nextOffset: number;
  totalMatching?: number;
};

type PublicTreesExplorerProps = {
  trees: TreeMapItemWithDistance[];
  initialGridCells?: LivingGridCellItem[];
  totalCounts: { all: number; verifying: number; verified: number };
  activeCountries: number;
  treesSubmitted: number;
  breadcrumbs: ReactNode;
  hero: ReactNode;
};

function matchesPublicVerified(tree: TreeMapItemWithDistance): boolean {
  return (
    (tree.status === "ESTABLISHED" || tree.status === "MATURED") &&
    tree.isAuthentic === true
  );
}

function matchesPublicStatusFilter(
  tree: TreeMapItemWithDistance,
  status: PublicTreeStatusFilter | null,
): boolean {
  if (status === "VERIFYING") {
    return tree.status === "LISTED" || tree.status === "VERIFYING";
  }
  if (status === "MATURED") {
    return matchesPublicVerified(tree);
  }
  if (tree.status === "LISTED" || tree.status === "VERIFYING") {
    return true;
  }
  return matchesPublicVerified(tree);
}

function matchesPublicStageFilter(
  tree: TreeMapItemWithDistance,
  stage: LivingGridStageFilter,
): boolean {
  switch (stage) {
    case "all":
      return matchesPublicStatusFilter(tree, null);
    case "needs_check":
      return (
        matchesPublicStatusFilter(tree, "VERIFYING") ||
        tree.hasOpenMilestone === true
      );
    case "confirmed_planting": {
      if (matchesPublicVerified(tree)) return true;
      if (tree.verifiedMilestoneStages?.includes("PLANTING")) return true;
      return (
        tree.verificationBadge === "Planted" ||
        tree.verificationBadge === "90-Day Proven" ||
        tree.verificationBadge === "1-Year Proven"
      );
    }
    case "survived_90d": {
      if (tree.verifiedMilestoneStages) {
        return tree.verifiedMilestoneStages.includes("SURVIVAL_90D");
      }
      const badge = tree.verificationBadge;
      return badge === "90-Day Proven" || badge === "1-Year Proven";
    }
    case "survived_365d":
      if (tree.verifiedMilestoneStages) {
        return tree.verifiedMilestoneStages.includes("SURVIVAL_365D");
      }
      return tree.verificationBadge === "1-Year Proven";
    default:
      return true;
  }
}

function getCutoffForTimeRange(
  timeRange: LivingGridTimeRange,
  nowMs: number,
): number | null {
  if (timeRange === "30d") return nowMs - 30 * DAY_MS;
  if (timeRange === "90d") return nowMs - 90 * DAY_MS;
  if (timeRange === "1y") return nowMs - 365 * DAY_MS;
  return null;
}

function applyPublicTreeFilters(
  trees: readonly TreeMapItemWithDistance[],
  params: {
    latitude: number | null;
    longitude: number | null;
    stage: LivingGridStageFilter;
    activeBountiesOnly: boolean;
    timeRange: LivingGridTimeRange;
    sortBy: SortBy;
    radius: number | null;
    query: string;
  },
): TreeMapItemWithDistance[] {
  const radius = params.radius ?? DEFAULT_TREES_RADIUS_KM;
  const cutoff = getCutoffForTimeRange(params.timeRange, Date.now());
  const stageFiltered = trees
    .filter((tree) => matchesTreeSearchQuery(tree, params.query))
    .filter((tree) => matchesPublicStageFilter(tree, params.stage))
    .filter((tree) =>
      params.activeBountiesOnly ? Boolean(tree.localBounty) : true,
    )
    .filter((tree) => {
      if (cutoff === null) return true;
      const createdAt = new Date(tree.createdAt).getTime();
      return Number.isFinite(createdAt) && createdAt >= cutoff;
    });

  const ordered = [...stageFiltered];
  if (params.sortBy === "oldest") {
    ordered.sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
  } else if (params.sortBy === "newest") {
    ordered.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  if (!isValidCoordinate(params.latitude, params.longitude)) {
    return ordered;
  }

  return filterAndSortTreesByDistance(ordered, {
    latitude: params.latitude,
    longitude: params.longitude,
    radius,
    sortBy: params.sortBy,
  });
}

export function PublicTreesExplorer({
  trees,
  initialGridCells,
  totalCounts,
  activeCountries,
  treesSubmitted,
  breadcrumbs,
  hero,
}: PublicTreesExplorerProps) {
  const {
    searchParams: {
      latitude,
      longitude,
      status,
      stage,
      bounties,
      range,
      sortBy,
      radius,
      query,
      view,
      zoom,
      mode,
      hex,
    },
    updateSearchParams,
  } = useMapSearchParams({ shallow: true });
  const initialViewMode = hex
    ? "map"
    : resolveTreeViewMode(view, zoom, mode);
  const initialZoom =
    typeof zoom === "number" && Number.isFinite(zoom) ? zoom : undefined;

  const activeStage = resolveStageFilter(stage, status);
  const activeBountiesOnly = Boolean(bounties);
  const activeTimeRange = resolveTimeRange(range);
  const [loadedTrees, setLoadedTrees] =
    useState<TreeMapItemWithDistance[]>(trees);
  const [hasMore, setHasMore] = useState(totalCounts.all > trees.length);
  const [nextOffset, setNextOffset] = useState(trees.length);
  const [totalMatching, setTotalMatching] = useState<number | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const filterParams = {
    latitude,
    longitude,
    status,
    stage,
    bounties,
    range,
    sortBy,
    radius,
    query,
  };
  const filterSignature = buildPublicTreesFilterSignature(filterParams);
  const hasActiveFilters = hasActivePublicTreesFilters(filterParams);
  const lastFilterSignatureRef = useRef(DEFAULT_FILTER_SIGNATURE);

  useEffect(() => {
    if (lastFilterSignatureRef.current === filterSignature) return;
    lastFilterSignatureRef.current = filterSignature;
    if (filterSignature === DEFAULT_FILTER_SIGNATURE) {
      const resetTimer = setTimeout(() => {
        setLoadedTrees(trees);
        setHasMore(totalCounts.all > trees.length);
        setNextOffset(trees.length);
        setTotalMatching(null);
      }, 0);
      return () => clearTimeout(resetTimer);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const queryString = buildPublicTreesQueryString({
        limit: FILTER_PAGE_SIZE,
        offset: 0,
        query,
        stage: activeStage,
        activeBountiesOnly: activeBountiesOnly,
        timeRange: activeTimeRange,
        sortBy,
        latitude,
        longitude,
        radius,
      });
      fetch(`/api/trees/public?${queryString}`, {
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Public tree filter request failed: ${response.status}`);
          }
          return (await response.json()) as PublicTreesPageResponse;
        })
        .then((data) => {
          if (controller.signal.aborted) return;
          if (Array.isArray(data.trees)) {
            setLoadedTrees(data.trees);
            setHasMore(Boolean(data.hasMore));
            setNextOffset(
              typeof data.nextOffset === "number"
                ? data.nextOffset
                : data.trees.length,
            );
            setTotalMatching(
              typeof data.totalMatching === "number"
                ? data.totalMatching
                : null,
            );
          }
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    activeBountiesOnly,
    activeStage,
    activeTimeRange,
    filterSignature,
    latitude,
    longitude,
    query,
    radius,
    sortBy,
    totalCounts.all,
    trees,
  ]);

  const visibleTrees = useMemo(
    () =>
      applyPublicTreeFilters(loadedTrees, {
        latitude,
        longitude,
        stage: activeStage,
        activeBountiesOnly,
        timeRange: activeTimeRange,
        sortBy,
        radius,
        query,
      }),
    [
      loadedTrees,
      latitude,
      longitude,
      activeStage,
      activeBountiesOnly,
      activeTimeRange,
      sortBy,
      radius,
      query,
    ],
  );

  const activeStatus: PublicTreeStatusFilter | null =
    activeStage === "needs_check"
      ? "VERIFYING"
      : activeStage === "confirmed_planting"
        ? "MATURED"
        : null;

  const handleTelemetryFilter = useCallback(
    (nextStatus: PublicTreeStatusFilter | null) => {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        status: nextStatus,
        stage: null,
      }));

      if (typeof window !== "undefined") {
        const reduceMotion =
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
          false;
        window.requestAnimationFrame(() => {
          document.getElementById("trees-explorer")?.scrollIntoView({
            behavior: reduceMotion ? "auto" : "smooth",
            block: "start",
          });
        });
      }
    },
    [updateSearchParams],
  );

  const handleShowAllTrees = useCallback(() => {
    updateSearchParams((prevParams) => ({
      ...prevParams,
      latitude: null,
      longitude: null,
      radius: defaultRadius,
      status: null,
      stage: null,
      bounties: null,
      range: null,
      query: null,
      sortBy: prevParams.sortBy === "distance" ? "newest" : prevParams.sortBy,
    }));
  }, [updateSearchParams]);

  const handleLoadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    try {
      const queryString = buildPublicTreesQueryString({
        limit: LOAD_MORE_PAGE_SIZE,
        offset: nextOffset,
        query,
        stage: activeStage,
        activeBountiesOnly: activeBountiesOnly,
        timeRange: activeTimeRange,
        sortBy,
        latitude,
        longitude,
        radius,
      });
      const response = await fetch(`/api/trees/public?${queryString}`);
      if (!response.ok) {
        throw new Error(`Load more request failed: ${response.status}`);
      }
      const data = (await response.json()) as PublicTreesPageResponse;
      const additions = Array.isArray(data.trees) ? data.trees : [];
      setLoadedTrees((previous) => {
        const seen = new Set(previous.map((tree) => tree.id));
        const fresh = additions.filter((tree) => !seen.has(tree.id));
        return [...previous, ...fresh];
      });
      setNextOffset(
        typeof data.nextOffset === "number"
          ? data.nextOffset
          : nextOffset + additions.length,
      );
      if (typeof data.totalMatching === "number") {
        setTotalMatching(data.totalMatching);
      }
      setHasMore(Boolean(data.hasMore));
    } catch {
      toast.error("Could not load more Trees", {
        description: "Check your connection and try again.",
      });
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    activeBountiesOnly,
    activeStage,
    activeTimeRange,
    hasMore,
    isLoadingMore,
    latitude,
    longitude,
    nextOffset,
    query,
    radius,
    sortBy,
  ]);

  const counts = {
    all: totalCounts.all,
    verifying: totalCounts.verifying,
    verified: totalCounts.verified,
  };

  return (
    <PublicTreesView
      trees={visibleTrees}
      initialGridCells={initialGridCells}
      totalCounts={totalCounts}
      activeCountries={activeCountries}
      treesSubmitted={treesSubmitted}
      counts={counts}
      activeStatus={activeStatus}
      activeStage={activeStage}
      activeBountiesOnly={activeBountiesOnly}
      timeRange={activeTimeRange}
      hasLocation={isValidCoordinate(latitude, longitude)}
      radius={radius ?? defaultRadius}
      onTelemetryFilter={handleTelemetryFilter}
      onShowAllTrees={handleShowAllTrees}
      onLoadMore={handleLoadMore}
      hasMore={hasMore}
      isLoadingMore={isLoadingMore}
      hasActiveFilters={hasActiveFilters}
      totalMatching={totalMatching}
      breadcrumbs={breadcrumbs}
      hero={hero}
      interactive
      shallow
      initialViewMode={initialViewMode}
      initialZoom={initialZoom}
    />
  );
}
