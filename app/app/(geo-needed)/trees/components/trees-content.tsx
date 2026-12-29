import { TreesFilters } from "@/components/trees/trees-filters";
import { DynamicTreesMap } from "@/components/trees/dynamic-trees-map";
import { UserLocationLegend } from "@/components/trees/user-location-legend";
import { getTrees } from "@/lib/queries";
import { TREE_MARKER_COLORS } from "@/lib/trees/map-utils";
import { searchParamsCache } from "@/lib/trees/map-search-params";

async function TreesContent() {
  const searchParams = searchParamsCache.all();

  const trees = await getTrees(searchParams);

  return (
    <div className="space-y-4">
      <TreesFilters treeCount={trees.length} locationMode="provider" />

      <div className="relative h-[calc(100dvh-16rem)] min-h-[420px] w-full overflow-hidden rounded-sm border border-border lg:h-[calc(100dvh-13rem)]">
        <DynamicTreesMap
          trees={trees}
          treeDetailHrefBase="/app/tree"
          emptyPlantHref="/app/plant-tree"
        />

        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10">
          <div className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-sm border border-border bg-card px-3 py-2 text-xs text-card-foreground">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: TREE_MARKER_COLORS.verifying }}
              />
              Needs Verification
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: TREE_MARKER_COLORS.verified }}
              />
              Verified Authentic
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: TREE_MARKER_COLORS.rejected }}
              />
              Marked Fake
            </span>
            <UserLocationLegend />
          </div>
        </div>
      </div>
    </div>
  );
}

export default TreesContent;
