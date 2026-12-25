"use client";

import type { ReactNode } from "react";
import { Coins, Percent } from "lucide-react";

import {
  ErrorStateCard,
  PageHeader,
} from "@/components/app/operate-primitives";
import useCurrentLocation from "@/components/providers/location-provider";
import useCurrentSession from "@/components/providers/session-provider";
import { Card, CardContent } from "@/components/ui/card";
import { localBountyLogicConfig } from "@/config/rules";
import useProfile from "@/hooks/queries/use-profile";
import useBountyForm from "./bounty-form-context";
import { FormA } from "./form-a";
import { FormB } from "./form-b";
import { FormC } from "./form-c";
import FormStates from "./form-states";
import { Stepper } from "./stepper";

export function CreateBountyForm() {
  const { session, isPending: isSessionPending } = useCurrentSession();
  const {
    data: profile,
    isLoading: isProfileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useProfile();
  const {
    state: { latitude, longitude, loading, error },
  } = useCurrentLocation();
  const { formStep } = useBountyForm();

  const hasLocation = latitude !== null && longitude !== null;

  let content: ReactNode;

  if (isSessionPending) {
    content = <FormStates states="loading" />;
  } else if (!session.isLoggedIn) {
    content = <FormStates states="unauthenticated" />;
  } else if (loading || isProfileLoading) {
    content = <FormStates states="loading" />;
  } else if (!hasLocation || error) {
    content = <FormStates states="location-error" />;
  } else if (profileError) {
    content = (
      <ErrorStateCard
        title="Unable to load your Ecosystem Points"
        description="We could not load your Ecosystem Points balance. Try again before creating a Local Bounty."
        onRetry={() => {
          void refetchProfile();
        }}
      />
    );
  } else if (!profile) {
    content = <FormStates states="loading" />;
  } else if (
    profile.points < localBountyLogicConfig.minCreatorPoints
  ) {
    content = (
      <FormStates states="lowpoints" pointsBalance={profile.points} />
    );
  } else {
    content = (
      <>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-sm border border-border bg-card px-3 py-2.5 text-sm text-card-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Coins
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            Creation stake:{" "}
            <strong className="font-semibold tabular-nums">
              {localBountyLogicConfig.minCreatorPoints} Ecosystem Points
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Percent
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            Platform fee:{" "}
            <strong className="font-semibold tabular-nums">
              {Math.round(localBountyLogicConfig.tax * 100)}%
            </strong>{" "}
            of Pi pool
          </span>
        </div>

        <div className="space-y-4">
          <Stepper currentStep={formStep} />
          <Card>
            <CardContent className="p-4 sm:p-6">
              {formStep === "location" && <FormA />}
              {formStep === "information" && <FormB />}
              {formStep === "summary" && <FormC />}
            </CardContent>
          </Card>
        </div>
      </>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Local Bounty"
        backHref="/app/local-bounty"
        backLabel="Local Bounties"
        description="Set the location, radius, Pi pool, and dates for a Local Bounty that rewards nearby Tree planting and Tree Verification."
      />
      {content}
    </div>
  );
}
