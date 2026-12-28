import { format } from "date-fns";
import { Target } from "lucide-react";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/operate-primitives";
import { getActiveContest } from "@/lib/queries";
import PlantTreeForm from "../../../plant-tree/_components/plant-tree-form";
import PlantTreeInfo from "../../../plant-tree/_components/plant-tree-info";
import TreeLocationContainer from "../../../plant-tree/_components/tree-location-container";
import GeneralInfoModal from "../_components/general-info-modal";

type PlantBountyTreeProps = { params: Promise<{ bountyId: string }> };

function formatDate(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "MMM d, yyyy");
}

export default async function PlantBountyTree({
  params,
}: PlantBountyTreeProps) {
  const bountyId = (await params).bountyId;
  const activeBounty = await getActiveContest(bountyId);

  if (!activeBounty) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plant in Local Bounty"
        backHref={`/app/local-bounty/${activeBounty.id}`}
        backLabel={activeBounty.title}
        description="Confirm your location inside this Local Bounty area, then add your tree and a clear photo with its tree code."
        actions={
          <>
            <PlantTreeInfo />
            <GeneralInfoModal localHunt={activeBounty} />
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-sm border border-border bg-card px-3 py-2.5 text-sm text-card-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Target className="h-4 w-4 text-primary" aria-hidden="true" />
          Local Bounty
        </span>
        <span className="min-w-0 truncate font-semibold">
          {activeBounty.title}
        </span>
        <span className="text-muted-foreground">
          Payout style{" "}
          <strong className="font-semibold text-foreground">
            {activeBounty.mode === "SURVIVAL_ESCROW"
              ? "Staged survival payouts"
              : "Quick payout"}
          </strong>
        </span>
        <span className="text-muted-foreground">
          Pool{" "}
          <strong className="font-semibold tabular-nums text-foreground">
            π {activeBounty.totalBounty}
          </strong>
        </span>
        <span className="text-muted-foreground">
          Radius{" "}
          <strong className="font-semibold tabular-nums text-foreground">
            {activeBounty.radius} km
          </strong>
        </span>
        <span className="text-muted-foreground">
          Ends{" "}
          <strong className="font-semibold tabular-nums text-foreground">
            {formatDate(activeBounty.endDate)}
          </strong>
        </span>
      </div>

      <div className="space-y-4">
        <TreeLocationContainer localBounty={activeBounty} />
        <PlantTreeForm localhunt={activeBounty} />
      </div>
    </div>
  );
}
