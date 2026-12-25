"use client";

import { AlertTriangle, Info } from "lucide-react";

import {
  AuthGateCard,
} from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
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
      className="space-y-4 rounded-sm border border-border bg-card p-6"
    >
      <Skeleton className="h-6 w-44 rounded-sm" />
      <Skeleton className="h-4 w-72 max-w-full rounded-sm" />
      <Skeleton className="h-24 w-full rounded-sm" />
      <Skeleton className="h-11 w-full rounded-sm" />
    </div>
  );
}

const ResolutionFormContainer = ({ reportId, treeIsAuthentic }: Props) => {
  const { session, isPending } = useCurrentSession();

  if (isPending) {
    return <ResolutionFormSkeleton />;
  }

  if (!session.isLoggedIn) {
    return (
      <AuthGateCard
        title="Sign in to resolve Tree Reports"
        description="Sign in with an Admin Pi identity to review and resolve this Tree Report."
        redirect={`/app/reports/${reportId}`}
      />
    );
  }

  if (!session.isAdmin) {
    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-sm border border-border bg-card p-4 text-sm"
      >
        <Info
          className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-foreground">
            Admin review required
          </p>
          <p className="leading-relaxed text-muted-foreground">
            Only an Admin can resolve Tree Reports. You can continue reading
            the Tree Report details above.
          </p>
        </div>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader className="space-y-1.5">
        <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
          Resolve Tree Report
        </CardTitle>
        <CardDescription>
          Review the Tree and Tree Report carefully before submitting a
          resolution.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-6 rounded-sm border border-warning/40 bg-warning/10 p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-warning"
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-2">
              <p className="text-sm font-semibold text-foreground">
                Resolution Impact
              </p>
              <ul className="list-disc space-y-1 pl-4 text-sm leading-relaxed text-foreground">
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
  );
};

export default ResolutionFormContainer;
