"use client";

import { Hexagon, TreePine } from "lucide-react";

import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import { useMapSearchParams } from "@/hooks/use-map-search-params";
import type { TreeMapMode } from "@/lib/trees/map-search-params";
import { cn } from "@/lib/utils";

type TreesMapModeToggleProps = {
  shallow?: boolean;
  onModeChange?: (mode: TreeMapMode) => void;
  className?: string;
};

export function TreesMapModeToggle({
  shallow = true,
  onModeChange,
  className,
}: TreesMapModeToggleProps) {
  const {
    searchParams: { mode },
    updateSearchParams,
  } = useMapSearchParams({ shallow });

  const handleValueChange = (value: string) => {
    const nextMode: TreeMapMode =
      value === "adopt-hex" ? "adopt-hex" : "explore";
    void updateSearchParams({
      mode: nextMode === "explore" ? null : nextMode,
    });
    onModeChange?.(nextMode);
  };

  return (
    <div className={cn("inline-flex max-w-full", className)}>
      <SegmentedControl
        aria-label="Map mode"
        value={mode}
        onValueChange={handleValueChange}
        className="w-full sm:w-auto"
      >
        <SegmentedControlItem value="explore" className="min-h-11">
          <TreePine className="size-4" aria-hidden="true" />
          <span>Explore trees</span>
        </SegmentedControlItem>
        <SegmentedControlItem value="adopt-hex" className="min-h-11">
          <Hexagon className="size-4" aria-hidden="true" />
          <span>Adopt a Hex</span>
        </SegmentedControlItem>
      </SegmentedControl>
    </div>
  );
}
