import { Skeleton } from "@/components/ui/skeleton";

type TreesPageSkeletonProps = {
  includeHeader?: boolean;
};

export default function TreesPageSkeleton({
  includeHeader = true,
}: TreesPageSkeletonProps) {
  return (
    <div
      role="status"
      aria-label="Loading Trees Map"
      className="space-y-6"
    >
      {includeHeader ? (
        <div className="space-y-2 border-b border-border pb-5">
          <Skeleton className="h-9 w-44 rounded-sm" />
          <Skeleton className="h-4 w-full max-w-lg rounded-sm" />
        </div>
      ) : null}

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-sm border border-border bg-card p-3">
          <Skeleton className="h-4 w-20 rounded-sm" />
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <Skeleton className="h-9 w-12 rounded-sm" />
            <Skeleton className="h-9 w-32 rounded-sm" />
            <Skeleton className="h-9 w-32 rounded-sm" />
            <Skeleton className="h-9 w-24 rounded-sm" />
            <Skeleton className="h-9 w-24 rounded-sm" />
          </div>
        </div>

        <div className="relative h-[calc(100dvh-16rem)] min-h-[420px] w-full overflow-hidden rounded-sm border border-border lg:h-[calc(100dvh-13rem)]">
          <Skeleton className="h-full w-full rounded-none" />
          <div className="absolute inset-x-3 bottom-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-sm border border-border bg-card px-3 py-2">
              {[1, 2, 3, 4].map((item) => (
                <div key={item} className="flex items-center gap-1.5">
                  <Skeleton className="h-2.5 w-2.5 rounded-full" />
                  <Skeleton className="h-3.5 w-24 rounded-sm" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
