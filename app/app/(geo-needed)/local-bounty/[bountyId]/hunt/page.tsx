import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/operate-primitives";
import { getActiveContest } from "@/lib/queries";
import PlantTreeForm from "../../../plant-tree/_components/plant-tree-form";
import PlantTreeInfo from "../../../plant-tree/_components/plant-tree-info";
import TreeLocationContainer from "../../../plant-tree/_components/tree-location-container";
import { BountyContextCard } from "../../_components/bounty-context-card";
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

      <BountyContextCard bounty={activeBountyWithBoundary} />

      <div className="flex flex-col gap-4">
        <TreeLocationContainer localBounty={activeBountyWithBoundary} />
        <PlantTreeForm localhunt={activeBountyWithBoundary} />
      </div>
    </div>
  );
}
