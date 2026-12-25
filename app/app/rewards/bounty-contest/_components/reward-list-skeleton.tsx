import { Skeleton } from "@/components/ui/skeleton";

export function RewardsListSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Bounty Claims"
      className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className="space-y-4 rounded-sm border border-border bg-card p-5"
        >
          <Skeleton className="h-5 w-3/4 rounded-sm" />
          <Skeleton className="h-4 w-40 rounded-sm" />
          <Skeleton className="h-4 w-48 rounded-sm" />
          <Skeleton className="h-10 w-full rounded-sm" />
        </div>
      ))}
    </div>
  );
}
