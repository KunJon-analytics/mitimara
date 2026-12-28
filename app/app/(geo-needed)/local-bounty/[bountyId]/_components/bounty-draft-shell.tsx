"use client";

import Link from "next/link";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";

import { PageHeader, StatusBadge } from "@/components/app/operate-primitives";
import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getLocalBountyCountdown,
  getLocalBountyStatusMeta,
} from "@/lib/app/status-mappers";
import type { BountyHuntDetail } from "@/lib/queries/types";
import { GeneralTab } from "./general-tab";
import { LocationTab } from "./location-tab";
import { StatsTab } from "./stats-tab";

type BountyDraftShellProps = {
  bountyId: string;
};

function LoadingCard() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Local Bounty"
        backHref="/app/local-bounty"
        backLabel="Local Bounties"
      />
      <Card>
        <CardContent className="flex items-center gap-2.5 p-5 text-sm text-muted-foreground">
          <LoadingAnimation />
          Loading Local Bounty...
        </CardContent>
      </Card>
    </div>
  );
}

function PrivateDraftCard() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Private Draft"
        backHref="/app/local-bounty"
        backLabel="Local Bounties"
        description="This Local Bounty is a private draft. Its details are visible only to the creator until the Pi deposit activates it."
      />
      <Card>
        <CardHeader className="space-y-1.5">
          <CardTitle className="flex items-center gap-2 font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
            <Lock
              className="h-5 w-5 text-muted-foreground"
              aria-hidden="true"
            />
            Private Draft
          </CardTitle>
          <CardDescription>
            This Local Bounty is a private draft. Its details are visible only to
            the creator until the Pi deposit activates it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/app/local-bounty">Back to Local Bounties</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function DraftDetailView({
  bountyHunt,
  onDraftUpdated,
}: {
  bountyHunt: BountyHuntDetail;
  onDraftUpdated: () => void;
}) {
  const statusInput = {
    startDate: bountyHunt.startDate,
    endDate: bountyHunt.endDate,
    paymentId: bountyHunt.paymentId,
  };
  const statusMeta = getLocalBountyStatusMeta(statusInput);
  const countdown = getLocalBountyCountdown(statusInput);

  return (
    <div className="space-y-6">
      <PageHeader
        title={bountyHunt.title}
        backHref="/app/local-bounty"
        backLabel="Local Bounties"
        description={statusMeta.description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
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
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-sm border border-border bg-card p-1 sm:inline-grid sm:w-auto">
          <TabsTrigger
            value="overview"
            className="min-h-10 rounded-sm px-3 data-[state=active]:shadow-none"
          >
            Overview
          </TabsTrigger>
          <TabsTrigger
            value="stats"
            className="min-h-10 rounded-sm px-3 data-[state=active]:shadow-none"
          >
            Stats
          </TabsTrigger>
          <TabsTrigger
            value="location"
            className="min-h-10 rounded-sm px-3 data-[state=active]:shadow-none"
          >
            Location
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <GeneralTab
            bountyHunt={bountyHunt}
            onDraftUpdated={onDraftUpdated}
          />
        </TabsContent>
        <TabsContent value="stats" className="mt-4">
          <StatsTab bountyHunt={bountyHunt} />
        </TabsContent>
        <TabsContent value="location" className="mt-4">
          <LocationTab bountyHunt={bountyHunt} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function BountyDraftShell({ bountyId }: BountyDraftShellProps) {
  const { session, isPending: isSessionPending, accessToken } =
    useCurrentSession();
  const queryClient = useQueryClient();

  const canLoadDraft = Boolean(
    !isSessionPending && session.isLoggedIn && accessToken,
  );

  const {
    data: draft,
    isPending: isDraftPending,
    isError: isDraftError,
  } = useQuery({
    queryKey: ["bounty-draft", bountyId, session.id],
    retry: false,
    queryFn: canLoadDraft
      ? async () => {
          const response = await fetch(`/api/local-bounty/${bountyId}/draft`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!response.ok) {
            throw new Error("Draft not available");
          }
          return (await response.json()) as BountyHuntDetail;
        }
      : skipToken,
  });

  if (isSessionPending) {
    return <LoadingCard />;
  }

  if (!session.isLoggedIn || !accessToken) {
    return <PrivateDraftCard />;
  }

  if (isDraftPending) {
    return <LoadingCard />;
  }

  if (isDraftError || !draft) {
    return <PrivateDraftCard />;
  }

  const handleDraftUpdated = () => {
    void queryClient.invalidateQueries({
      queryKey: ["bounty-draft", bountyId, session.id],
    });
    void queryClient.invalidateQueries({
      queryKey: ["my-bounty-drafts", session.id],
    });
  };

  return (
    <DraftDetailView bountyHunt={draft} onDraftUpdated={handleDraftUpdated} />
  );
}
