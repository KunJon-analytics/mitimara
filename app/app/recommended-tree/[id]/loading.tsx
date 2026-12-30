import { Skeleton } from "@/components/ui/skeleton";

export default function RecommendedTreeLoading() {
  return (
    <div
      role="status"
      aria-label="Loading Tree Recommendation"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col border-b border-border pb-5 gap-2">
        <Skeleton className="h-4 w-32 rounded-md" />
        <Skeleton className="h-9 w-56 rounded-md" />
        <Skeleton className="h-4 w-40 rounded-md" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col lg:col-span-1 gap-4">
          <Skeleton className="aspect-square w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
        </div>

        <div className="flex flex-col lg:col-span-2 gap-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="flex flex-col rounded-xl border border-border bg-card p-6 gap-4"
            >
              <Skeleton className="h-6 w-48 rounded-md" />
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-4 w-5/6 rounded-md" />
              <Skeleton className="h-4 w-2/3 rounded-md" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
