import Link from "next/link";
import { ArrowRight, CheckCircle2, TreePine } from "lucide-react";

import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type RewardItemProps = {
  id: string;
  bountyTitle: string;
  treesPlanted: number;
  treesVerified: number;
};

export function RewardItem({
  id,
  bountyTitle,
  treesPlanted,
  treesVerified,
}: RewardItemProps) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="space-y-1.5">
        <CardTitle className="line-clamp-2 font-display text-lg font-bold uppercase leading-tight tracking-[-0.01em]">
          {bountyTitle}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 space-y-2 text-sm">
        <p className="flex items-center gap-2">
          <TreePine
            className="h-4 w-4 shrink-0 text-success"
            aria-hidden="true"
          />
          <span className="tabular-nums">
            {treesPlanted}{" "}
            {treesPlanted === 1 ? "Tree planted" : "Trees planted"}
          </span>
        </p>
        <p className="flex items-center gap-2">
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-info"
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
          href={`/app/rewards/bounty-contest/${id}`}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          View Claim Details
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </CardFooter>
    </Card>
  );
}
