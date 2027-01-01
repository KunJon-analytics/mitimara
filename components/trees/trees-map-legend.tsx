"use client";

import { useMapTheme } from "@/components/map/use-map-theme";
import { LIVING_GRID_CELL_COLORS } from "@/config/map";
import { TREE_MARKER_COLORS } from "@/lib/trees/map-utils";
import { cn } from "@/lib/utils";

import { UserLocationLegend } from "./user-location-legend";

type TreesMapLegendProps = {
  variant?: "public" | "operate";
  showUserLegend?: boolean;
  showLivingGrid?: boolean;
  className?: string;
};

export function TreesMapLegend({
  variant = "operate",
  showUserLegend = false,
  showLivingGrid = true,
  className,
}: TreesMapLegendProps) {
  const isPublic = variant === "public";
  const { mapTheme } = useMapTheme();
  const cellColors = LIVING_GRID_CELL_COLORS[mapTheme];
  const cellStates: Array<{
    label: string;
    color: string;
    outline?: string;
  }> = [
    { label: "Uncovered", color: cellColors.uncovered },
    { label: "Needs Check", color: cellColors.needs_check },
    { label: "Active", color: cellColors.active },
    { label: "Growing", color: cellColors.growing },
    { label: "Mature", color: cellColors.mature },
    {
      label: "Sponsored",
      color: "transparent",
      outline: cellColors.sponsoredOutline,
    },
  ];

  return (
    <div
      role="group"
      aria-label="Map legend"
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border bg-card px-3 py-2.5 text-xs font-medium text-card-foreground",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: TREE_MARKER_COLORS.verifying }}
        />
        {isPublic ? "Needs a Check" : "Needs Verification"}
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: TREE_MARKER_COLORS.verified }}
        />
        {isPublic ? "Confirmed Real" : "Verified Authentic"}
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: TREE_MARKER_COLORS.rejected }}
        />
        {isPublic ? "Reported Fake" : "Marked Fake"}
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="size-4 shrink-0 rounded-full border-2 border-canopy-accent bg-canopy"
        />
        Cluster
      </span>
      {showLivingGrid ? (
        <>
          <span className="inline-flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border pt-2">
            <span className="text-xs font-semibold text-foreground">
              Living Grid
            </span>
            {cellStates.map((cell) => (
              <span
                key={cell.label}
                className="inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 border"
                  style={{
                    backgroundColor: cell.color,
                    borderColor: cell.outline ?? cell.color,
                    borderStyle: cell.outline ? "dashed" : "solid",
                  }}
                />
                {cell.label}
              </span>
            ))}
          </span>
          <p className="w-full text-xs leading-relaxed text-muted-foreground">
            {"Cell shades reflect recorded MitiMara activity, not independent ecological certification."}
          </p>
        </>
      ) : null}
      {showUserLegend ? <UserLocationLegend /> : null}
    </div>
  );
}
