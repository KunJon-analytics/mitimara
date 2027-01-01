import { Target } from "lucide-react";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/operate-primitives";
import { formatDate } from "@/lib/app/format";
import { getActiveContest } from "@/lib/queries";
import PlantTreeForm from "../../../plant-tree/_components/plant-tree-form";
import PlantTreeInfo from "../../../plant-tree/_components/plant-tree-info";
import TreeLocationContainer from "../../../plant-tree/_components/tree-location-container";
import { BountyModeBadge } from "../../_components/bounty-mode-badge";
import GeneralInfoModal from "../_components/general-info-modal";

type PlantBountyTreeProps = { params: Promise<{ bountyId: string }> };

export default async function PlantBountyTree({
  params,
}: PlantBountyTreeProps) {
  const bountyId = (await params).bountyId;
  const activeBounty = await getActiveContest(bountyId);

  if (!activeBounty) {
    notFound();
  }

  const activeBountyWithBoundary = {
    ...activeBounty,
    boundaryGeoJson: activeBounty.boundaryGeoJson ?? null,
  };
  const hasHexBoundary = Boolean(activeBountyWithBoundary.boundaryGeoJson);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Plant in Local Bounty"
        backHref={`/app/local-bounty/${activeBounty.id}`}
        backLabel={activeBounty.title}
        description="Confirm your location inside this Local Bounty area, then add your tree and a clear photo with its tree code."
        actions={
          <>
            <PlantTreeInfo />
            <GeneralInfoModal localHunt={activeBountyWithBoundary} />
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-card-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Target className="size-4 text-primary" aria-hidden="true" />
          Local Bounty
        </span>
        <span className="min-w-0 truncate font-semibold">
          {activeBounty.title}
        </span>
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          Payout style
          <BountyModeBadge mode={activeBounty.mode} />
        </span>
        <span className="text-muted-foreground">
          Pool{" "}
          <strong className="font-semibold tabular-nums text-foreground">
            π {activeBounty.totalBounty}
          </strong>
        </span>
        {hasHexBoundary ? (
          <span className="text-muted-foreground">
            Hex territory{" "}
            <strong className="font-semibold tabular-nums text-foreground">
              {activeBountyWithBoundary.h3Resolution
                ? `H3 Res-${activeBountyWithBoundary.h3Resolution}`
                : "Selected hexes"}
            </strong>
          </span>
        ) : (
          <span className="text-muted-foreground">
            Radius{" "}
            <strong className="font-semibold tabular-nums text-foreground">
              {activeBounty.radius} km
            </strong>
          </span>
        )}
        <span className="text-muted-foreground">
          Ends{" "}
          <strong className="font-semibold tabular-nums text-foreground">
            {formatDate(activeBounty.endDate, { fallback: "—" })}
          </strong>
        </span>
      </div>

      <div className="flex flex-col gap-4">
        <TreeLocationContainer localBounty={activeBountyWithBoundary} />
        <PlantTreeForm localhunt={activeBountyWithBoundary} />
      </div>
    </div>
  );
}
