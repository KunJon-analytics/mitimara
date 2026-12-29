import { formatDistanceToNow } from "date-fns";
import {
  AlertTriangle,
  BadgeCheck,
  Calendar,
  Leaf,
  Target,
  User,
} from "lucide-react";
import Link from "next/link";

import { StatusBadge } from "@/components/app/operate-primitives";
import { SupporterBadge } from "@/components/app/supporter-badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type * as $Enums from "@/generated/prisma/enums";
import {
  getTreeStageMeta,
  isActiveSupporter,
  type StatusTone,
} from "@/lib/app/status-mappers";
import { verificationNotStartedStatus } from "@/lib/tree/constants";
import { BountyHuntModalParam } from "@/lib/validations/local-bounty/service";
import { AdditionalInfo } from "./additional-info";
import PlanterReportTreeLink from "./planter-report-tree-link";

interface TreeInfoCardProps {
  treeId: string;
  planter: { id: string; username: string; supporterUntil?: Date | null };
  datePlanted: Date;
  treeStatus: $Enums.TreeStatus;
  additionalInfo: string;
  report: { id: string } | null;
  treeIsAuthentic: boolean;
  localBounty: BountyHuntModalParam | null;
  verifierUsernames?: string[];
  verificationBadge?: string | null;
  verificationBadgeTone?: StatusTone;
  milestones?: readonly {
    id: string;
    stage: string;
    status: string;
  }[];
}

export default function TreeInfoCard({
  treeId,
  planter,
  datePlanted,
  treeStatus,
  additionalInfo,
  localBounty,
  treeIsAuthentic,
  report,
  verifierUsernames,
  verificationBadge,
  verificationBadgeTone = "success",
  milestones = [],
}: TreeInfoCardProps) {
  const stageMeta = getTreeStageMeta(
    treeStatus,
    treeStatus === "MATURED" ? treeIsAuthentic : undefined,
  );
  const verificationStarted = !verificationNotStartedStatus.includes(
    treeStatus,
  );
  const badgeIsNegative =
    verificationBadgeTone === "destructive" ||
    verificationBadgeTone === "warning";

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="font-display text-2xl font-extrabold uppercase leading-none tracking-[-0.015em] text-card-foreground">
            Tree #{treeId.slice(-6)}
          </CardTitle>
          <StatusBadge
            tone={verificationBadge ? verificationBadgeTone : stageMeta.tone}
            icon={
              verificationBadge && badgeIsNegative ? (
                <AlertTriangle aria-hidden="true" />
              ) : verificationBadge ? (
                <BadgeCheck aria-hidden="true" />
              ) : (
                <Leaf aria-hidden="true" />
              )
            }
          >
            {verificationBadge ?? stageMeta.label}
          </StatusBadge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <dl className="grid gap-2 sm:grid-cols-2">
          <div className="flex items-center gap-2.5 rounded-sm border border-border bg-background px-3 py-2.5">
            <User
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">Planter</dt>
              <dd className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
                <span className="truncate">@{planter.username}</span>
                {isActiveSupporter(planter.supporterUntil) ? (
                  <SupporterBadge compact />
                ) : null}
              </dd>
            </div>
          </div>
          <div className="flex items-center gap-2.5 rounded-sm border border-border bg-background px-3 py-2.5">
            <Calendar
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">Planted</dt>
              <dd className="truncate text-sm font-medium text-foreground">
                {formatDistanceToNow(new Date(datePlanted), {
                  addSuffix: true,
                })}
              </dd>
            </div>
          </div>
        </dl>

        {localBounty ? (
          <Link
            href={`/app/local-bounty/${localBounty.id}`}
            className="flex items-start gap-2.5 rounded-sm border border-info/40 bg-info/10 px-3 py-2.5 text-sm transition-colors hover:border-info focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Target
              className="mt-0.5 h-4 w-4 shrink-0 text-info"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium leading-snug text-foreground">
                Local Bounty: {localBounty.title}
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                This Tree counts toward this Local Bounty. View Local Bounty
                details.
              </span>
            </span>
          </Link>
        ) : null}

        <PlanterReportTreeLink
          isAuthentic={treeIsAuthentic}
          planterId={planter.id}
          treeId={treeId}
          treeStage={treeStatus}
          report={report}
          verifierUsernames={verifierUsernames}
          milestones={milestones}
        />

        <AdditionalInfo
          verificationStarted={verificationStarted}
          initialInfo={additionalInfo}
          planterId={planter.id}
          treeId={treeId}
        />
      </CardContent>
    </Card>
  );
}
