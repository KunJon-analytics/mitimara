import type {
  LivingGridStageFilter,
  LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import { DEFAULT_TREES_RADIUS_KM, isValidCoordinate } from "@/lib/queries/rules";
import type {
  PublicTreeStatusFilter,
  SortBy,
  StageFilter,
  TimeRangeFilter,
} from "./map-search-params";

export type PublicTreesFilterParams = {
  latitude: number | null;
  longitude: number | null;
  status: PublicTreeStatusFilter | null;
  stage: StageFilter | null;
  bounties: boolean | null;
  range: TimeRangeFilter | null;
  sortBy: SortBy;
  radius: number | null;
  query: string;
};

export function getDefaultPublicTreesFilterParams(): PublicTreesFilterParams {
  return {
    latitude: null,
    longitude: null,
    status: null,
    stage: null,
    bounties: null,
    range: null,
    sortBy: "newest",
    radius: DEFAULT_TREES_RADIUS_KM,
    query: "",
  };
}

export function buildPublicTreesFilterSignature(
  params: PublicTreesFilterParams,
): string {
  return JSON.stringify({
    latitude: params.latitude,
    longitude: params.longitude,
    status: params.status,
    stage: params.stage,
    bounties: params.bounties,
    range: params.range,
    sortBy: params.sortBy ?? "newest",
    radius: params.radius ?? DEFAULT_TREES_RADIUS_KM,
    query: params.query ?? "",
  });
}

export function getPublicTreesInitialFetchPlan(
  params: PublicTreesFilterParams,
): { signature: string; isDefault: boolean; shouldFetchOnMount: boolean } {
  const defaultSignature = buildPublicTreesFilterSignature(
    getDefaultPublicTreesFilterParams(),
  );
  const signature = buildPublicTreesFilterSignature(params);
  const isDefault = signature === defaultSignature;
  return {
    signature,
    isDefault,
    shouldFetchOnMount: !isDefault,
  };
}

export function hasActivePublicTreesFilters(
  params: PublicTreesFilterParams,
): boolean {
  return Boolean(
    params.latitude !== null ||
      params.longitude !== null ||
      params.status ||
      (params.stage && params.stage !== "all") ||
      params.bounties ||
      (params.range && params.range !== "all") ||
      params.query.trim() ||
      (typeof params.radius === "number" &&
        params.radius !== DEFAULT_TREES_RADIUS_KM),
  );
}

export function buildPublicTreesQueryString(params: {
  limit: number;
  offset: number;
  query: string;
  stage?: LivingGridStageFilter;
  activeBountiesOnly?: boolean;
  timeRange?: LivingGridTimeRange;
  sortBy?: SortBy;
  latitude?: number | null;
  longitude?: number | null;
  radius?: number | null;
}): string {
  const search = new URLSearchParams({
    limit: String(params.limit),
    offset: String(params.offset),
  });
  const trimmedQuery = params.query.trim();
  if (trimmedQuery) search.set("query", trimmedQuery);
  if (params.stage && params.stage !== "all") {
    search.set("stage", params.stage);
  }
  if (params.activeBountiesOnly) search.set("bounties", "1");
  if (params.timeRange && params.timeRange !== "all") {
    search.set("range", params.timeRange);
  }
  if (params.sortBy && params.sortBy !== "newest") {
    search.set("sort", params.sortBy);
  }
  if (isValidCoordinate(params.latitude, params.longitude)) {
    search.set("lat", String(params.latitude));
    search.set("lng", String(params.longitude));
    if (typeof params.radius === "number") {
      search.set("radius", String(params.radius));
    }
  }
  return search.toString();
}

export function formatPublicTreesLedgerCopy(params: {
  shownCount: number;
  loadedCount: number;
  totalMatching: number | null;
  totalCount: number | null;
  hasActiveFilters: boolean;
}): string {
  if (params.loadedCount === 0 || params.shownCount === 0) {
    return "No trees match the active filters.";
  }
  if (params.hasActiveFilters) {
    const total = params.totalMatching ?? params.loadedCount;
    return params.shownCount < total
      ? `Showing ${params.shownCount} of ${total} matching trees.`
      : `Showing ${params.shownCount} matching trees.`;
  }
  const total = params.totalCount ?? params.loadedCount;
  return `Showing ${params.shownCount} of ${total} recorded public trees.`;
}
