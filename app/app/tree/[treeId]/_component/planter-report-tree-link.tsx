"use client";

import Link from "next/link";
import { FileText, Flag, ShieldAlert } from "lucide-react";

import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import type * as $Enums from "@/generated/prisma/enums";
import { getPlanterReportLinkAction } from "@/lib/app/tree-detail-helpers";

type Params = {
  treeId: string;
  planterId: string;
  treeStage: $Enums.TreeStatus;
  isAuthentic: boolean;
  report: { id: string } | null;
  verifierUsernames?: string[];
  milestones?: readonly { id: string; stage: string; status: string }[];
};

const PlanterReportTreeLink = ({
  treeId,
  treeStage,
  report,
  planterId,
  isAuthentic,
  verifierUsernames = [],
  milestones = [],
}: Params) => {
  const { session } = useCurrentSession();
  const action = getPlanterReportLinkAction({
    treeStage,
    report,
    isAuthentic,
    planterId,
    milestones,
    isLoggedIn: session.isLoggedIn,
    userId: session.id,
    username: session.username,
    verifierUsernames,
  });

  if (action === "view_report" && report) {
    return (
      <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
        <Link href={`/app/reports/${report.id}`}>
          <FileText className="h-4 w-4" aria-hidden="true" />
          View Tree Report
        </Link>
      </Button>
    );
  }

  if (action === "contest_verdict") {
    return (
      <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
        <Link href={`/app/tree/${treeId}/report`}>
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          Contest Verdict
        </Link>
      </Button>
    );
  }

  if (action === "report_tree") {
    return (
      <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
        <Link href={`/app/tree/${treeId}/report`}>
          <Flag className="h-4 w-4" aria-hidden="true" />
          Report Tree
        </Link>
      </Button>
    );
  }

  return null;
};

export default PlanterReportTreeLink;
