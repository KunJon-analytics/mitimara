import { Skeleton } from "@/components/ui/skeleton";

export default function AppearanceLoading() {
  return (
    <div
      role="status"
      aria-label="Loading Appearance settings"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-2 border-b border-border pb-5">
        <Skeleton className="h-9 w-40 rounded-md" />
        <Skeleton className="h-4 w-full max-w-md rounded-md" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div
            key={index}
            className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3"
          >
            <Skeleton className="h-40 w-full rounded-md" />
            <div className="flex items-start justify-between gap-2 px-1 pb-1">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-20 rounded-md" />
                <Skeleton className="h-3 w-40 max-w-full rounded-md" />
              </div>
              <Skeleton className="size-5 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
