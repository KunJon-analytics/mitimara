"use client";

import { AlertTriangle } from "lucide-react";

import { AuthGate } from "@/components/app/auth-gate";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { POLICING_REWARDS } from "@/config/rules";
import { ReportResolutionForm } from "./report-resolution-form";

type Props = { reportId: string; treeIsAuthentic: boolean };

function ResolutionFormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Tree Report resolution form"
      className="flex flex-col rounded-xl border border-border bg-card p-6 gap-4"
    >
      <Skeleton className="h-6 w-44 rounded-md" />
      <Skeleton className="h-4 w-72 max-w-full rounded-md" />
      <Skeleton className="h-24 w-full rounded-md" />
      <Skeleton className="h-11 w-full rounded-md" />
    </div>
  );
}

const ResolutionFormContainer = ({ reportId, treeIsAuthentic }: Props) => {
  return (
    <AuthGate
      title="Sign in to resolve Tree Reports"
      description="Sign in with an Admin Pi identity to review and resolve this Tree Report."
      redirect={`/app/reports/${reportId}`}
      requireAdmin
      adminTitle="Admin review required"
      adminDescription="Only an Admin can resolve Tree Reports. You can continue reading the Tree Report details above."
      loadingFallback={<ResolutionFormSkeleton />}
    >
    <Card>
      <CardHeader className="flex flex-col gap-1.5">
        <CardTitle className="font-sans text-xl font-bold leading-none tracking-[-0.015em]">
          Resolve Tree Report
        </CardTitle>
        <CardDescription>
          Review the Tree and Tree Report carefully before submitting a
          resolution.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-6 rounded-xl border border-warning/40 bg-warning/10 p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 size-5 shrink-0 text-warning"
              aria-hidden="true"
            />
            <div className="flex flex-col min-w-0 gap-2">
              <p className="text-sm font-semibold text-foreground">
                Resolution Impact
              </p>
              <ul className="flex flex-col list-disc pl-4 text-sm leading-relaxed text-foreground gap-1">
                {treeIsAuthentic ? (
                  <>
                    <li>
                      This Tree Report challenges a Tree marked Verified
                      Authentic.
                    </li>
                    <li>
                      If <strong>Agreed</strong>: the reporter earns{" "}
                      {POLICING_REWARDS} Policing Points, the planter loses
                      Ecosystem Points, verifiers who marked the Tree authentic
                      lose points from their Ecosystem Points balance, and
                      verifiers who marked it fake gain Ecosystem Points.
                    </li>
                    <li>
                      If <strong>Declined</strong>: no further action is taken.
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      This Tree Report contests a Tree marked Fake.
                    </li>
                    <li>
                      If <strong>Agreed</strong>: the planter gains Ecosystem
                      Points, verifiers who marked the Tree authentic gain
                      Ecosystem Points, and verifiers who marked it fake lose
                      points from their Ecosystem Points balance.
                    </li>
                    <li>
                      If <strong>Declined</strong>: the Tree will be archived.
                    </li>
                  </>
                )}
              </ul>
            </div>
          </div>
        </div>

        <ReportResolutionForm reportId={reportId} />
      </CardContent>
    </Card>
    </AuthGate>
  );
};

export default ResolutionFormContainer;
