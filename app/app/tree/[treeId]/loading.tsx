import { Skeleton } from "@/components/ui/skeleton";

export default function TreeDetailLoading() {
  return (
    <div role="status" aria-label="Loading Tree Details" className="flex flex-col gap-6">
      <div className="flex flex-col border-b border-border pb-5 gap-2">
        <Skeleton className="h-4 w-24 rounded-md" />
        <Skeleton className="h-9 w-48 rounded-md" />
        <Skeleton className="h-4 w-full max-w-lg rounded-md" />
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card p-4 gap-2">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-4 w-32 rounded-md" />
          <Skeleton className="h-4 w-48 rounded-md" />
        </div>
        <Skeleton className="h-3 w-full rounded-md" />
        <Skeleton className="h-3 w-44 rounded-md" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col rounded-xl border border-border bg-card p-5 gap-4">
          <Skeleton className="h-6 w-32 rounded-md" />
          <Skeleton className="h-4 w-40 rounded-md" />
          <Skeleton className="h-4 w-48 rounded-md" />
          <Skeleton className="h-7 w-36 rounded-md" />
          <Skeleton className="h-20 w-full rounded-md" />
        </div>
        <div className="flex flex-col rounded-xl border border-border bg-card p-5 gap-4">
          <Skeleton className="h-6 w-28 rounded-md" />
          <Skeleton className="h-64 w-full rounded-md" />
          <Skeleton className="h-4 w-56 rounded-md" />
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card p-5 gap-4">
        <Skeleton className="h-6 w-36 rounded-md" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="aspect-video w-full rounded-md" />
          <Skeleton className="aspect-video w-full rounded-md" />
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card p-5 gap-4">
        <Skeleton className="h-6 w-40 rounded-md" />
        <Skeleton className="h-24 w-full rounded-md" />
      </div>
    </div>
  );
}
