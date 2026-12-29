"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";

import { useMapSearchParams } from "@/hooks/use-map-search-params";
import {
  DEFAULT_TREES_RADIUS_KM,
  filterAndSortTreesByDistance,
  isValidCoordinate,
} from "@/lib/queries/rules";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import type { PublicTreeStatusFilter } from "@/lib/trees/map-search-params";

import { PublicTreesView } from "./public-trees-view";

type PublicTreesExplorerProps = {
  trees: TreeMapItemWithDistance[];
  breadcrumbs: ReactNode;
  hero: ReactNode;
};

function matchesPublicStatusFilter(
  tree: TreeMapItemWithDistance,
  status: PublicTreeStatusFilter | null,
): boolean {
  if (status === "VERIFYING") {
    return tree.status === "LISTED" || tree.status === "VERIFYING";
  }
  if (status === "MATURED") {
    return (
      (tree.status === "ESTABLISHED" || tree.status === "MATURED") &&
      tree.isAuthentic === true
    );
  }
  if (tree.status === "LISTED" || tree.status === "VERIFYING") {
    return true;
  }
  return (
    (tree.status === "ESTABLISHED" || tree.status === "MATURED") &&
    tree.isAuthentic === true
  );
}

function applyPublicTreeFilters(
  trees: readonly TreeMapItemWithDistance[],
  params: {
    latitude: number | null;
    longitude: number | null;
    status: PublicTreeStatusFilter | null;
    sortBy: "distance" | "newest" | "oldest";
    radius: number | null;
  },
): TreeMapItemWithDistance[] {
  const radius = params.radius ?? DEFAULT_TREES_RADIUS_KM;
  const statusFiltered = trees.filter((tree) =>
    matchesPublicStatusFilter(tree, params.status),
  );

  const ordered = [...statusFiltered];
  if (params.sortBy === "oldest") {
    ordered.sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
  } else if (params.sortBy === "newest") {
    ordered.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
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
  breadcrumbs,
  hero,
}: PublicTreesExplorerProps) {
  const {
    searchParams: { latitude, longitude, status, sortBy, radius },
  } = useMapSearchParams({ shallow: true });

  const visibleTrees = useMemo(
    () =>
      applyPublicTreeFilters(trees, {
        latitude,
        longitude,
        status,
        sortBy,
        radius,
      }),
    [trees, latitude, longitude, status, sortBy, radius],
  );

  return (
    <PublicTreesView
      trees={visibleTrees}
      breadcrumbs={breadcrumbs}
      hero={hero}
      interactive
      shallow
    />
  );
}
