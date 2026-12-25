"use client";

import { Leaf, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { recommendTree } from "@/actions/tree/recommend-tree";
import { LoadingAnimation } from "@/components/common/loading-animation";
import Subscribe from "@/components/payments/subscribe";
import useCurrentLocation from "@/components/providers/location-provider";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Credenza,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import useProfile from "@/hooks/queries/use-profile";
import {
  subscriptionConfig,
  TREE_RECOMMENDATION_COST,
} from "@/config/rules";

export function TreeRecommendation() {
  const { session, accessToken } = useCurrentSession();
  const {
    data,
    isLoading: isProfileLoading,
  } = useProfile();
  const {
    state: { latitude, longitude },
  } = useCurrentLocation();

  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const queryClient = useQueryClient();

  const points = data?.points ?? 0;
  const hasEnoughPoints = points >= TREE_RECOMMENDATION_COST;
  const noTreeLocation = latitude === null || longitude === null;

  function onClick() {
    startTransition(async () => {
      try {
        if (!hasEnoughPoints) {
          toast.error(
            `You need ${TREE_RECOMMENDATION_COST} Ecosystem Points for a Tree Recommendation. You currently have ${points}.`
          );
          return;
        }
        if (latitude === null || longitude === null) {
          toast.error(
            "Location unavailable. Enable location services and try again."
          );
          return;
        }
        const response = await recommendTree({
          latitude,
          longitude,
          accessToken,
        });

        if (response.success) {
          toast.success("Tree Recommendation requested", {
            description:
              "We'll notify you when your Tree Recommendation is ready.",
          });
          queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
          router.push("/app/my-recommendations");
        } else {
          toast.error(
            response.error || "Failed to request Tree Recommendation"
          );
        }
      } catch (error) {
        toast.error("Network error. Please try again.");
        console.error("Failed to request tree recommendation:", error);
      }
    });
  }

  if (!session.isLoggedIn || noTreeLocation) {
    return null;
  }

  return (
    <Credenza open={open} onOpenChange={setOpen}>
      <CredenzaTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Tree Recommendation
        </Button>
      </CredenzaTrigger>
      <CredenzaContent className="p-4">
        <CredenzaHeader>
          <CredenzaTitle>Request a Tree Recommendation</CredenzaTitle>
          <CredenzaDescription>
            Get a Tree species recommendation for your exact location based on
            climate, soil conditions, and local ecosystem.
          </CredenzaDescription>
        </CredenzaHeader>

        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Our AI-powered Tree Recommendation analyzes your GPS coordinates to
            suggest native or well-adapted Tree species that will thrive in
            your area.
          </p>

          <dl className="grid grid-cols-2 gap-2">
            <div className="rounded-sm border border-border bg-muted/40 p-3">
              <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                Cost
              </dt>
              <dd className="mt-1 font-display text-lg font-bold leading-none text-foreground tabular-nums">
                {TREE_RECOMMENDATION_COST} Ecosystem Points
              </dd>
            </div>
            <div className="rounded-sm border border-border bg-muted/40 p-3">
              <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                Your Balance
              </dt>
              <dd
                className={`mt-1 font-display text-lg font-bold leading-none tabular-nums ${
                  hasEnoughPoints ? "text-success" : "text-destructive"
                }`}
              >
                {points} Ecosystem Points
              </dd>
            </div>
          </dl>

          {!isProfileLoading && !hasEnoughPoints ? (
            <p
              role="status"
              className="rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
            >
              You need {Math.max(0, TREE_RECOMMENDATION_COST - points)} more
              Ecosystem Points to request a Tree Recommendation.
            </p>
          ) : null}
        </div>

        <CredenzaFooter>
          {isProfileLoading ? (
            <Button type="button" disabled>
              <LoadingAnimation />
              Checking balance...
            </Button>
          ) : hasEnoughPoints ? (
            <Button type="button" onClick={onClick} disabled={isPending}>
              {isPending ? (
                <>
                  <LoadingAnimation />
                  Requesting...
                </>
              ) : (
                <>
                  <Leaf className="h-4 w-4" aria-hidden="true" />
                  Request Tree Recommendation
                </>
              )}
            </Button>
          ) : (
            <Subscribe
              buttonText="Subscribe for Ecosystem Points"
              modalDescription={`You need ${TREE_RECOMMENDATION_COST} Ecosystem Points for a Tree Recommendation and currently have ${points}. Subscribe with ${subscriptionConfig.fee} Pi to receive ${subscriptionConfig.userPointsPerPi} Ecosystem Points.`}
            />
          )}

          <CredenzaClose asChild>
            <Button variant="outline" type="button">
              Cancel
            </Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
}
