import { getTrees } from "@/lib/queries";
import { searchParamsCache } from "@/lib/trees/map-search-params";

import { AppTreesExplorer } from "./app-trees-explorer";

type TreesContentProps = {
  searchParams: Awaited<ReturnType<typeof searchParamsCache.parse>>;
};

async function TreesContent({ searchParams }: TreesContentProps) {
  const trees = await getTrees({
    latitude: searchParams.latitude,
    longitude: searchParams.longitude,
    status: searchParams.status,
    stage: searchParams.stage,
    activeBountiesOnly: searchParams.bounties === true,
    timeRange: searchParams.range,
    sortBy: searchParams.sortBy,
    radius: searchParams.radius,
    query: searchParams.query,
  });

  const hasActiveFilters = Boolean(
    searchParams.status ||
      (searchParams.stage && searchParams.stage !== "all") ||
      searchParams.bounties ||
      (searchParams.range && searchParams.range !== "all"),
  );
  const counts = hasActiveFilters
    ? undefined
    : {
        all: trees.length,
        verifying: trees.filter(
          (tree) => tree.status === "LISTED" || tree.status === "VERIFYING",
        ).length,
        verified: trees.filter(
          (tree) =>
            (tree.status === "ESTABLISHED" || tree.status === "MATURED") &&
            tree.isAuthentic === true,
        ).length,
      };

  return <AppTreesExplorer trees={trees} counts={counts} />;
}

export default TreesContent;
