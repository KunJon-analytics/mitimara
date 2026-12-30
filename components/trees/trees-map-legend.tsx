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
        "flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t px-3 py-2 text-xs font-medium",
        isPublic
          ? "border-[#0e3a2e]/30 bg-[#f2efe6] text-[#0e2b22] dark:border-[#ffd200]/35 dark:bg-[#09271f] dark:text-[#f2efe6]"
          : "border-border bg-card text-card-foreground",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: TREE_MARKER_COLORS.verifying }}
        />
        {isPublic ? "Needs a Check" : "Needs Verification"}
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: TREE_MARKER_COLORS.verified }}
        />
        {isPublic ? "Confirmed Real" : "Verified Authentic"}
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: TREE_MARKER_COLORS.rejected }}
        />
        {isPublic ? "Reported Fake" : "Marked Fake"}
      </span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-[#ffd200] bg-[#0e3a2e]"
        />
        Cluster
      </span>
      {showUserLegend ? <UserLocationLegend /> : null}
    </div>
  );
}
