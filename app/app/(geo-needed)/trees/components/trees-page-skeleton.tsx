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
      className="flex flex-col gap-6"
    >
      {includeHeader ? (
        <div className="flex flex-col border-b border-border pb-5 gap-2">
          <Skeleton className="h-9 w-44 rounded-md" />
          <Skeleton className="h-4 w-full max-w-lg rounded-md" />
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        <div className="flex flex-col rounded-xl border border-border bg-card p-3 gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Skeleton className="h-11 w-14 rounded-md" />
              <Skeleton className="h-11 w-36 rounded-md" />
              <Skeleton className="h-11 w-36 rounded-md" />
            </div>
            <Skeleton className="h-11 min-w-[200px] flex-1 rounded-md" />
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-11 w-24 rounded-md" />
              <Skeleton className="h-11 w-28 rounded-md" />
              <Skeleton className="h-11 w-24 rounded-md" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-20 rounded-md" />
              <Skeleton className="h-9 w-32 rounded-md" />
            </div>
            <Skeleton className="h-9 w-32 rounded-md" />
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="col-span-full flex h-[440px] flex-col overflow-hidden rounded-xl border border-border bg-card sm:h-[540px] lg:col-span-7 lg:h-[calc(100dvh-15rem)] lg:min-h-[560px]">
            <Skeleton className="min-h-0 flex-1 rounded-md" />
            <div className="flex flex-wrap items-center gap-4 border-t border-border px-3 py-2">
              {[1, 2, 3, 4].map((item) => (
                <div key={item} className="flex items-center gap-1.5">
                  <Skeleton className="size-2.5 rounded-full" />
                  <Skeleton className="h-3.5 w-20 rounded-md" />
                </div>
              ))}
            </div>
          </div>

          <div className="hidden min-h-0 flex-col gap-3 lg:col-span-5 lg:flex">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                <Skeleton className="aspect-[16/10] w-full rounded-md" />
                <div className="flex flex-col p-3 gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-5 w-32 rounded-md" />
                    <Skeleton className="h-5 w-20 rounded-md" />
                  </div>
                  <Skeleton className="h-3.5 w-full rounded-md" />
                  <div className="flex flex-wrap gap-2">
                    <Skeleton className="h-11 w-20 rounded-md" />
                    <Skeleton className="h-11 w-24 rounded-md" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
