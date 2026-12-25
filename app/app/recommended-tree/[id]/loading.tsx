import { Skeleton } from "@/components/ui/skeleton";

export default function RecommendedTreeLoading() {
  return (
    <div
      role="status"
      aria-label="Loading Tree Recommendation"
      className="space-y-6"
    >
      <div className="space-y-2 border-b border-border pb-5">
        <Skeleton className="h-4 w-32 rounded-sm" />
        <Skeleton className="h-9 w-56 rounded-sm" />
        <Skeleton className="h-4 w-40 rounded-sm" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <Skeleton className="aspect-square w-full rounded-sm" />
          <Skeleton className="h-8 w-full rounded-sm" />
        </div>

        <div className="space-y-4 lg:col-span-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="space-y-4 rounded-sm border border-border bg-card p-6"
            >
              <Skeleton className="h-6 w-48 rounded-sm" />
              <Skeleton className="h-4 w-full rounded-sm" />
              <Skeleton className="h-4 w-5/6 rounded-sm" />
              <Skeleton className="h-4 w-2/3 rounded-sm" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
