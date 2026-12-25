import { Skeleton } from "@/components/ui/skeleton";

export default function AppearanceLoading() {
  return (
    <div
      role="status"
      aria-label="Loading Appearance settings"
      className="space-y-6"
    >
      <div className="space-y-2 border-b border-border pb-5">
        <Skeleton className="h-9 w-40 rounded-sm" />
        <Skeleton className="h-4 w-full max-w-md rounded-sm" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div
            key={index}
            className="space-y-3 rounded-sm border border-border bg-card p-3"
          >
            <Skeleton className="h-40 w-full rounded-sm" />
            <div className="flex items-start justify-between gap-2 px-1 pb-1">
              <div className="space-y-2">
                <Skeleton className="h-4 w-20 rounded-sm" />
                <Skeleton className="h-3 w-40 max-w-full rounded-sm" />
              </div>
              <Skeleton className="h-5 w-5 rounded-sm" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
