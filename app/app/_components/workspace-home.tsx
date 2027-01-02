"use client";

import Link from "next/link";

import { RewardedAdCard } from "@/components/ads/rewarded-ad-card";
import { AuthGate } from "@/components/app/auth-gate";
import {
  AuthGateCard,
  ErrorStateCard,
  PageHeader,
} from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useProfile from "@/hooks/queries/use-profile";
import { isActiveSupporter } from "@/lib/app/status-mappers";
import {
  isReturningActiveUser,
  shouldShowRoleRouter,
  shouldShowStarterChecklist,
} from "@/lib/onboarding/state";
import type { ProfileData } from "@/lib/validations/profile";

import NearbyMissionsCard from "./nearby-missions-card";
import OnboardingRoleRouter from "./onboarding-role-router";
import ProfileStats, { ProfileStatsSkeleton } from "./profile-stats";
import QuickLinks from "./quick-links";
import StarterChecklist from "./starter-checklist";

function buildOnboardingInput(profile: NonNullable<ProfileData>) {
  return {
    plantedTreesCount: profile._count.plantedTrees,
    treeVerificationsCount: profile._count.treeVerifications,
    milestoneVerificationsCount: profile.milestoneVerificationsCount,
    treeRecommendationsCount: profile.treeRecommendations.length,
    createdBountiesCount: profile.createdBountiesCount,
    claimedPayoutsCount: profile.claimedPayoutsCount,
    isActiveSupporter: isActiveSupporter(profile.supporterUntil),
    onboardingState: profile.onboardingState,
    starterChecklistDismissedAt: profile.starterChecklistDismissedAt,
    activeTreeAdoptionsCount: profile.activeTreeAdoptionsCount,
    activeHexAdoptionsCount: profile.activeHexAdoptionsCount,
    sponsoredGrovesCount: profile.sponsoredGrovesCount,
  };
}

function WorkspaceAuthGate() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-3">
      <AuthGateCard
        title="Sign in with Pi to track your progress"
        description="Field teams and zero-land Pioneers: plant trees, check trees nearby, adopt trees or grid cells, and back groves. Sign in with Pi to see your points, trees, and referrals in one place."
        className="w-full"
      />
      <div className="flex flex-wrap justify-center gap-2">
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/trees">Browse live trees</Link>
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/groves">Explore Sponsor Groves</Link>
        </Button>
      </div>
    </div>
  );
}

function WorkspaceLoadingFallback({ username }: { username: string }) {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={`Welcome, @${username}`}
        description="Loading your workspace..."
      />
      <ProfileStatsSkeleton />
      <div
        role="status"
        aria-label="Loading workspace sections"
        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
      >
        <Skeleton className="h-5 w-44 rounded-md" />
        <Skeleton className="h-4 w-full max-w-md rounded-md" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </div>
    </div>
  );
}

export default function WorkspaceHome() {
  const { data: profile, isLoading, refetch, error } = useProfile();

  return (
    <AuthGate
      title="Sign in with Pi to track your progress"
      description="Field teams and zero-land Pioneers: plant trees, check trees nearby, adopt trees or grid cells, and back groves. Sign in with Pi to see your points, trees, and referrals in one place."
      unauthenticatedFallback={<WorkspaceAuthGate />}
      loadingFallback={<WorkspaceLoadingFallback username="there" />}
    >
      {({ session }) => {
        if (isLoading) {
          return <WorkspaceLoadingFallback username={session.username} />;
        }

        if (error || !profile) {
          return (
            <div className="flex flex-col gap-5">
              <PageHeader
                title={`Welcome, @${session.username}`}
                description="Your points, trees, referrals, and progress at a glance."
              />
              <ErrorStateCard
                title="Unable to load your stats"
                description="We could not load your points and tree totals. Check your connection and try again."
                retryLabel="Reload stats"
                onRetry={() => void refetch()}
              />
            </div>
          );
        }

        const onboardingInput = buildOnboardingInput(profile);
        const returning = isReturningActiveUser(onboardingInput);
        const showRoleRouter = shouldShowRoleRouter(onboardingInput);
        const showChecklist = shouldShowStarterChecklist(onboardingInput);

        if (returning) {
          return (
            <div className="flex flex-col gap-6 sm:gap-8">
              <ProfileStats
                profile={profile}
                username={session.username}
                isReturning
              />
              <NearbyMissionsCard />
              <RewardedAdCard />
              <QuickLinks />
              {showChecklist ? (
                <StarterChecklist profile={profile} compact />
              ) : null}
            </div>
          );
        }

        return (
          <div className="flex flex-col gap-6 sm:gap-8">
            {showRoleRouter ? <OnboardingRoleRouter /> : null}
            {showChecklist ? <StarterChecklist profile={profile} /> : null}
            <ProfileStats
              profile={profile}
              username={session.username}
              isReturning={false}
            />
            <NearbyMissionsCard />
            <RewardedAdCard />
            <QuickLinks />
          </div>
        );
      }}
    </AuthGate>
  );
}
