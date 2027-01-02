"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  Hexagon,
  LocateFixed,
  Maximize2,
  RotateCcw,
  RotateCw,
  TreePine,
  ZoomIn,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

type TreesMapControlStripProps = {
  showFitAll: boolean;
  showMyLocation: boolean;
  onFitAll: () => void;
  onMyLocation: () => void;
};

export function TreesMapControlStrip({
  showFitAll,
  showMyLocation,
  onFitAll,
  onMyLocation,
}: TreesMapControlStripProps) {
  if (!showFitAll && !showMyLocation) {
    return null;
  }

  return (
    <div
      role="group"
      aria-label="Map controls"
      className="absolute right-3 top-3 z-10 flex flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground"
    >
      {showFitAll ? (
        <button
          type="button"
          onClick={onFitAll}
          className="inline-flex min-h-11 items-center gap-1.5 px-2.5 font-sans text-xs font-medium leading-none text-popover-foreground transition-colors hover:bg-accent focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <Maximize2 className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Fit All</span>
        </button>
      ) : null}
      {showMyLocation ? (
        <button
          type="button"
          onClick={onMyLocation}
          className="inline-flex min-h-11 items-center gap-1.5 border-t border-border px-2.5 font-sans text-xs font-medium leading-none text-popover-foreground transition-colors hover:bg-accent focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <LocateFixed className="size-3.5 shrink-0" aria-hidden="true" />
          <span>My Location</span>
        </button>
      ) : null}
    </div>
  );
}

type TreesMapAdoptZoomHintProps = {
  onZoomIn: () => void;
};

export function TreesMapAdoptZoomHint({
  onZoomIn,
}: TreesMapAdoptZoomHintProps) {
  return (
    <div className="pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-popover px-3 py-1.5 text-popover-foreground">
      <Hexagon className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate text-xs font-medium">
        Zoom in to pick a neighborhood hex
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-10 shrink-0 rounded-full px-2.5 text-xs"
        onClick={onZoomIn}
      >
        <ZoomIn className="size-3.5" aria-hidden="true" />
        <span>Zoom in</span>
      </Button>
    </div>
  );
}

export function TreesMapStatusNote({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div
      role="status"
      className="pointer-events-none inline-flex items-center gap-1.5 rounded-full border border-border bg-popover px-3 py-1.5 text-xs font-medium text-popover-foreground"
    >
      {children}
    </div>
  );
}

type TreesMapGridErrorChipProps = {
  onRetry: () => void;
};

export function TreesMapGridErrorChip({
  onRetry,
}: TreesMapGridErrorChipProps) {
  return (
    <div
      role="alert"
      className="pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-full border border-destructive/40 bg-popover px-3 py-1.5 text-popover-foreground"
    >
      <span className="truncate text-xs font-medium text-destructive">
        Could not load grid data
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-10 shrink-0 rounded-full px-2.5 text-xs"
        onClick={onRetry}
      >
        <RotateCw className="size-3.5" aria-hidden="true" />
        <span>Retry</span>
      </Button>
    </div>
  );
}

type TreesMapEmptyOverlayProps = {
  hasActiveFilters?: boolean;
  onResetFilters: () => void;
  plantHref: string;
};

export function TreesMapEmptyOverlay({
  hasActiveFilters = true,
  onResetFilters,
  plantHref,
}: TreesMapEmptyOverlayProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4 pt-14 sm:pt-4">
      <Empty
        aria-labelledby="trees-empty-heading"
        className="pointer-events-none w-full max-w-xs border-solid bg-card p-4"
      >
        <EmptyHeader className="pointer-events-none">
          <EmptyMedia variant="icon" aria-hidden="true">
            <TreePine />
          </EmptyMedia>
          <EmptyTitle as="h2" id="trees-empty-heading">
            No trees found
          </EmptyTitle>
          <EmptyDescription>
            {hasActiveFilters
              ? "No planted Trees match the current filters. Reset filters or plant a Tree nearby."
              : "No planted Trees are listed here yet. Be the first to plant a Tree."}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="pointer-events-auto flex-col gap-2 sm:flex-row sm:justify-center">
          {hasActiveFilters ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onResetFilters}
              className="min-h-11"
            >
              <RotateCcw aria-hidden="true" />
              Reset Filters
            </Button>
          ) : null}
          <Button asChild size="sm" className="min-h-11">
            <Link href={plantHref}>
              <TreePine aria-hidden="true" />
              Plant a Tree
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}
