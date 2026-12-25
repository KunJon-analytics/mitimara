import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { ReportDetailContent } from "./_components/report-detail-content";

type Params = Promise<{ id: string }>;

export default function ReportDetailPage({ params }: { params: Params }) {
  return (
    <div className="space-y-6">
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
      className="space-y-6"
    >
      <div className="space-y-2 border-b border-border pb-5">
        <Skeleton className="h-4 w-24 rounded-sm" />
        <Skeleton className="h-9 w-56 rounded-sm" />
        <Skeleton className="h-4 w-40 rounded-sm" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-4 rounded-sm border border-border bg-card p-6">
          <Skeleton className="h-6 w-36 rounded-sm" />
          <Skeleton className="h-4 w-full rounded-sm" />
          <Skeleton className="h-4 w-2/3 rounded-sm" />
          <Skeleton className="h-4 w-1/2 rounded-sm" />
        </div>
        <div className="space-y-4 rounded-sm border border-border bg-card p-6">
          <Skeleton className="h-6 w-36 rounded-sm" />
          <Skeleton className="h-4 w-full rounded-sm" />
          <Skeleton className="h-4 w-2/3 rounded-sm" />
          <Skeleton className="h-11 w-full rounded-sm" />
        </div>
      </div>

      <div className="space-y-4 rounded-sm border border-border bg-card p-6">
        <Skeleton className="h-6 w-36 rounded-sm" />
        <Skeleton className="h-24 w-full rounded-sm" />
      </div>
    </div>
  );
}
