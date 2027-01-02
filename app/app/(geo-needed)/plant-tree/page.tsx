import Link from "next/link";
import { CheckCircle2, Image as ImageIcon, MapPin } from "lucide-react";

import { PageHeader } from "@/components/app/operate-primitives";
import { CUTOFF_VERIFICATIONS, treeLogicConfig } from "@/config/rules";
import { parsePlantTreeRecommendationParams } from "@/lib/app/recommendation-handoff";
import { getActiveContest } from "@/lib/queries";
import { BountyContextCard } from "../local-bounty/_components/bounty-context-card";
import PlantTreeForm from "./_components/plant-tree-form";
import PlantTreeInfo from "./_components/plant-tree-info";
import TreeLocationContainer from "./_components/tree-location-container";
import { TreeRecommendation } from "./_components/tree-recommendation";

const PLANTING_STEPS = [
  { step: "1", label: "Pin the spot", icon: MapPin },
  { step: "2", label: "Add a photo and tree code", icon: ImageIcon },
  {
    step: "3",
    label: `${CUTOFF_VERIFICATIONS} of ${treeLogicConfig.maxNoOfTreeVerifications} neighbor checks`,
    icon: CheckCircle2,
  },
] as const;

type PlantTreePageProps = {
  searchParams: Promise<{
    species?: string | string[];
    lat?: string | string[];
    lng?: string | string[];
    bountyId?: string | string[];
  }>;
};

export default async function PlantTree({ searchParams }: PlantTreePageProps) {
  const resolvedSearchParams = await searchParams;
  const { initialSpecies, recommendedCoordinates } =
    parsePlantTreeRecommendationParams(resolvedSearchParams);
  const rawBountyId = resolvedSearchParams.bountyId;
  const bountyId =
    typeof rawBountyId === "string" && rawBountyId.trim().length > 0
      ? rawBountyId.trim()
      : undefined;
  const activeBounty = bountyId ? await getActiveContest(bountyId) : null;
  const activeBountyWithBoundary = activeBounty
    ? {
        ...activeBounty,
        boundaryGeoJson: activeBounty.boundaryGeoJson ?? null,
      }
    : undefined;
  const bountyUnavailable = Boolean(bountyId && !activeBounty);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Plant a Tree"
        description="Stand by your tree, lock its location, and add a clear photo with its tree code."
        actions={
          <>
            <PlantTreeInfo />
            <TreeRecommendation />
          </>
        }
      />

      <ol
        aria-label="Planting steps"
        className="grid gap-2 sm:grid-cols-3"
      >
        {PLANTING_STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <li
              key={item.step}
              className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-card-foreground"
            >
              <span
                className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-muted font-sans text-xs font-bold tabular-nums text-foreground"
                aria-hidden="true"
              >
                {item.step}.
              </span>
              <Icon
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="min-w-0 font-medium leading-snug">
                {item.label}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Want the exact windows and payout rules? Read{" "}
        <Link
          href="/docs/verification-and-survival"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Verification and survival
        </Link>
        .
      </p>

      <div className="flex flex-col gap-4">
        {activeBountyWithBoundary ? (
          <BountyContextCard bounty={activeBountyWithBoundary} />
        ) : null}
        <TreeLocationContainer localBounty={activeBountyWithBoundary} />
        <PlantTreeForm
          localhunt={activeBountyWithBoundary}
          initialBountyId={bountyId}
          initialBountyUnavailable={bountyUnavailable}
          initialSpecies={initialSpecies}
          recommendedCoordinates={recommendedCoordinates}
        />
      </div>
    </div>
  );
}
