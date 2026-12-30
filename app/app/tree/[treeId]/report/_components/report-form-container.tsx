"use client";

import { AlertCircle } from "lucide-react";

import { AuthGate } from "@/components/app/auth-gate";
import { ErrorStateCard } from "@/components/app/operate-primitives";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import useProfile from "@/hooks/queries/use-profile";
import type { TreeForReport } from "@/lib/queries/types";
import { getTreeReportAuthorization } from "@/lib/trees/rules";
import { TreeReportForm } from "./tree-report-form";

type Props = { tree: TreeForReport };

function FormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Tree Report form"
      className="flex flex-col rounded-xl border border-border bg-card p-4 gap-4"
    >
      <Skeleton className="h-5 w-48 rounded-md" />
      <Skeleton className="h-16 w-full rounded-md" />
      <Skeleton className="h-4 w-32 rounded-md" />
      <Skeleton className="h-36 w-full rounded-md" />
      <Skeleton className="h-11 w-full rounded-md sm:w-44" />
    </div>
  );
}

const ReportFormContainer = ({ tree }: Props) => {
  const {
    data: profile,
    isLoading: isProfileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useProfile();

  return (
    <AuthGate
      title="Sign in to file a Tree Report"
      description="Sign in with Pi Browser to file a Tree Report for Admin resolution. Filing a Tree Report uses 1 Policing Point."
      redirect={`/app/tree/${tree?.id ?? ""}/report`}
      loadingFallback={<FormSkeleton />}
    >
      {({ session, accessToken }) => {
        if (!tree) {
          return null;
        }

        if (isProfileLoading) {
          return <FormSkeleton />;
        }

        if (profileError || !profile) {
          return (
            <ErrorStateCard
              title="Unable to load your Policing Points"
              description="We could not load your Policing Points balance. Try again before filing a Tree Report."
              onRetry={() => {
                void refetchProfile();
              }}
            />
          );
        }

        const user = { id: session.id, policingPoints: profile.policingPoints };
        const settledMilestones = (tree.milestones ?? [])
          .filter(
            (milestone) =>
              milestone.status === "VERIFIED_AUTHENTIC" ||
              milestone.status === "VERIFIED_FAKE",
          )
          .sort((left, right) => {
            const leftTime = left.verifiedAt
              ? new Date(left.verifiedAt).getTime()
              : 0;
            const rightTime = right.verifiedAt
              ? new Date(right.verifiedAt).getTime()
              : 0;
            if (leftTime !== rightTime) {
              return rightTime - leftTime;
            }
            return right.id.localeCompare(left.id);
          });
        const candidates = settledMilestones
          .map((milestone) => ({
            ...milestone,
            targetMilestone: {
              id: milestone.id,
              stage: milestone.stage,
              status: milestone.status,
              verifications: milestone.verifications,
            },
          }))
          .filter((milestone) =>
            getTreeReportAuthorization(
              { ...tree, targetMilestone: milestone.targetMilestone },
              user,
            ).canReport,
          );
        const selectedMilestone = candidates[0] ?? null;
        const fallbackTarget = settledMilestones[0]
          ? {
              id: settledMilestones[0].id,
              stage: settledMilestones[0].stage,
              status: settledMilestones[0].status,
              verifications: settledMilestones[0].verifications,
            }
          : null;
        const { canReport, reason } = getTreeReportAuthorization(
          {
            ...tree,
            targetMilestone: selectedMilestone?.targetMilestone ?? fallbackTarget,
          },
          user,
        );

        if (!canReport) {
          return (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertTitle>Cannot File Tree Report</AlertTitle>
              <AlertDescription>{reason}</AlertDescription>
            </Alert>
          );
        }

        return (
          <TreeReportForm
            treeId={tree.id}
            isAuthentic={tree.isAuthentic}
            userPolicingPoints={profile.policingPoints}
            accessToken={accessToken}
            targetMilestoneId={selectedMilestone?.id ?? fallbackTarget?.id ?? null}
            milestoneOptions={candidates.map((milestone) => ({
              id: milestone.id,
              stage: milestone.stage,
              status: milestone.status,
            }))}
          />
        );
      }}
    </AuthGate>
  );
};

export default ReportFormContainer;
