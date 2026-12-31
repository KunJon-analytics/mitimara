"use client";

import type { ReactNode } from "react";
import { useCallback, useMemo } from "react";

import { useMapSearchParams } from "@/hooks/use-map-search-params";
import {
  DEFAULT_TREES_RADIUS_KM,
  filterAndSortTreesByDistance,
  isValidCoordinate,
} from "@/lib/queries/rules";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import {
  defaultRadius,
  type PublicTreeStatusFilter,
} from "@/lib/trees/map-search-params";
import { matchesTreeSearchQuery } from "@/lib/trees/map-utils";

import { PublicTreesView } from "./public-trees-view";

type PublicTreesExplorerProps = {
  trees: TreeMapItemWithDistance[];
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

function applyPublicTreeFilters(
  trees: readonly TreeMapItemWithDistance[],
  params: {
    latitude: number | null;
    longitude: number | null;
    status: PublicTreeStatusFilter | null;
    sortBy: "distance" | "newest" | "oldest";
    radius: number | null;
    query: string;
  },
): TreeMapItemWithDistance[] {
  const radius = params.radius ?? DEFAULT_TREES_RADIUS_KM;
  const statusFiltered = trees
    .filter((tree) => matchesTreeSearchQuery(tree, params.query))
    .filter((tree) => matchesPublicStatusFilter(tree, params.status));

  const ordered = [...statusFiltered];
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
  totalCounts,
  activeCountries,
  treesSubmitted,
  breadcrumbs,
  hero,
}: PublicTreesExplorerProps) {
  const {
    searchParams: { latitude, longitude, status, sortBy, radius, query },
    updateSearchParams,
  } = useMapSearchParams({ shallow: true });

  const pool = useMemo(
    () =>
      applyPublicTreeFilters(trees, {
        latitude,
        longitude,
        status: null,
        sortBy: "newest",
        radius,
        query,
      }),
    [trees, latitude, longitude, radius, query],
  );

  const counts = useMemo(
    () => ({
      all: pool.length,
      verifying: pool.filter((tree) =>
        matchesPublicStatusFilter(tree, "VERIFYING"),
      ).length,
      verified: pool.filter((tree) =>
        matchesPublicStatusFilter(tree, "MATURED"),
      ).length,
    }),
    [pool],
  );

  const visibleTrees = useMemo(
    () =>
      applyPublicTreeFilters(trees, {
        latitude,
        longitude,
        status,
        sortBy,
        radius,
        query,
      }),
    [trees, latitude, longitude, status, sortBy, radius, query],
  );

  const handleTelemetryFilter = useCallback(
    (nextStatus: PublicTreeStatusFilter | null) => {
      updateSearchParams((prevParams) => ({
        ...prevParams,
        status: nextStatus,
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
      query: null,
      sortBy: prevParams.sortBy === "distance" ? "newest" : prevParams.sortBy,
    }));
  }, [updateSearchParams]);

  return (
    <PublicTreesView
      trees={visibleTrees}
      totalCounts={totalCounts}
      activeCountries={activeCountries}
      treesSubmitted={treesSubmitted}
      counts={counts}
      activeStatus={status}
      hasLocation={isValidCoordinate(latitude, longitude)}
      radius={radius ?? defaultRadius}
      onTelemetryFilter={handleTelemetryFilter}
      onShowAllTrees={handleShowAllTrees}
      breadcrumbs={breadcrumbs}
      hero={hero}
      interactive
      shallow
    />
  );
}
