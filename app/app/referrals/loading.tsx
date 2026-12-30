import { Skeleton } from "@/components/ui/skeleton";

export default function ReferralsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading Referrals"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col border-b border-border pb-5 gap-2">
        <Skeleton className="h-9 w-40 rounded-md" />
        <Skeleton className="h-4 w-full max-w-md rounded-md" />
      </div>

      <Skeleton className="h-12 w-full max-w-sm rounded-md" />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, index) => (
          <div
            key={index}
            className="flex flex-col rounded-xl border border-border bg-card p-6 gap-4"
          >
            <Skeleton className="h-6 w-44 rounded-md" />
            <Skeleton className="h-9 w-32 rounded-md" />
            <Skeleton className="h-4 w-56 max-w-full rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}
