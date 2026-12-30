import { Columns2, LayoutList, Map as MapIcon } from "lucide-react";

import { treeLogicConfig } from "@/config/rules";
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

export function getToolbarContainerClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "rounded-none border-2 border-[#0e3a2e] bg-[#f2efe6] p-3 text-[#0e2b22] dark:border-[#ffd200]/60 dark:bg-[#0d2f25] dark:text-[#f2efe6]"
    : "rounded-sm border border-border bg-card p-3 text-card-foreground";
}

export function getMutedTextClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "text-[#3a564c] dark:text-[#c2d4cb]"
    : "text-muted-foreground";
}

export function getButtonClass(
  selected: boolean,
  variant: TreesFiltersVariant,
  extra?: string,
) {
  const base =
    "inline-flex min-h-11 items-center justify-center gap-1.5 border px-3 py-2 text-xs font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50";

  if (variant === "public") {
    return cn(
      base,
      "rounded-none focus-visible:ring-[#0e3a2e] focus-visible:ring-offset-[#f2efe6] dark:focus-visible:ring-[#ffd200] dark:focus-visible:ring-offset-[#0d2f25]",
      selected
        ? "border-[#0e3a2e] bg-[#0e3a2e] text-[#ffd200] dark:border-[#ffd200] dark:bg-[#ffd200] dark:text-[#0b2d23]"
        : "border-[#0e3a2e]/35 bg-transparent text-[#0e2b22] hover:border-[#0e3a2e] hover:bg-[#e7e2d4] dark:border-[#ffd200]/35 dark:text-[#f2efe6] dark:hover:border-[#ffd200] dark:hover:bg-[#144a3b]",
      extra,
    );
  }

  return cn(
    base,
    "rounded-sm focus-visible:ring-ring focus-visible:ring-offset-background",
    selected
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-background text-foreground hover:bg-muted",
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
    cn("min-h-10 px-2.5 py-1.5 text-[11px]", extra),
  );
}

export function getChipClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "inline-flex min-h-9 items-center gap-1.5 rounded-none border border-[#0e3a2e]/35 bg-transparent px-2.5 py-1 text-xs font-semibold text-[#0e2b22] transition-colors hover:border-[#0e3a2e] hover:bg-[#e7e2d4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e3a2e] focus-visible:ring-offset-2 dark:border-[#ffd200]/35 dark:text-[#f2efe6] dark:hover:border-[#ffd200] dark:hover:bg-[#144a3b] dark:focus-visible:ring-[#ffd200]"
    : "inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
}

export function getInputClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "h-11 w-full rounded-none border border-[#0e3a2e]/40 bg-transparent py-2 pl-9 pr-11 text-sm text-[#0e2b22] placeholder:text-[#3a564c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e3a2e] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] dark:border-[#ffd200]/40 dark:text-[#f2efe6] dark:placeholder:text-[#c2d4cb] dark:focus-visible:ring-[#ffd200] dark:focus-visible:ring-offset-[#0d2f25] [&::-webkit-search-cancel-button]:appearance-none"
    : "h-11 w-full rounded-sm border border-input bg-background py-2 pl-9 pr-11 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-search-cancel-button]:appearance-none";
}

export function getErrorTextClass(variant: TreesFiltersVariant) {
  return variant === "public"
    ? "font-semibold text-[#0e2b22] dark:text-[#f2efe6]"
    : "text-destructive";
}
