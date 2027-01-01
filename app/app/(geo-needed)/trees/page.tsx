import Link from "next/link";
import { Suspense } from "react";
import { CheckCircle2, TreePine } from "lucide-react";
import type { SearchParams } from "nuqs/server";

import { PageHeader } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { treeLogicConfig } from "@/config/rules";
import TreesContent from "./components/trees-content";
import TreesPageSkeleton from "./components/trees-page-skeleton";
import { searchParamsCache } from "./searchParams";

type PageProps = {
  searchParams: Promise<SearchParams>;
};

export default async function TreesPage({ searchParams }: PageProps) {
  const parsedSearchParams = await searchParamsCache.parse(searchParams);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Trees Map"
        description={`Inspect planted Trees, filter by verification stage, or locate nearby Trees to verify within ${treeLogicConfig.maxVerifierDistance} km.`}
        actions={
          <>
            <Button asChild className="min-h-11">
              <Link href="/app/plant-tree">
                <TreePine className="size-4" aria-hidden="true" />
                Plant a Tree
              </Link>
            </Button>
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/app/verify-tree">
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Verify Nearby
              </Link>
            </Button>
          </>
        }
      />
      <Suspense fallback={<TreesPageSkeleton includeHeader={false} />}>
        <TreesContent searchParams={parsedSearchParams} />
      </Suspense>
    </div>
  );
}
