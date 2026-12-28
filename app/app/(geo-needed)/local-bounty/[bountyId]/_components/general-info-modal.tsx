"use client";

import { useState } from "react";
import { Calendar, Coins, MapPin, Target } from "lucide-react";
import Link from "next/link";
import { format } from "date-fns";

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
import { Separator } from "@/components/ui/separator";
import { BountyHuntModalParam } from "@/lib/validations/local-bounty/service";
import { cn } from "@/lib/utils";

type GeneralInfoModalProps = ButtonProps & {
  localHunt: BountyHuntModalParam;
};

function formatDate(value: Date | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "MMM d, yyyy");
}

const GeneralInfoModal = ({
  className,
  localHunt,
  ...props
}: GeneralInfoModalProps) => {
  const [open, setOpen] = useState(false);

  return (
    <Credenza open={open} onOpenChange={setOpen}>
      <CredenzaTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn("min-h-9", className)}
          {...props}
        >
          <Target className="h-4 w-4 text-primary" aria-hidden="true" />
          Local Bounty Info
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Local Bounty Details</CredenzaTitle>
          <CredenzaDescription>
            Summary of this local tree drive, its radius, dates, and Pi pool.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <h3 className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
                {localHunt.title}
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {localHunt.description?.trim() ||
                  "No description provided for this tree drive."}
              </p>
            </div>

            <Separator />

            <div className="flex items-start gap-2.5">
              <MapPin
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Location</p>
                <p className="font-mono text-xs tabular-nums text-muted-foreground">
                  {localHunt.centerLatitude.toFixed(6)},{" "}
                  {localHunt.centerLongitude.toFixed(6)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Radius: {localHunt.radius} km
                </p>
                {localHunt.location ? (
                  <p className="text-xs text-muted-foreground">
                    {localHunt.location}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Calendar
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Dates</p>
                <p className="text-xs tabular-nums text-muted-foreground">
                  {formatDate(localHunt.startDate)} –{" "}
                  {formatDate(localHunt.endDate)}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Target
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  Payout Style
                </p>
                <p className="text-xs text-muted-foreground">
                  {localHunt.mode === "SURVIVAL_ESCROW"
                    ? "Staged survival payouts"
                    : "Quick payout"}
                </p>
              </div>
            </div>

            <Separator />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Coins
                  className="h-4 w-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-foreground">
                  Pi Pool
                </p>
              </div>
              <p className="font-display text-xl font-extrabold tabular-nums text-foreground">
                π {localHunt.totalBounty}
              </p>
            </div>
          </div>
        </CredenzaBody>

        <CredenzaFooter>
          <CredenzaClose asChild>
            <Button type="button" variant="outline">
              Close
            </Button>
          </CredenzaClose>
          <Button asChild>
            <Link href={`/app/local-bounty/${localHunt.id}`}>
              View Local Bounty
            </Link>
          </Button>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
};

export default GeneralInfoModal;
