import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader, StatusBadge } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getLocalBountyCountdown,
  getLocalBountyStatusMeta,
} from "@/lib/app/status-mappers";
import { getBountyHuntById } from "@/lib/queries";
import { BountyDraftShell } from "./_components/bounty-draft-shell";
import { GeneralTab } from "./_components/general-tab";
import { LocationTab } from "./_components/location-tab";
import { StatsTab } from "./_components/stats-tab";

type BountyHuntDetailPageParams = { params: Promise<{ bountyId: string }> };

export default async function BountyHuntDetailPage({
  params,
}: BountyHuntDetailPageParams) {
  const bountyHunt = await getBountyHuntById((await params).bountyId);

  if (!bountyHunt) {
    notFound();
  }

  if (bountyHunt.paymentId === null) {
    return <BountyDraftShell bountyId={bountyHunt.id} />;
  }

  const statusInput = {
    startDate: bountyHunt.startDate,
    endDate: bountyHunt.endDate,
    paymentId: bountyHunt.paymentId,
  };
  const statusMeta = getLocalBountyStatusMeta(statusInput);
  const countdown = getLocalBountyCountdown(statusInput);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={bountyHunt.title}
        backHref="/app/local-bounty"
        backLabel="Local Bounties"
        description={statusMeta.description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {bountyHunt.grove ? (
              <Button asChild variant="outline" className="min-h-11">
                <Link href={`/app/groves/${bountyHunt.grove.slug}`}>
                  Back to {bountyHunt.grove.name}
                </Link>
              </Button>
            ) : null}
            <StatusBadge tone={statusMeta.tone}>
              {statusMeta.label}
            </StatusBadge>
            <span className="text-xs text-muted-foreground tabular-nums">
              {countdown}
            </span>
          </div>
        }
      />

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-lg border border-border bg-card p-1 sm:inline-grid sm:w-auto">
          <TabsTrigger
            value="overview"
            className="min-h-11 rounded-lg px-3 data-[state=active]:shadow-none"
          >
            Overview
          </TabsTrigger>
          <TabsTrigger
            value="stats"
            className="min-h-11 rounded-lg px-3 data-[state=active]:shadow-none"
          >
            Stats
          </TabsTrigger>
          <TabsTrigger
            value="location"
            className="min-h-11 rounded-lg px-3 data-[state=active]:shadow-none"
          >
            Location
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <GeneralTab bountyHunt={bountyHunt} />
        </TabsContent>
        <TabsContent value="stats" className="mt-4">
          <StatsTab bountyHunt={bountyHunt} />
        </TabsContent>
        <TabsContent value="location" className="mt-4">
          <LocationTab
            bountyHunt={bountyHunt}
            boundaryGeoJson={bountyHunt.boundaryGeoJson ?? null}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
