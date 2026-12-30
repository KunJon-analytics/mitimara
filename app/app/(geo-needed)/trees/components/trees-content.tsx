import { getTrees } from "@/lib/queries";
import { searchParamsCache } from "@/lib/trees/map-search-params";

import { AppTreesExplorer } from "./app-trees-explorer";

async function TreesContent() {
  const searchParams = searchParamsCache.all();

  const trees = await getTrees(searchParams);

  const counts = searchParams.status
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
