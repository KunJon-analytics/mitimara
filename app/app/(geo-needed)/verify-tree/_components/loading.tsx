import { Skeleton } from "@/components/ui/skeleton";

export function LoadingSkeleton({
  loadingText = "Loading...",
}: {
  loadingText?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto w-full max-w-3xl space-y-4"
    >
      <p className="text-sm text-muted-foreground">{loadingText}</p>

      <div className="space-y-4 rounded-sm border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <Skeleton className="h-3 w-32 rounded-sm" />
            <Skeleton className="h-7 w-40 rounded-sm" />
            <Skeleton className="h-4 w-36 rounded-sm" />
          </div>
          <Skeleton className="h-7 w-48 rounded-sm" />
        </div>
        <div className="space-y-2 border-t border-border pt-4">
          <Skeleton className="h-3 w-24 rounded-sm" />
          <Skeleton className="h-14 w-full rounded-sm" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3 w-28 rounded-sm" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="aspect-video w-full rounded-sm" />
            <Skeleton className="aspect-video w-full rounded-sm" />
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-sm border border-border bg-card p-4 sm:p-5">
        <div className="space-y-2">
          <Skeleton className="h-6 w-56 rounded-sm" />
          <Skeleton className="h-4 w-full max-w-md rounded-sm" />
        </div>
        <Skeleton className="h-9 w-full rounded-sm" />
        <div className="grid grid-cols-2 gap-2">
          <Skeleton className="h-11 w-full rounded-sm" />
          <Skeleton className="h-11 w-full rounded-sm" />
        </div>
        <Skeleton className="h-9 w-full rounded-sm" />
        <Skeleton className="h-20 w-full rounded-sm" />
        <Skeleton className="h-11 w-full rounded-sm" />
      </div>
    </div>
  );
}
