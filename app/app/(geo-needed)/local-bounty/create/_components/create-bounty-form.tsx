"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { Coins, Percent, Trees } from "lucide-react";
import { toast } from "sonner";

import { AuthGate } from "@/components/app/auth-gate";
import {
  ErrorStateCard,
  PageHeader,
} from "@/components/app/operate-primitives";
import useCurrentLocation from "@/components/providers/location-provider";
import { Card, CardContent } from "@/components/ui/card";
import { localBountyLogicConfig } from "@/config/rules";
import useMyGroves from "@/hooks/queries/use-my-groves";
import useProfile from "@/hooks/queries/use-profile";
import useBountyForm, {
  applyGroveSelectionToFormState,
} from "./bounty-form-context";
import { FormA } from "./form-a";
import { FormB } from "./form-b";
import { FormC } from "./form-c";
import FormStates from "./form-states";
import { Stepper } from "./stepper";

function CreateBountyFormContent({ groveId }: { groveId?: string }) {
  const {
    data: profile,
    isLoading: isProfileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useProfile();
  const {
    state: { latitude, longitude, loading, error },
  } = useCurrentLocation({ demand: "balanced" });
  const { formStep, formState, setFormState } = useBountyForm();
  const {
    groves,
    isLoading: isGrovesLoading,
    error: grovesError,
  } = useMyGroves();
  const appliedInitialGroveRef = useRef<string | null>(null);
  const missingGroveNotifiedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!groveId) return;
    setFormState((previous) =>
      previous.selectedGroveId === groveId
        ? previous
        : { ...previous, selectedGroveId: groveId },
    );
  }, [groveId, setFormState]);

  useEffect(() => {
    if (!groveId || isGrovesLoading || grovesError) return;
    if (appliedInitialGroveRef.current === groveId) return;

    const grove = groves.find((item) => item.id === groveId) ?? null;
    if (!grove) {
      appliedInitialGroveRef.current = groveId;
      setFormState((previous) =>
        applyGroveSelectionToFormState(previous, null),
      );
      if (missingGroveNotifiedRef.current !== groveId) {
        missingGroveNotifiedRef.current = groveId;
        toast.warning("Linked Grove unavailable", {
          description:
            "We could not find that Grove. Choose another Grove or leave this Local Bounty unlinked.",
        });
      }
      return;
    }

    appliedInitialGroveRef.current = groveId;
    setFormState((previous) =>
      applyGroveSelectionToFormState(previous, grove),
    );
  }, [groveId, groves, isGrovesLoading, grovesError, setFormState]);

  const hasLocation = latitude !== null && longitude !== null;
  const selectedGrove =
    groves.find((item) => item.id === formState.selectedGroveId) ?? null;
  const selectedGroveCellCount = selectedGrove
    ? selectedGrove.h3Coverage.length
    : 0;

  let content: ReactNode;

  if (loading || isProfileLoading) {
    content = <FormStates states="loading" />;
  } else if (!hasLocation || error) {
    content = <FormStates states="location-error" />;
  } else if (profileError) {
    content = (
      <ErrorStateCard
        title="Unable to load your points"
        description="We could not load your points balance. Try again before creating a Local Bounty."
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
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-card-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Coins
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            Setup cost:{" "}
            <strong className="font-semibold tabular-nums">
              {localBountyLogicConfig.minCreatorPoints} points
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Percent
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            Service fee:{" "}
            <strong className="font-semibold tabular-nums">
              {Math.round(localBountyLogicConfig.tax * 100)}%
            </strong>{" "}
            of the Pi pool
          </span>
        </div>

        <div className="flex flex-col gap-4">
          {selectedGrove ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-pi-soft px-3 py-2 text-sm text-pi">
              <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                <Trees className="size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 truncate">{selectedGrove.name}</span>
                <span className="shrink-0 text-xs font-normal tabular-nums">
                  · {selectedGroveCellCount}{" "}
                  {selectedGroveCellCount === 1
                    ? "coverage cell"
                    : "coverage cells"}
                </span>
              </span>
              <Link
                href="/app/groves"
                className="shrink-0 text-xs font-medium underline underline-offset-2"
              >
                Manage Groves
              </Link>
            </div>
          ) : groveId && isGrovesLoading ? (
            <div className="rounded-lg border border-border bg-pi-soft px-3 py-2 text-sm font-medium text-pi">
              Loading linked Grove...
            </div>
          ) : null}
          <Stepper currentStep={formStep} />
          <Card>
            <CardContent className="p-4 sm:p-6">
              {formStep === "location" && (
                <FormA
                  groves={groves}
                  isGrovesLoading={isGrovesLoading}
                  grovesError={Boolean(grovesError)}
                />
              )}
              {formStep === "information" && <FormB />}
              {formStep === "summary" && <FormC />}
            </CardContent>
          </Card>
        </div>
      </>
    );
  }

  return <>{content}</>;
}

export function CreateBountyForm({ groveId }: { groveId?: string }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Create Local Bounty"
        backHref="/app/local-bounty"
        backLabel="Local Bounties"
        description="Pick the place, radius, Pi pool, and dates for a local tree drive that rewards nearby planting and tree checks."
      />
      <p className="-mt-3 text-xs leading-relaxed text-muted-foreground">
        Want to see how payouts and fees work? Read{" "}
        <Link
          href="/docs/local-bounties-and-escrow"
          className="font-medium text-foreground underline underline-offset-2"
        >
          Local Bounties and escrow
        </Link>
        .
      </p>
      <AuthGate
        title="Sign in to create a Local Bounty"
        description="Sign in with Pi Browser to set a location, fund a Pi pool, and launch a Local Bounty."
        redirect={
          groveId
            ? `/app/local-bounty/create?groveId=${encodeURIComponent(groveId)}`
            : "/app/local-bounty/create"
        }
        className="w-full max-w-none"
        loadingFallback={<FormStates states="loading" />}
      >
        <CreateBountyFormContent groveId={groveId} />
      </AuthGate>
    </div>
  );
}
