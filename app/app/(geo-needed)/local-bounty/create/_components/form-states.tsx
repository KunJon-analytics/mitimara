"use client";

import InsufficientPoints from "@/app/app/(geo-needed)/_components/insufficient-points";
import LocationErrorCard from "@/app/app/(geo-needed)/_components/location-error-card";
import { Skeleton } from "@/components/ui/skeleton";
import { localBountyLogicConfig } from "@/config/rules";

type States = "loading" | "location-error" | "lowpoints";

type FormStatesProp = {
  states: States;
  pointsBalance?: number;
};

function FormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Local Bounty form"
      className="space-y-4"
    >
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-12 w-full rounded-sm" />
        ))}
      </div>
      <div className="space-y-4 rounded-sm border border-border bg-card p-4 sm:p-6">
        <Skeleton className="h-6 w-40 rounded-sm" />
        <Skeleton className="h-4 w-full max-w-md rounded-sm" />
        <Skeleton className="h-64 w-full rounded-sm" />
        <Skeleton className="h-11 w-full rounded-sm sm:w-32" />
      </div>
    </div>
  );
}

const FormStates = ({ states, pointsBalance = 0 }: FormStatesProp) => {
  if (states === "loading") {
    return <FormSkeleton />;
  }

  if (states === "location-error") {
    return <LocationErrorCard className="w-full max-w-none" />;
  }

  return (
    <InsufficientPoints
      title="Not Enough Points"
      bodyText="launch a Local Bounty"
      pointsBalance={pointsBalance}
      minPoints={localBountyLogicConfig.minCreatorPoints}
    />
  );
};

export default FormStates;
