import Link from "next/link";
import { ArrowRight, CheckCircle2, TreePine } from "lucide-react";

import { StatusBadge } from "@/components/app/operate-primitives";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { LocalBountyMode } from "@/lib/local-bounty/utils";

type RewardItemProps = {
  id: string;
  bountyTitle: string;
  treesPlanted: number;
  treesVerified: number;
  endDate?: Date | string | null;
  mode?: LocalBountyMode;
};

function hasEnded(endDate?: Date | string | null): boolean {
  return endDate ? new Date(endDate).getTime() <= Date.now() : false;
}

export function RewardItem({
  id,
  bountyTitle,
  treesPlanted,
  treesVerified,
  endDate,
  mode,
}: RewardItemProps) {
  const ended = hasEnded(endDate);
  const isSurvivalEscrow = mode === "SURVIVAL_ESCROW";
  const href = isSurvivalEscrow ? "/app/rewards" : `/app/rewards/bounty-contest/${id}`;
  const linkLabel = isSurvivalEscrow
    ? "Claim Staged Payouts"
    : "View Claim Details";

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="line-clamp-2 font-sans text-lg font-bold leading-tight tracking-[-0.01em]">
            {bountyTitle}
          </CardTitle>
          {endDate != null ? (
            <StatusBadge tone={ended ? "neutral" : "success"}>
              {ended ? "Ended" : "Live"}
            </StatusBadge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col flex-1 text-sm gap-2">
        <p className="flex items-center gap-2">
          <TreePine
            className="size-4 shrink-0 text-success"
            aria-hidden="true"
          />
          <span className="tabular-nums">
            {treesPlanted}{" "}
            {treesPlanted === 1 ? "Tree planted" : "Trees planted"}
          </span>
        </p>
        <p className="flex items-center gap-2">
          <CheckCircle2
            className="size-4 shrink-0 text-info"
            aria-hidden="true"
          />
          <span className="tabular-nums">
            {treesVerified}{" "}
            {treesVerified === 1
              ? "Tree Verification submitted"
              : "Tree Verifications submitted"}
          </span>
        </p>
      </CardContent>
      <CardFooter className="mt-auto border-t border-border pt-4">
        <Link
          href={href}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {linkLabel}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </CardFooter>
    </Card>
  );
}
