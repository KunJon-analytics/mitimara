import { Suspense } from "react";

import { PageHeader } from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TreeReportContent } from "./_components/tree-report-content";

type Params = Promise<{ treeId: string }>;

export default async function TreeReportPage(props: { params: Params }) {
  const { treeId } = await props.params;

  return (
    <div className="space-y-6">
      <PageHeader
        title="File Tree Report"
        backHref={`/app/tree/${treeId}`}
        backLabel="Tree Details"
        description="Submit a Tree Report for Admin resolution. Filing a Tree Report uses 1 Policing Point."
      />
      <Suspense fallback={<TreeReportSkeleton />}>
        <TreeReportContent treeId={treeId} />
      </Suspense>
    </div>
  );
}

function TreeReportSkeleton() {
  return (
    <Card role="status" aria-label="Loading Tree Report form">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-7 w-40 rounded-sm" />
          <Skeleton className="h-6 w-24 rounded-sm" />
        </div>
        <Skeleton className="mt-2 h-4 w-2/3 rounded-sm" />
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-16 w-full rounded-sm" />
          <Skeleton className="h-16 w-full rounded-sm" />
        </div>
        <Skeleton className="h-16 w-full rounded-sm" />
        <Skeleton className="h-64 w-full rounded-sm" />
      </CardContent>
    </Card>
  );
}
