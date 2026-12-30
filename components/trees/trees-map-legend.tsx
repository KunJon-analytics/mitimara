import { TREE_MARKER_COLORS } from "@/lib/trees/map-utils";
import { cn } from "@/lib/utils";

import { UserLocationLegend } from "./user-location-legend";

type TreesMapLegendProps = {
  variant?: "public" | "operate";
  showUserLegend?: boolean;
  className?: string;
};

export function TreesMapLegend({
  variant = "operate",
  showUserLegend = false,
  className,
}: TreesMapLegendProps) {
  const isPublic = variant === "public";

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
      {showUserLegend ? <UserLocationLegend /> : null}
    </div>
  );
}
