import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { ReportDetailContent } from "./_components/report-detail-content";

type Params = Promise<{ id: string }>;

export default function ReportDetailPage({ params }: { params: Params }) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<ReportDetailSkeleton />}>
        <ReportDetailContent params={params} />
      </Suspense>
    </div>
  );
}

function ReportDetailSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Tree Report"
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col border-b border-border pb-5 gap-2">
        <Skeleton className="h-4 w-24 rounded-md" />
        <Skeleton className="h-9 w-56 rounded-md" />
        <Skeleton className="h-4 w-40 rounded-md" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col rounded-xl border border-border bg-card p-6 gap-4">
          <Skeleton className="h-6 w-36 rounded-md" />
          <Skeleton className="h-4 w-full rounded-md" />
          <Skeleton className="h-4 w-2/3 rounded-md" />
          <Skeleton className="h-4 w-1/2 rounded-md" />
        </div>
        <div className="flex flex-col rounded-xl border border-border bg-card p-6 gap-4">
          <Skeleton className="h-6 w-36 rounded-md" />
          <Skeleton className="h-4 w-full rounded-md" />
          <Skeleton className="h-4 w-2/3 rounded-md" />
          <Skeleton className="h-11 w-full rounded-md" />
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-border bg-card p-6 gap-4">
        <Skeleton className="h-6 w-36 rounded-md" />
        <Skeleton className="h-24 w-full rounded-md" />
      </div>
    </div>
  );
}
