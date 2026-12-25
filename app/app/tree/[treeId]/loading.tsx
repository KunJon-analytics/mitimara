import { Skeleton } from "@/components/ui/skeleton";

export default function TreeDetailLoading() {
  return (
    <div role="status" aria-label="Loading Tree Details" className="space-y-6">
      <div className="space-y-2 border-b border-border pb-5">
        <Skeleton className="h-4 w-24 rounded-sm" />
        <Skeleton className="h-9 w-48 rounded-sm" />
        <Skeleton className="h-4 w-full max-w-lg rounded-sm" />
      </div>

      <div className="space-y-2 rounded-sm border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-4 w-32 rounded-sm" />
          <Skeleton className="h-4 w-48 rounded-sm" />
        </div>
        <Skeleton className="h-3 w-full rounded-sm" />
        <Skeleton className="h-3 w-44 rounded-sm" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4 rounded-sm border border-border bg-card p-5">
          <Skeleton className="h-6 w-32 rounded-sm" />
          <Skeleton className="h-4 w-40 rounded-sm" />
          <Skeleton className="h-4 w-48 rounded-sm" />
          <Skeleton className="h-7 w-36 rounded-sm" />
          <Skeleton className="h-20 w-full rounded-sm" />
        </div>
        <div className="space-y-4 rounded-sm border border-border bg-card p-5">
          <Skeleton className="h-6 w-28 rounded-sm" />
          <Skeleton className="h-64 w-full rounded-sm" />
          <Skeleton className="h-4 w-56 rounded-sm" />
        </div>
      </div>

      <div className="space-y-4 rounded-sm border border-border bg-card p-5">
        <Skeleton className="h-6 w-36 rounded-sm" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="aspect-video w-full rounded-sm" />
          <Skeleton className="aspect-video w-full rounded-sm" />
        </div>
      </div>

      <div className="space-y-4 rounded-sm border border-border bg-card p-5">
        <Skeleton className="h-6 w-40 rounded-sm" />
        <Skeleton className="h-24 w-full rounded-sm" />
      </div>
    </div>
  );
}
