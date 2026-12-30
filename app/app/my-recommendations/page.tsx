import { Suspense } from "react";

import { PageHeader } from "@/components/app/operate-primitives";
import { RequestTreeRecommendation } from "@/components/trees/request-tree-recommendation";
import RecommendationsList from "./_components/recommendation-list";
import RecommendationsListSkeleton from "./_components/recommendation-list-skeleton";

export default function MyRecommendationsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Tree Recommendations"
        description="Location-based species recommendations and planting guides."
        actions={<RequestTreeRecommendation buttonLabel="Request Recommendation" />}
      />

      <Suspense fallback={<RecommendationsListSkeleton />}>
        <RecommendationsList />
      </Suspense>
    </div>
  );
}
