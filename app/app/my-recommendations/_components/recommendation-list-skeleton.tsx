import { Skeleton } from "@/components/ui/skeleton";

function RecommendationsListSkeleton() {
  return (
    <div role="status" aria-label="Loading Tree Recommendations" className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-4 w-72 max-w-full rounded-sm" />
        <Skeleton className="h-10 w-36 rounded-sm" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="space-y-4 rounded-sm border border-border bg-card p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-6 w-40 rounded-sm" />
              <Skeleton className="h-6 w-20 rounded-sm" />
            </div>
            <Skeleton className="h-4 w-32 rounded-sm" />
            <Skeleton className="h-4 w-44 rounded-sm" />
            <Skeleton className="h-16 w-full rounded-sm" />
            <Skeleton className="h-11 w-full rounded-sm" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default RecommendationsListSkeleton;
