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
          className="flex flex-col rounded-xl border border-border bg-card p-5 gap-4"
        >
          <Skeleton className="h-5 w-3/4 rounded-md" />
          <Skeleton className="h-4 w-40 rounded-md" />
          <Skeleton className="h-4 w-48 rounded-md" />
          <Skeleton className="h-10 w-full rounded-md" />
        </div>
      ))}
    </div>
  );
}
