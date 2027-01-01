import { notFound } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";

import { StatusBadge } from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getTreeStageMeta } from "@/lib/app/status-mappers";
import { getTreeForReport } from "@/lib/queries";
import ReportFormContainer from "./report-form-container";

export async function TreeReportContent({ treeId }: { treeId: string }) {
  const tree = await getTreeForReport(treeId);

  if (!tree) {
    notFound();
  }

  const stageMeta = getTreeStageMeta("MATURED", tree.isAuthentic);
  const settledMilestoneCount = (tree.milestones ?? []).filter(
    (milestone) =>
      milestone.status === "VERIFIED_AUTHENTIC" ||
      milestone.status === "VERIFIED_FAKE",
  ).length;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <CardTitle className="font-sans text-2xl font-extrabold leading-none tracking-[-0.015em] text-card-foreground">
                Tree #{tree.id.slice(-6)}
              </CardTitle>
              <CardDescription>
                Planted by @{tree.planter.username} on{" "}
                {new Date(tree.createdAt).toLocaleDateString()}
              </CardDescription>
            </div>
            <StatusBadge tone={stageMeta.tone}>
              {stageMeta.label}
            </StatusBadge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-background p-3">
              <dt className="font-sans text-xs font-bold text-muted-foreground">
                Location
              </dt>
              <dd className="mt-1 text-sm text-foreground">
                {tree.isPublicExactPin ? (
                  <span className="font-mono tabular-nums">
                    {tree.latitude.toFixed(6)}, {tree.longitude.toFixed(6)}
                  </span>
                ) : (
                  <>
                    Approximate zone ·{" "}
                    <span className="font-mono tabular-nums">
                      {tree.zoneCode}
                    </span>
                  </>
                )}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-background p-3">
              <dt className="font-sans text-xs font-bold text-muted-foreground">
                Verification Status
              </dt>
              <dd className="mt-1 flex items-center gap-1.5 text-sm font-medium text-foreground">
                {tree.isAuthentic ? (
                  <>
                    <CheckCircle2
                      className="size-4 text-success"
                      aria-hidden="true"
                    />
                    Verified as authentic
                  </>
                ) : (
                  <>
                    <XCircle
                      className="size-4 text-destructive"
                      aria-hidden="true"
                    />
                    Marked as fake
                  </>
                )}
              </dd>
            </div>
          </dl>

          <p className="text-sm leading-relaxed text-muted-foreground">
            {tree.verifications.length} Tree Verification
            {tree.verifications.length === 1 ? "" : "s"} recorded.{" "}
            <Link
              href={`/app/tree/${tree.id}`}
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              View Tree Details
            </Link>
          </p>

          {settledMilestoneCount > 0 ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Tree Reports target a specific Tree Check. The form below shows
              the exact check your report will resolve.
            </p>
          ) : null}

          <div className="border-t border-border pt-5">
            <ReportFormContainer tree={tree} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
