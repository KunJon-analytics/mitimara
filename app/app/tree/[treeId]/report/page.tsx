import { Suspense } from "react";
import Link from "next/link";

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
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Report a Tree"
        backHref={`/app/tree/${treeId}`}
        backLabel="Tree Details"
        description="Tell us if a tree looks wrong or if a real tree was marked fake. Sending a report uses 1 Policing Point."
      />
      <p className="-mt-3 text-xs leading-relaxed text-muted-foreground">
        Want to know how reports are handled? Read{" "}
        <Link
          href="/docs/policing-and-disputes"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Policing and disputes
        </Link>
        .
      </p>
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
          <Skeleton className="h-7 w-40 rounded-md" />
          <Skeleton className="h-6 w-24 rounded-md" />
        </div>
        <Skeleton className="mt-2 h-4 w-2/3 rounded-md" />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-16 w-full rounded-md" />
          <Skeleton className="h-16 w-full rounded-md" />
        </div>
        <Skeleton className="h-16 w-full rounded-md" />
        <Skeleton className="h-64 w-full rounded-md" />
      </CardContent>
    </Card>
  );
}
