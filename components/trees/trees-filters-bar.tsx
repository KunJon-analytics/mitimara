"use client";

import { LayoutList, Map as MapIcon, X } from "lucide-react";

import { defaultRadius, type SortBy } from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";
import {
  RADIUS_OPTIONS,
  SORT_OPTIONS,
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
  isLoading: boolean;
  radiusLoading: boolean;
  activeFilters: ActiveFilterChip[];
  activeFiltersCount: number;
  viewMode?: TreesViewMode;
  onViewModeChange?: (mode: TreesViewMode) => void;
  onSortChange: (value: SortBy) => void;
  onRadiusChange: (value: number) => void;
  onClearAllFilters: () => void;
};

export function TreesFiltersBar({
  variant,
  treeCount,
  hasLocation,
  currentSort,
  currentRadiusValue,
  isLoading,
  radiusLoading,
  activeFilters,
  activeFiltersCount,
  viewMode,
  onViewModeChange,
  onSortChange,
  onRadiusChange,
  onClearAllFilters,
}: TreesFiltersBarProps) {
  const mutedTextClass = getMutedTextClass(variant);

  return (
    <>
      <div
        className={cn(
          "hidden flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3 md:flex",
          variant === "public"
            ? "border-[#0e3a2e]/15 dark:border-[#ffd200]/20"
            : "border-border",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "text-[11px] font-bold uppercase tracking-[0.08em]",
              mutedTextClass,
            )}
          >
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

        {hasLocation ? (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "text-[11px] font-bold uppercase tracking-[0.08em]",
                mutedTextClass,
              )}
            >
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
            <p className="font-display text-sm font-bold uppercase leading-none tracking-[-0.015em] tabular-nums">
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
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ))}

          {activeFiltersCount > 0 ? (
            <button
              type="button"
              onClick={onClearAllFilters}
              disabled={isLoading}
              className={cn(
                "min-h-9 px-1 text-xs font-medium underline underline-offset-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
                mutedTextClass,
                variant === "public"
                  ? "hover:text-[#0e2b22] focus-visible:ring-[#0e3a2e] dark:hover:text-[#f2efe6] dark:focus-visible:ring-[#ffd200]"
                  : "hover:text-foreground focus-visible:ring-ring",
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
                onClick={() =>
                  onViewModeChange(viewMode === "split" ? "split" : "map")
                }
                className={getCompactButtonClass(viewMode !== "list", variant)}
              >
                <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Map</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                onClick={() => onViewModeChange("list")}
                className={getCompactButtonClass(viewMode === "list", variant)}
              >
                <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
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
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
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
