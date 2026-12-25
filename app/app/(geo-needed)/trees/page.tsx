import { Suspense } from "react";
import type { SearchParams } from "nuqs/server";

import { PageHeader } from "@/components/app/operate-primitives";
import TreesContent from "./components/trees-content";
import TreesPageSkeleton from "./components/trees-page-skeleton";
import { searchParamsCache } from "./searchParams";

type PageProps = {
  searchParams: Promise<SearchParams>;
};

export default async function TreesPage({ searchParams }: PageProps) {
  await searchParamsCache.parse(searchParams);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trees Map"
        description="Explore planted Trees, filter by verification stage, or locate nearby Trees to verify."
      />
      <Suspense fallback={<TreesPageSkeleton includeHeader={false} />}>
        <TreesContent />
      </Suspense>
    </div>
  );
}
