import { Skeleton } from "@/components/ui/skeleton";

export default function ReferralsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading Referrals"
      className="space-y-6"
    >
      <div className="space-y-2 border-b border-border pb-5">
        <Skeleton className="h-9 w-40 rounded-sm" />
        <Skeleton className="h-4 w-full max-w-md rounded-sm" />
      </div>

      <Skeleton className="h-12 w-full max-w-sm rounded-sm" />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, index) => (
          <div
            key={index}
            className="space-y-4 rounded-sm border border-border bg-card p-6"
          >
            <Skeleton className="h-6 w-44 rounded-sm" />
            <Skeleton className="h-9 w-32 rounded-sm" />
            <Skeleton className="h-4 w-56 max-w-full rounded-sm" />
          </div>
        ))}
      </div>
    </div>
  );
}
