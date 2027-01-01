"use client";

import { LayoutList, Map as MapIcon, X } from "lucide-react";

import type { LivingGridTimeRange } from "@/lib/geo/living-grid";
import { defaultRadius, type SortBy } from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";
import {
  RADIUS_OPTIONS,
  SORT_OPTIONS,
  TIME_RANGE_OPTIONS,
  VIEW_MODE_OPTIONS,
  getChipClass,
  getCompactButtonClass,
  getMutedTextClass,
  type ActiveFilterChip,
  type TreesFiltersVariant,
  type TreesViewMode,
} from "./trees-filters-shared";

type TreesFiltersBarProps = {
  variant: TreesFiltersVariant;
  treeCount?: number;
  hasLocation: boolean;
  currentSort: SortBy;
  currentRadiusValue: number;
  currentTimeRange: LivingGridTimeRange;
  activeBountiesOnly: boolean;
  isLoading: boolean;
  radiusLoading: boolean;
  activeFilters: ActiveFilterChip[];
  activeFiltersCount: number;
  viewMode?: TreesViewMode;
  onViewModeChange?: (mode: TreesViewMode) => void;
  onSortChange: (value: SortBy) => void;
  onRadiusChange: (value: number) => void;
  onTimeRangeChange: (value: LivingGridTimeRange) => void;
  onBountiesToggle: (next: boolean) => void;
  onClearAllFilters: () => void;
};

export function TreesFiltersBar({
  variant,
  treeCount,
  hasLocation,
  currentSort,
  currentRadiusValue,
  currentTimeRange,
  activeBountiesOnly,
  isLoading,
  radiusLoading,
  activeFilters,
  activeFiltersCount,
  viewMode,
  onViewModeChange,
  onSortChange,
  onRadiusChange,
  onTimeRangeChange,
  onBountiesToggle,
  onClearAllFilters,
}: TreesFiltersBarProps) {
  const mutedTextClass = getMutedTextClass(variant);

  return (
    <>
      <div className="hidden flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-3 md:flex">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("text-xs font-medium", mutedTextClass)}>
            Sort
          </span>
          <div
            role="group"
            aria-label="Sort Trees"
            className="flex flex-wrap items-center gap-1"
          >
            {SORT_OPTIONS.map((option) => {
              const disabled = Boolean(option.requiresLocation && !hasLocation);
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={currentSort === option.value}
                  disabled={disabled || isLoading}
                  onClick={() => onSortChange(option.value)}
                  className={getCompactButtonClass(
                    currentSort === option.value,
                    variant,
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("text-xs font-medium", mutedTextClass)}>
            Time
          </span>
          <div
            role="group"
            aria-label="Filter by time range"
            className="flex flex-wrap items-center gap-1"
          >
            {TIME_RANGE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={currentTimeRange === option.value}
                disabled={isLoading}
                onClick={() => onTimeRangeChange(option.value)}
                className={getCompactButtonClass(
                  currentTimeRange === option.value,
                  variant,
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          aria-pressed={activeBountiesOnly}
          disabled={isLoading}
          onClick={() => onBountiesToggle(!activeBountiesOnly)}
          className={getCompactButtonClass(activeBountiesOnly, variant)}
        >
          Active Local Bounties
        </button>

        {hasLocation ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("text-xs font-medium", mutedTextClass)}>
              Radius
            </span>
            <div
              role="group"
              aria-label="Search radius"
              className="flex flex-wrap items-center gap-1"
            >
              {RADIUS_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={currentRadiusValue === option.value}
                  disabled={isLoading || radiusLoading}
                  onClick={() => onRadiusChange(option.value)}
                  className={getCompactButtonClass(
                    currentRadiusValue === option.value,
                    variant,
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          {typeof treeCount === "number" ? (
            <p className="font-sans text-sm font-semibold leading-none tracking-tight tabular-nums text-foreground">
              {treeCount} {treeCount === 1 ? "Tree" : "Trees"}
            </p>
          ) : null}
          {typeof treeCount === "number" &&
          hasLocation &&
          currentRadiusValue !== defaultRadius ? (
            <span
              className={cn(
                "text-xs font-medium tabular-nums",
                mutedTextClass,
              )}
            >
              within {currentRadiusValue.toLocaleString("en-US")} km
            </span>
          ) : null}

          {activeFilters.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={`Remove ${chip.label} filter`}
              className={getChipClass(variant)}
            >
              <span>{chip.label}</span>
              <X className="size-3" aria-hidden="true" />
            </button>
          ))}

          {activeFiltersCount > 0 ? (
            <button
              type="button"
              onClick={onClearAllFilters}
              disabled={isLoading}
              className={cn(
                "min-h-11 px-1.5 text-xs font-medium underline underline-offset-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
                mutedTextClass,
                "hover:text-foreground",
              )}
            >
              Reset all
            </button>
          ) : null}
        </div>

        {viewMode && onViewModeChange ? (
          <div className="ml-auto flex shrink-0 items-center">
            <div
              role="group"
              aria-label="View mode"
              className="flex items-center gap-1 lg:hidden"
            >
              <button
                type="button"
                aria-pressed={viewMode !== "list"}
                onClick={() => onViewModeChange("map")}
                className={getCompactButtonClass(viewMode !== "list", variant)}
              >
                <MapIcon className="size-3.5" aria-hidden="true" />
                <span>Map</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                onClick={() => onViewModeChange("list")}
                className={getCompactButtonClass(viewMode === "list", variant)}
              >
                <LayoutList className="size-3.5" aria-hidden="true" />
                <span>List</span>
              </button>
            </div>

            <div
              role="group"
              aria-label="View mode"
              className="hidden items-center gap-1 lg:flex"
            >
              {VIEW_MODE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = viewMode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onViewModeChange(option.value)}
                    className={getCompactButtonClass(selected, variant)}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}
