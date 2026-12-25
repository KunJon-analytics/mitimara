"use client";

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
  PLANTER_ECOSYSTEM_REWARD,
  treeLogicConfig,
} from "@/config/rules";
import { cn } from "@/lib/utils";

type ConfirmTreeModalProps = ButtonProps & {
  handleConfirm(): Promise<void>;
  isPending: boolean;
};

const notifications = [
  "Your GPS coordinates will be recorded as this Tree's location.",
  `${treeLogicConfig.minPlanterPoints} Ecosystem Points are staked when you create this Tree.`,
  `${PLANTER_ECOSYSTEM_REWARD} Ecosystem Points are earned after a ${CUTOFF_VERIFICATIONS}-of-${treeLogicConfig.maxNoOfTreeVerifications} Verification Quorum confirms this Tree is authentic.`,
  "The Tree location cannot be changed after confirmation.",
];

const ConfirmTreeModal = ({
  handleConfirm,
  isPending,
  className,
  ...props
}: ConfirmTreeModalProps) => {
  const {
    state: { latitude, longitude },
  } = useCurrentLocation();

  const hasCoordinates = latitude !== null && longitude !== null;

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
            Confirm the GPS location where you planted this Tree.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody className="space-y-4">
          {hasCoordinates ? (
            <dl className="grid grid-cols-2 gap-2 rounded-sm border border-border bg-muted/40 p-3">
              <div>
                <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Latitude
                </dt>
                <dd className="mt-1 font-display text-sm font-bold tabular-nums text-foreground">
                  {latitude.toFixed(6)}
                </dd>
              </div>
              <div>
                <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Longitude
                </dt>
                <dd className="mt-1 font-display text-sm font-bold tabular-nums text-foreground">
                  {longitude.toFixed(6)}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="rounded-sm border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
              Waiting for your GPS coordinates.
            </p>
          )}

          <p className="rounded-sm border border-border bg-card px-3 py-2 text-xs font-medium leading-relaxed text-foreground">
            Stake{" "}
            <span className="tabular-nums">
              {treeLogicConfig.minPlanterPoints} Ecosystem Points
            </span>{" "}
            · Earn{" "}
            <span className="tabular-nums">
              {PLANTER_ECOSYSTEM_REWARD} Ecosystem Points
            </span>{" "}
            after {CUTOFF_VERIFICATIONS}-of-
            {treeLogicConfig.maxNoOfTreeVerifications} Verification Quorum
          </p>

          <ul className="space-y-2">
            {notifications.map((notification, index) => (
              <li
                key={index}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-muted-foreground"
              >
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                  aria-hidden="true"
                />
                <span>{notification}</span>
              </li>
            ))}
          </ul>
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
