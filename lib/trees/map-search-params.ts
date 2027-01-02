import {
  createSearchParamsCache,
  parseAsBoolean,
  parseAsFloat,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  type UrlKeys,
} from "nuqs/server";

import type {
  LivingGridStageFilter,
  LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import { DEFAULT_TREES_RADIUS_KM } from "@/lib/queries/rules";

const sortBy = ["distance", "newest", "oldest"] as const;
export type SortBy = (typeof sortBy)[number];

const publicTreeStatuses = ["VERIFYING", "MATURED"] as const;
export type PublicTreeStatusFilter = (typeof publicTreeStatuses)[number];

const treeViewModes = ["split", "map", "list"] as const;
export type TreeViewMode = (typeof treeViewModes)[number];

export const livingGridStages = [
  "all",
  "needs_check",
  "confirmed_planting",
  "survived_90d",
  "survived_365d",
] as const satisfies readonly LivingGridStageFilter[];
export type StageFilter = (typeof livingGridStages)[number];

export const livingGridTimeRanges = [
  "30d",
  "90d",
  "1y",
  "all",
] as const satisfies readonly LivingGridTimeRange[];
export type TimeRangeFilter = (typeof livingGridTimeRanges)[number];

export const defaultRadius = DEFAULT_TREES_RADIUS_KM;

export const searchParamsParsers = {
  latitude: parseAsFloat,
  longitude: parseAsFloat,
  status: parseAsStringLiteral(publicTreeStatuses),
  stage: parseAsStringLiteral(livingGridStages),
  bounties: parseAsBoolean,
  range: parseAsStringLiteral(livingGridTimeRanges),
  sortBy: parseAsStringLiteral(sortBy).withDefault("newest"),
  radius: parseAsInteger.withDefault(defaultRadius),
  query: parseAsString.withDefault(""),
  view: parseAsStringLiteral(treeViewModes),
  zoom: parseAsInteger,
};

export const searchParamsUrlKeys: UrlKeys<typeof searchParamsParsers> = {
  latitude: "lat",
  longitude: "lng",
  sortBy: "sort",
  query: "q",
};

export const searchParamsCache = createSearchParamsCache(searchParamsParsers, {
  urlKeys: searchParamsUrlKeys,
});

export function resolveStageFilter(
  stage: StageFilter | null | undefined,
  status: PublicTreeStatusFilter | null | undefined,
): LivingGridStageFilter {
  if (stage) return stage;
  if (status === "VERIFYING") return "needs_check";
  if (status === "MATURED") return "confirmed_planting";
  return "all";
}

export function resolveTimeRange(
  range: TimeRangeFilter | null | undefined,
): LivingGridTimeRange {
  return range ?? "all";
}

export function resolveTreeViewMode(
  view: TreeViewMode | null | undefined,
  zoom: number | null | undefined,
): TreeViewMode {
  if (view) return view;
  if (typeof zoom === "number" && Number.isFinite(zoom)) return "map";
  return "split";
}
