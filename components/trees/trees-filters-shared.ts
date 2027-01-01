import { Columns2, LayoutList, Map as MapIcon } from "lucide-react";

import { treeLogicConfig } from "@/config/rules";
import type {
  LivingGridStageFilter,
  LivingGridTimeRange,
} from "@/lib/geo/living-grid";
import {
  defaultRadius,
  type PublicTreeStatusFilter,
  type SortBy,
} from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";

export type TreesFiltersVariant = "public" | "operate";
export type TreesViewMode = "split" | "map" | "list";

export type TreeStatusCounts = {
  all: number;
  verifying: number;
  verified: number;
};

export type Coords = {
  latitude: number;
  longitude: number;
};

export type LocationControlsState = {
  locationLoading: boolean;
  hasLocationError: boolean;
  cachedCoords: Coords | null;
  requestLocation: (
    onSuccess: (coords: Coords) => void,
    onError: (message: string) => void,
  ) => void;
};

export type ActiveFilterChip = {
  key: string;
  label: string;
  onRemove: () => void;
};

export type TreesFiltersProps = {
  treeCount?: number;
  locationMode?: "provider" | "opt-in";
  shallow?: boolean;
  variant?: TreesFiltersVariant;
  counts?: TreeStatusCounts;
  viewMode?: TreesViewMode;
  onViewModeChange?: (mode: TreesViewMode) => void;
};

export type StatusFilterOption = {
  value: PublicTreeStatusFilter | null;
  label: string;
  count?: number;
};

export type StatusFilterLabels = {
  all: string;
  verifying: string;
  verified: string;
};

export type StageFilterOption = {
  value: LivingGridStageFilter;
  label: string;
  count?: number;
};

export type TimeRangeFilterOption = {
  value: LivingGridTimeRange;
  label: string;
};

export const STAGE_FILTER_OPTIONS: readonly StageFilterOption[] = [
  { value: "all", label: "All" },
  { value: "needs_check", label: "Needs Check" },
  { value: "confirmed_planting", label: "Confirmed Planting" },
  { value: "survived_90d", label: "90d Survived" },
  { value: "survived_365d", label: "1yr Survived" },
] as const;

export const TIME_RANGE_OPTIONS: readonly TimeRangeFilterOption[] = [
  { value: "30d", label: "30d" },
  { value: "90d", label: "90d" },
  { value: "1y", label: "1y" },
  { value: "all", label: "All time" },
] as const;

export const STAGE_FILTER_LABELS: Record<LivingGridStageFilter, string> = {
  all: "All",
  needs_check: "Needs Check",
  confirmed_planting: "Confirmed Planting",
  survived_90d: "90d Survived",
  survived_365d: "1yr Survived",
};

export const TIME_RANGE_LABELS: Record<LivingGridTimeRange, string> = {
  "30d": "30d",
  "90d": "90d",
  "1y": "1y",
  all: "All time",
};

export const VERIFY_RADIUS = treeLogicConfig.maxVerifierDistance;

export const SORT_OPTIONS: {
  value: SortBy;
  label: string;
  requiresLocation?: boolean;
}[] = [
  { value: "newest", label: "Newest" },
  { value: "distance", label: "Nearest", requiresLocation: true },
  { value: "oldest", label: "Oldest" },
];

export const RADIUS_OPTIONS = [
  { value: 2, label: "2 km" },
  { value: 10, label: "10 km" },
  { value: 50, label: "50 km" },
  { value: 500, label: "500 km" },
  { value: defaultRadius, label: "Global" },
] as const;

export const VIEW_MODE_OPTIONS: {
  value: TreesViewMode;
  label: string;
  icon: typeof MapIcon;
}[] = [
  { value: "split", label: "Split", icon: Columns2 },
  { value: "map", label: "Map", icon: MapIcon },
  { value: "list", label: "List", icon: LayoutList },
];

export function getToolbarContainerClass(_variant: TreesFiltersVariant) {
  void _variant;
  return "rounded-xl border border-border bg-card p-3 text-card-foreground";
}

export function getMutedTextClass(_variant: TreesFiltersVariant) {
  void _variant;
  return "text-muted-foreground";
}

export function getButtonClass(
  selected: boolean,
  _variant: TreesFiltersVariant,
  extra?: string,
) {
  void _variant;
  const base =
    "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-65";

  return cn(
    base,
    selected
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-background text-foreground hover:bg-accent",
    extra,
  );
}

export function getCompactButtonClass(
  selected: boolean,
  variant: TreesFiltersVariant,
  extra?: string,
) {
  return getButtonClass(
    selected,
    variant,
    cn("min-h-10 px-2.5 py-1.5 text-xs", extra),
  );
}

export function getChipClass(_variant: TreesFiltersVariant) {
  void _variant;
  return "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
}

export function getInputClass(_variant: TreesFiltersVariant) {
  void _variant;
  return "h-11 w-full rounded-md border border-input bg-background py-2 pl-9 pr-11 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-search-cancel-button]:appearance-none";
}

export function getErrorTextClass(_variant: TreesFiltersVariant) {
  void _variant;
  return "text-destructive";
}
