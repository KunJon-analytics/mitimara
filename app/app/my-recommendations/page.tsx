import { Suspense } from "react";
import Link from "next/link";

import { PageHeader } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import RecommendationsList from "./_components/recommendation-list";
import RecommendationsListSkeleton from "./_components/recommendation-list-skeleton";

export default function MyRecommendationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Tree Recommendations"
        description="Location-based species recommendations and planting guides."
        actions={
          <Button asChild size="sm">
            <Link href="/app/plant-tree">Request New</Link>
          </Button>
        }
      />

      <Suspense fallback={<RecommendationsListSkeleton />}>
        <RecommendationsList />
      </Suspense>
    </div>
  );
}
