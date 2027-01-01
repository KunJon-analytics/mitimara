"use client";

import { MapPin, Scale, ShieldCheck } from "lucide-react";

import useCurrentLocation from "@/components/providers/location-provider";
import { AuthGate } from "@/components/app/auth-gate";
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
import MissionsStrip from "./missions-strip";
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
    state: { latitude, longitude, accuracy, error, loading },
    isRefining,
    refresh,
    recordPosition,
  } = useCurrentLocation({ demand: "balanced" });
  const { data: nearbyTree, isLoading: isFetchingData } = useFindNearbyTree({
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
        description={`There are no trees waiting for a check within ${treeLogicConfig.maxVerifierDistance} km of you.`}
        showAuth={false}
      />
    );
  }

  if (profile.trustTier === "RESTRICTED") {
    return (
      <section className="mx-auto w-full max-w-xl rounded-xl border border-destructive/40 bg-card p-5 text-card-foreground">
        <h2 className="font-sans text-xl font-bold leading-none tracking-[-0.015em] text-foreground">
          Nearby Trees
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Your trust level is Restricted, so you cannot check trees right now.
          Keep taking part carefully to rebuild your Trust Score.
        </p>
      </section>
    );
  }

  if (profile.points < stake) {
    return (
      <InsufficientPoints
        bodyText="check a nearby tree"
        minPoints={stake}
        pointsBalance={profile.points}
        title="Not Enough Points"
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
      accuracy={accuracy}
      isRefining={isRefining}
      onRefreshLocation={refresh}
      onRecordPosition={recordPosition}
    />
  );
}

export default function VerifyTreeClient({ nowIso }: { nowIso: string }) {
  const {
    data: profile,
    isLoading: isProfileLoading,
    error: profileError,
    refetch,
  } = useProfile();

  return (
    <AuthGate
      title="Sign in to Check Trees"
      description={`Sign in to find trees within ${treeLogicConfig.maxVerifierDistance} km, take a fresh photo on site, and record your check.`}
      redirect="/app/verify-tree"
      className="w-full max-w-md"
      loadingFallback={
        <LoadingSkeleton loadingText="Checking your session..." />
      }
    >
      {({ session, accessToken }) => {
        if (isProfileLoading) {
          return <LoadingSkeleton loadingText="Checking your trust level..." />;
        }

        if (profileError || !profile) {
          return (
            <ErrorStateCard
              title="Unable to load your trust level"
              description="We could not load your Trust Score and trust level. Check your connection and try again."
              retryLabel="Reload trust score"
              onRetry={() => void refetch()}
              className="mx-auto max-w-xl"
            />
          );
        }

        return (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
            <MissionsStrip trustTier={profile.trustTier} />
            <Tabs
              defaultValue="local"
              className="flex w-full flex-col gap-4"
            >
              <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-lg p-1">
              <TabsTrigger
                value="local"
                className="min-h-11 gap-1.5 whitespace-normal rounded-lg px-2 py-2 text-xs leading-tight sm:text-sm"
              >
                <MapPin className="size-4 shrink-0" aria-hidden="true" />
                Nearby
              </TabsTrigger>
              <TabsTrigger
                value="jury"
                className="min-h-11 gap-1.5 whitespace-normal rounded-lg px-2 py-2 text-xs leading-tight sm:text-sm"
              >
                <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                Steward Jury
              </TabsTrigger>
              <TabsTrigger
                value="dispute"
                className="min-h-11 gap-1.5 whitespace-normal rounded-lg px-2 py-2 text-xs leading-tight sm:text-sm"
              >
                <Scale className="size-4 shrink-0" aria-hidden="true" />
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
          </div>
        );
      }}
    </AuthGate>
  );
}
