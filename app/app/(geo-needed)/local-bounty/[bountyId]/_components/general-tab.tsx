"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Info,
  Lock,
  Pencil,
  Share2,
  Sprout,
} from "lucide-react";
import { toast } from "sonner";

import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { env } from "@/env.mjs";
import { getLocalBountyStatus } from "@/lib/app/status-mappers";
import { fromUtcCalendarDate } from "@/lib/validations/local-bounty/create";
import { GetBountyHuntDetail } from "@/lib/validations/local-bounty/service";
import DeleteBountyModal from "./delete-bounty-modal";
import DepositBountyModal from "./deposit-bounty-modal";
import { EditGeneralInfo } from "./edit-general-info";
import { GeneralInfo } from "./general-info";

type GeneralTabProps = {
  bountyHunt: GetBountyHuntDetail;
  onDraftUpdated?: () => void;
};

function isTimestampPast(value: Date | string): boolean {
  return new Date(value).getTime() <= Date.now();
}

export function GeneralTab({ bountyHunt, onDraftUpdated }: GeneralTabProps) {
  const { session, isPending: isSessionPending, accessToken, logout } =
    useCurrentSession();
  const [isEditing, setIsEditing] = useState(false);

  if (!bountyHunt) {
    return null;
  }

  const isCreator =
    session.isLoggedIn && session.id === bountyHunt.creator.id;

  if (!bountyHunt.paymentId) {
    if (isSessionPending) {
      return (
        <Card>
          <CardContent className="flex items-center gap-2.5 p-5 text-sm text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            Checking draft access...
          </CardContent>
        </Card>
      );
    }
    if (!isCreator) {
      return (
        <Card>
          <CardHeader className="space-y-1.5">
            <CardTitle className="flex items-center gap-2 font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
              <Lock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              Private Draft
            </CardTitle>
            <CardDescription>
              This Local Bounty is a private draft. Its details are visible only
              to the creator until the Pi deposit activates it.
            </CardDescription>
          </CardHeader>
        </Card>
      );
    }
  }

  const canEdit = isCreator && !bountyHunt.paymentId;
  const status = getLocalBountyStatus({
    startDate: bountyHunt.startDate,
    endDate: bountyHunt.endDate,
    paymentId: bountyHunt.paymentId,
  });
  const isActive = status === "LIVE";
  const isUpcoming = status === "UPCOMING";
  const isEnded = status === "ENDED";
  const hasPendingDeposit = Boolean(bountyHunt.hasPendingDeposit);
  const isExpiredDraft = canEdit && isTimestampPast(bountyHunt.endDate);
  const shareUrl = `${env.NEXT_PUBLIC_PINET_URL}/app/local-bounty/${bountyHunt.id}`;
  const mode = bountyHunt.mode ?? "QUICK_PLANTING";
  const claimHref =
    mode === "SURVIVAL_ESCROW" ? "/app/rewards" : "/app/rewards/bounty-contest";

  const share = async () => {
    try {
      if (
        typeof window !== "undefined" &&
        window.Pi &&
        typeof window.Pi.openShareDialog === "function"
      ) {
        await window.Pi.openShareDialog("Share Local Bounty", shareUrl);
        return;
      }
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'Cannot create a payment without "payments" scope'
      ) {
        logout();
        toast.error("Session expired, please sign in again.");
        return;
      }
    }

    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.clipboard?.writeText
      ) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Local Bounty link copied");
    } catch {
      toast.error("Unable to copy the Local Bounty link.");
    }
  };

  const hasActions = isActive || isUpcoming || isEnded || canEdit;
  const totalBountyLabel = Number.isFinite(bountyHunt.totalBounty)
    ? bountyHunt.totalBounty
    : 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <CardTitle className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
                Overview
              </CardTitle>
              <CardDescription>
                Details about this Local Bounty, its dates, and its Pi pool.
              </CardDescription>
            </div>
            {hasActions ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                {isActive && !isCreator ? (
                  <Button asChild className="min-h-11 w-full sm:w-auto">
                    <Link href={`/app/local-bounty/${bountyHunt.id}/hunt`}>
                      <Sprout className="h-4 w-4" aria-hidden="true" />
                      Plant Tree in Bounty
                    </Link>
                  </Button>
                ) : null}
                {isActive || isUpcoming ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full sm:w-auto"
                    onClick={() => void share()}
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    Share
                  </Button>
                ) : null}
                {isEnded ? (
                  <Button asChild className="min-h-11 w-full sm:w-auto">
                    <Link href={claimHref}>View &amp; Claim Rewards</Link>
                  </Button>
                ) : null}
                {canEdit ? (
                  <>
                    <DepositBountyModal
                      amount={bountyHunt.totalBounty}
                      bountyId={bountyHunt.id}
                      bountyTitle={bountyHunt.title}
                      mode={mode}
                      endDate={bountyHunt.endDate}
                      disabled={hasPendingDeposit || isExpiredDraft}
                    />
                    {!isEditing ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 w-full sm:w-auto"
                        disabled={hasPendingDeposit}
                        onClick={() => setIsEditing(true)}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        Edit Details
                      </Button>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {canEdit ? (
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-sm border border-warning/40 bg-warning/10 p-3 text-sm"
            >
              <span
                className="mt-1 h-2 w-2 shrink-0 rounded-full bg-warning"
                aria-hidden="true"
              />
              <p className="leading-relaxed text-foreground">
                This Local Bounty is a Draft. Deposit π{" "}
                <span className="font-semibold tabular-nums">
                  {totalBountyLabel}
                </span>{" "}
                to activate it and make it public.
              </p>
            </div>
          ) : null}

          {isActive && isCreator ? (
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-sm border border-info/40 bg-info/10 p-3 text-sm"
            >
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-info"
                aria-hidden="true"
              />
              <p className="leading-relaxed text-foreground">
                You created this Local Bounty, so you can track progress here
                while other participants plant and check trees.
              </p>
            </div>
          ) : null}

          {canEdit && hasPendingDeposit ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-sm border border-info/40 bg-info/10 p-3 text-sm"
            >
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-info"
                aria-hidden="true"
              />
              <p className="leading-relaxed text-foreground">
                A deposit payment is already in progress for this Local Bounty.
                Wait for it to settle or cancel it in Pi Browser before
                editing, depositing again, or deleting this draft.
              </p>
            </div>
          ) : null}

          {isExpiredDraft ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-sm border border-destructive/40 bg-destructive/10 p-3 text-sm"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <p className="leading-relaxed text-foreground">
                This draft&apos;s end date has already passed. Update the start
                and end dates to a future window before depositing.
              </p>
            </div>
          ) : null}

          {canEdit && isEditing ? (
            <EditGeneralInfo
              defaultValues={{
                id: bountyHunt.id,
                accessToken,
                title: bountyHunt.title,
                description: bountyHunt.description ?? undefined,
                totalBounty: bountyHunt.totalBounty,
                startDate: fromUtcCalendarDate(bountyHunt.startDate),
                endDate: fromUtcCalendarDate(bountyHunt.endDate),
                mode,
              }}
              onCancel={() => setIsEditing(false)}
              onSaved={() => setIsEditing(false)}
              onDraftUpdated={onDraftUpdated}
            />
          ) : (
            <GeneralInfo localHunt={bountyHunt} />
          )}
        </CardContent>
      </Card>

      {canEdit ? (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="font-display text-lg font-bold uppercase leading-none tracking-[-0.015em] text-card-foreground">
              Delete Draft
            </CardTitle>
            <CardDescription>
              Deleting this unfunded draft permanently removes this Local Bounty
              and refunds its creation stake. This action cannot be undone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DeleteBountyModal
              bountyId={bountyHunt.id}
              disabled={hasPendingDeposit}
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
