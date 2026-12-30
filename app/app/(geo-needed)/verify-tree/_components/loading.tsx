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
      className="flex flex-col mx-auto w-full max-w-3xl gap-4"
    >
      <p className="text-sm text-muted-foreground">{loadingText}</p>

      <div className="flex flex-col rounded-xl border border-border bg-card p-4 sm:p-5 gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-3 w-32 rounded-md" />
            <Skeleton className="h-7 w-40 rounded-md" />
            <Skeleton className="h-4 w-36 rounded-md" />
          </div>
          <Skeleton className="h-7 w-48 rounded-md" />
        </div>
        <div className="flex flex-col border-t border-border pt-4 gap-2">
          <Skeleton className="h-3 w-24 rounded-md" />
          <Skeleton className="h-14 w-full rounded-md" />
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-28 rounded-md" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="aspect-video w-full rounded-md" />
            <Skeleton className="aspect-video w-full rounded-md" />
          </div>
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card p-4 sm:p-5 gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-56 rounded-md" />
          <Skeleton className="h-4 w-full max-w-md rounded-md" />
        </div>
        <Skeleton className="h-9 w-full rounded-md" />
        <div className="grid grid-cols-2 gap-2">
          <Skeleton className="h-11 w-full rounded-md" />
          <Skeleton className="h-11 w-full rounded-md" />
        </div>
        <Skeleton className="h-9 w-full rounded-md" />
        <Skeleton className="h-20 w-full rounded-md" />
        <Skeleton className="h-11 w-full rounded-md" />
      </div>
    </div>
  );
}
