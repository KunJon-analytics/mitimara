"use client";

import Link from "next/link";

import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentLocation from "@/components/providers/location-provider";
import { Button, ButtonProps } from "@/components/ui/button";
import {
  Credenza,
  CredenzaBody,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import {
  CUTOFF_VERIFICATIONS,
  epochShareWeights,
  operationalPointsConfig,
  treeLogicConfig,
} from "@/config/rules";
import type { LocalBountyMode } from "@/lib/local-bounty/utils";
import { cn } from "@/lib/utils";

type ConfirmTreeModalProps = ButtonProps & {
  handleConfirm(): Promise<void>;
  isPending: boolean;
  stake: number;
  bountyMode?: LocalBountyMode | null;
};

const ConfirmTreeModal = ({
  handleConfirm,
  isPending,
  stake,
  bountyMode,
  className,
  ...props
}: ConfirmTreeModalProps) => {
  const {
    state: { latitude, longitude },
  } = useCurrentLocation();

  const hasCoordinates = latitude !== null && longitude !== null;
  const bountyPayoutCopy =
    bountyMode === "SURVIVAL_ESCROW"
      ? "Inside a Survival Escrow Local Bounty, rewards unlock in 30% / 35% / 35% survival stages."
      : bountyMode === "QUICK_PLANTING"
        ? "Inside a Quick Planting Local Bounty, rewards unlock once planting verification completes."
        : null;
  const notifications = [
    "We will save this spot as the tree's location.",
    `${stake} operational points are set aside when you add this tree.`,
    `When your photo is confirmed, you get those points back, +${operationalPointsConfig.plantingRefill} points, and ${epochShareWeights.planting} planting shares. More shares follow at the 90-day check (+${epochShareWeights.survival90d}) and 1-year check (+${epochShareWeights.survival365d}).`,
    ...(bountyPayoutCopy ? [bountyPayoutCopy] : []),
    `Neighbors have 7 days to check the tree. If ${CUTOFF_VERIFICATIONS} of ${treeLogicConfig.maxNoOfTreeVerifications} agree, the check is done. If not, 3 of 5 trusted community reviewers decide on their own.`,
    "You cannot move a tree's location after you confirm it.",
  ];

  return (
    <Credenza>
      <CredenzaTrigger asChild>
        <Button className={cn("min-h-11 w-full sm:w-auto", className)} {...props}>
          Confirm Tree Location
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Confirm Tree Location</CredenzaTitle>
          <CredenzaDescription>
            Check the exact spot where you planted this tree.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody className="flex flex-col gap-4">
          {hasCoordinates ? (
            <dl className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/40 p-3">
              <div>
                <dt className="font-sans text-xs font-bold text-muted-foreground">
                  Latitude
                </dt>
                <dd className="mt-1 font-sans text-sm font-bold tabular-nums text-foreground">
                  {latitude.toFixed(6)}
                </dd>
              </div>
              <div>
                <dt className="font-sans text-xs font-bold text-muted-foreground">
                  Longitude
                </dt>
                <dd className="mt-1 font-sans text-sm font-bold tabular-nums text-foreground">
                  {longitude.toFixed(6)}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
              Waiting for your location.
            </p>
          )}

          <p className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium leading-relaxed text-foreground">
            Set aside{" "}
            <span className="tabular-nums">{stake} operational points</span>.
            When confirmed, you get them back,{" "}
            <span className="tabular-nums">
              +{operationalPointsConfig.plantingRefill} points
            </span>
            , and{" "}
            <span className="tabular-nums">
              {epochShareWeights.planting} planting shares
            </span>{" "}
            (+{epochShareWeights.survival90d} at 90 days, +
            {epochShareWeights.survival365d} at 1 year).
            {bountyPayoutCopy ? ` ${bountyPayoutCopy}` : null}
          </p>

          <ul className="flex flex-col gap-2">
            {notifications.map((notification, index) => (
              <li
                key={index}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-muted-foreground"
              >
                <span
                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary"
                  aria-hidden="true"
                />
                <span>{notification}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Read the{" "}
            <Link
              href="/docs/verification-and-survival"
              className="font-medium text-foreground underline underline-offset-2"
            >
              verification and survival rules
            </Link>{" "}
            for exact check-in windows.
          </p>
        </CredenzaBody>
        <CredenzaFooter>
          <Button
            type="button"
            onClick={() => {
              void handleConfirm();
            }}
            disabled={isPending}
            className="min-h-11 w-full sm:w-auto"
          >
            {isPending ? (
              <>
                <LoadingAnimation />
                Creating Tree...
              </>
            ) : (
              "Confirm Location"
            )}
          </Button>
          <CredenzaClose asChild>
            <Button variant="outline" type="button">
              Cancel
            </Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
};

export default ConfirmTreeModal;
