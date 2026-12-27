"use client";

import { MapPin, Scale, ShieldCheck } from "lucide-react";

import useCurrentLocation from "@/components/providers/location-provider";
import useCurrentSession from "@/components/providers/session-provider";
import { ErrorStateCard } from "@/components/app/operate-primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { treeLogicConfig, trustTierConfig } from "@/config/rules";
import useFindNearbyTree from "@/hooks/queries/use-find-nearby-tree";
import useProfile from "@/hooks/queries/use-profile";
import { computeEffectiveStake } from "@/lib/trees/rules/trust";
import type { ProfileData } from "@/lib/validations/profile";
import InsufficientPoints from "../../_components/insufficient-points";
import LocationErrorCard from "../../_components/location-error-card";
import DisputePanelTab from "./dispute-panel-tab";
import JuryTab from "./jury-tab";
import { LoadingSkeleton } from "./loading";
import NoNearbyTree from "./no-nearby-tree";
import VerifyTreeForm from "./verify-tree-form";

type LocalVerificationTabProps = {
  accessToken: string;
  sessionId: string;
  profile: NonNullable<ProfileData>;
};

function LocalVerificationTab({
  accessToken,
  sessionId,
  profile,
}: LocalVerificationTabProps) {
  const {
    state: { latitude, longitude, error, loading },
  } = useCurrentLocation();
  const { data: nearbyTree, isLoading: isFetchingData } = useFindNearbyTree({
    accessToken,
    latitude,
    longitude,
  });

  const userLocated = latitude !== null && longitude !== null;
  const stake = computeEffectiveStake(
    trustTierConfig.baseStakes.LOCAL_VERIFY,
    profile.trustTier,
  );

  if (loading) {
    return <LocationErrorCard className="mx-auto w-full max-w-md" />;
  }

  if (error) {
    return (
      <LocationErrorCard
        error={error.message}
        className="mx-auto w-full max-w-md"
      />
    );
  }

  if (!userLocated) {
    return <LoadingSkeleton loadingText="Loading your location..." />;
  }

  if (isFetchingData) {
    return <LoadingSkeleton loadingText="Finding nearest Tree..." />;
  }

  if (!nearbyTree) {
    return (
      <NoNearbyTree
        title="No Trees Nearby"
        description={`There are no open Tree Milestones within ${treeLogicConfig.maxVerifierDistance} km of your location.`}
        showAuth={false}
      />
    );
  }

  if (profile.trustTier === "RESTRICTED") {
    return (
      <section className="mx-auto w-full max-w-xl rounded-sm border border-destructive/40 bg-card p-5 text-card-foreground">
        <h2 className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
          Nearby (Local)
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Restricted accounts cannot submit local Tree Verification. Build your
          Trust Score with accurate participation to regain access.
        </p>
      </section>
    );
  }

  if (profile.points < stake) {
    return (
      <InsufficientPoints
        bodyText="Verify Trees"
        minPoints={stake}
        pointsBalance={profile.points}
        title="Insufficient Points"
      />
    );
  }

  return (
    <VerifyTreeForm
      nearbyTree={nearbyTree}
      accessToken={accessToken}
      sessionId={sessionId}
      profile={profile}
      latitude={latitude as number}
      longitude={longitude as number}
    />
  );
}

export default function VerifyTreeClient({ nowIso }: { nowIso: string }) {
  const {
    accessToken,
    session,
    isPending: isSessionPending,
  } = useCurrentSession();
  const {
    data: profile,
    isLoading: isProfileLoading,
    error: profileError,
    refetch,
  } = useProfile();

  if (isSessionPending) {
    return <LoadingSkeleton loadingText="Checking your session..." />;
  }

  if (!session.isLoggedIn) {
    return (
      <NoNearbyTree
        title="Sign in to Verify Trees"
        description={`Sign in to inspect nearby Tree Evidence within ${treeLogicConfig.maxVerifierDistance} km and submit Tree Verification.`}
        showAuth={true}
      />
    );
  }

  if (isProfileLoading) {
    return <LoadingSkeleton loadingText="Checking your Trust Tier..." />;
  }

  if (profileError || !profile) {
    return (
      <ErrorStateCard
        title="Unable to load your Trust Tier"
        description="We could not load your Trust Score and Trust Tier. Check your connection and try again."
        retryLabel="Reload trust profile"
        onRetry={() => void refetch()}
        className="mx-auto max-w-xl"
      />
    );
  }

  return (
    <Tabs defaultValue="local" className="mx-auto w-full max-w-3xl space-y-4">
      <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-sm p-1">
        <TabsTrigger
          value="local"
          className="min-h-11 gap-1.5 whitespace-normal rounded-sm px-2 py-2 text-xs leading-tight sm:text-sm"
        >
          <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
          Nearby (Local)
        </TabsTrigger>
        <TabsTrigger
          value="jury"
          className="min-h-11 gap-1.5 whitespace-normal rounded-sm px-2 py-2 text-xs leading-tight sm:text-sm"
        >
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          Steward Jury
        </TabsTrigger>
        <TabsTrigger
          value="dispute"
          className="min-h-11 gap-1.5 whitespace-normal rounded-sm px-2 py-2 text-xs leading-tight sm:text-sm"
        >
          <Scale className="h-4 w-4 shrink-0" aria-hidden="true" />
          Dispute Panel
        </TabsTrigger>
      </TabsList>

      <TabsContent value="local" className="mt-0">
        <LocalVerificationTab
          accessToken={accessToken}
          sessionId={session.id}
          profile={profile}
        />
      </TabsContent>

      <TabsContent value="jury" className="mt-0">
        <JuryTab
          accessToken={accessToken}
          sessionId={session.id}
          profile={profile}
          nowIso={nowIso}
        />
      </TabsContent>

      <TabsContent value="dispute" className="mt-0">
        <DisputePanelTab
          accessToken={accessToken}
          sessionId={session.id}
          profile={profile}
          nowIso={nowIso}
        />
      </TabsContent>
    </Tabs>
  );
}
