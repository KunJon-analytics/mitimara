"use client";

import Link from "next/link";
import { LocateFixed, Maximize2, RotateCcw, TreePine } from "lucide-react";

import { Button } from "@/components/ui/button";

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
      className="absolute right-3 top-3 z-10 flex flex-col overflow-hidden rounded-sm border border-border bg-popover text-popover-foreground"
    >
      {showFitAll ? (
        <button
          type="button"
          onClick={onFitAll}
          className="inline-flex min-h-11 items-center gap-1.5 px-2.5 font-display text-xs font-bold uppercase leading-none tracking-[0.08em] text-popover-foreground transition-colors hover:bg-accent focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <Maximize2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Fit All</span>
        </button>
      ) : null}
      {showMyLocation ? (
        <button
          type="button"
          onClick={onMyLocation}
          className="inline-flex min-h-11 items-center gap-1.5 border-t border-border px-2.5 font-display text-xs font-bold uppercase leading-none tracking-[0.08em] text-popover-foreground transition-colors hover:bg-accent focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <LocateFixed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>My Location</span>
        </button>
      ) : null}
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
      <section
        aria-labelledby="trees-empty-heading"
        className="pointer-events-auto w-full max-w-sm rounded-sm border border-border bg-card p-5 text-center text-card-foreground"
      >
        <div
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-sm border border-border bg-muted text-muted-foreground [&_svg]:size-5"
          aria-hidden="true"
        >
          <TreePine />
        </div>
        <h2
          id="trees-empty-heading"
          className="mt-3 font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground"
        >
          No Trees Found
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {hasActiveFilters
            ? "No planted Trees match the current filters. Reset filters or plant a Tree nearby."
            : "No planted Trees are listed here yet. Be the first to plant a Tree."}
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
          {hasActiveFilters ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onResetFilters}
              className="min-h-11"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset Filters
            </Button>
          ) : null}
          <Button asChild size="sm" className="min-h-11">
            <Link href={plantHref}>
              <TreePine className="h-4 w-4" aria-hidden="true" />
              Plant a Tree
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
