import { notFound } from "next/navigation";
import Link from "next/link";
import {
  Calendar,
  ExternalLink,
  ShieldCheck,
  TreePine,
  User,
} from "lucide-react";

import {
  PageHeader,
  StatusBadge,
} from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { formatDate, formatDateTime } from "@/lib/app/format";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  getMilestoneStatusMeta,
  MILESTONE_STAGE_LABELS,
} from "@/lib/app/status-mappers";
import { getReportDetails } from "@/lib/queries";
import ResolutionFormContainer from "./resolution-form-container";

type Params = Promise<{ id: string }>;

const REPORT_STATUS_META = {
  PENDING: { label: "Pending", tone: "warning" },
  AGREED: { label: "Agreed", tone: "success" },
  DECLINED: { label: "Declined", tone: "destructive" },
} as const;

export async function ReportDetailContent({ params }: { params: Params }) {
  const reportId = (await params).id;

  const report = await getReportDetails(reportId);
  if (!report) {
    notFound();
  }

  const statusMeta = REPORT_STATUS_META[report.status];

  return (
    <>
      <PageHeader
        title={`Tree Report #${report.id.slice(-6)}`}
        description={`Created on ${formatDate(report.createdAt, { pattern: "PPP", fallback: "Unavailable" })}`}
        backHref={`/app/tree/${report.tree.id}`}
        backLabel="Tree Details"
        actions={
          <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="h-full">
          <CardHeader>
            <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
              Report Details
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col text-sm gap-4">
            <div className="flex items-start gap-2">
              <User
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="flex flex-col min-w-0 gap-0.5">
                <p className="font-semibold text-foreground">Reporter</p>
                <p className="text-muted-foreground">
                  @{report.reporter.username}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Calendar
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="flex flex-col min-w-0 gap-0.5">
                <p className="font-semibold text-foreground">Dates</p>
                <p className="text-muted-foreground tabular-nums">
                  Created:{" "}
                  {formatDateTime(report.createdAt, {
                    pattern: "PPP p",
                    fallback: "Unavailable",
                  })}
                </p>
                <p className="text-muted-foreground tabular-nums">
                  Updated:{" "}
                  {formatDateTime(report.updatedAt, {
                    pattern: "PPP p",
                    fallback: "Unavailable",
                  })}
                </p>
              </div>
            </div>

            {report.resolver ? (
              <div className="flex items-start gap-2">
                <ShieldCheck
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="flex flex-col min-w-0 gap-0.5">
                  <p className="font-semibold text-foreground">Resolved By</p>
                  <p className="text-muted-foreground">{report.resolver}</p>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="h-full">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
                Tree Summary
              </CardTitle>
              <StatusBadge
                tone={report.tree.isAuthentic ? "success" : "destructive"}
              >
                {report.tree.isAuthentic ? "Verified Authentic" : "Marked Fake"}
              </StatusBadge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col text-sm gap-4">
            <div className="flex items-start gap-2">
              <TreePine
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="flex flex-col min-w-0 gap-0.5">
                <p className="font-semibold text-foreground">
                  Tree #{report.tree.id.slice(-6)}
                </p>
                <p className="text-muted-foreground">
                  Planted by @{report.tree.planter.username}
                </p>
                <p className="text-muted-foreground tabular-nums">
                  Planted on{" "}
                  {formatDate(report.tree.createdAt, {
                    pattern: "PPP",
                    fallback: "Unavailable",
                  })}
                </p>
                <p className="text-muted-foreground tabular-nums">
                  Tree Verifications: {report.tree.verifications.length}
                </p>
              </div>
            </div>

            {report.milestone ? (
              <div className="flex items-start gap-2">
                <ShieldCheck
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="flex flex-col min-w-0 gap-0.5">
                  <p className="font-semibold text-foreground">
                    Reported Tree Check
                  </p>
                  <p className="text-muted-foreground">
                    {MILESTONE_STAGE_LABELS[report.milestone.stage]} ·{" "}
                    {getMilestoneStatusMeta(report.milestone.status).label}
                  </p>
                </div>
              </div>
            ) : null}

            <Button
              asChild
              variant="outline"
              size="sm"
              className="min-h-11 w-full"
            >
              <Link href={`/app/tree/${report.tree.id}`}>
                View Tree Details
                <ExternalLink className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
            Report Content
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="whitespace-pre-wrap break-words rounded-xl border border-border bg-muted p-4 text-sm leading-relaxed text-foreground">
            {report.report}
          </div>
        </CardContent>
      </Card>

      {report.status === "PENDING" && (
        <ResolutionFormContainer
          reportId={report.id}
          treeIsAuthentic={report.tree.isAuthentic}
        />
      )}
    </>
  );
}
