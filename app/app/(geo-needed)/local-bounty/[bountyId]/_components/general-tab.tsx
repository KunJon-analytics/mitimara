"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, Share2, Sprout } from "lucide-react";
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
import { GetBountyHuntDetail } from "@/lib/validations/local-bounty/service";
import DeleteBountyModal from "./delete-bounty-modal";
import DepositBountyModal from "./deposit-bounty-modal";
import { EditGeneralInfo } from "./edit-general-info";
import { GeneralInfo } from "./general-info";

type GeneralTabProps = {
  bountyHunt: GetBountyHuntDetail;
};

export function GeneralTab({ bountyHunt }: GeneralTabProps) {
  const { session, accessToken, logout } = useCurrentSession();
  const [isEditing, setIsEditing] = useState(false);

  if (!bountyHunt) {
    return null;
  }

  const isCreator = session.id === bountyHunt.creator.id;
  const canEdit = isCreator && !bountyHunt.paymentId;
  const status = getLocalBountyStatus({
    startDate: bountyHunt.startDate,
    endDate: bountyHunt.endDate,
    paymentId: bountyHunt.paymentId,
  });
  const isActive = status === "LIVE";
  const shareUrl = `${env.NEXT_PUBLIC_PINET_URL}/app/local-bounty/${bountyHunt.id}`;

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

  const hasActions = isActive || canEdit;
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
                {isActive ? (
                  <>
                    <Button asChild className="min-h-11 w-full sm:w-auto">
                      <Link href={`/app/local-bounty/${bountyHunt.id}/hunt`}>
                        <Sprout className="h-4 w-4" aria-hidden="true" />
                        Plant Tree in Bounty
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 w-full sm:w-auto"
                      onClick={() => void share()}
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                      Share
                    </Button>
                  </>
                ) : null}
                {canEdit ? (
                  <>
                    <DepositBountyModal
                      amount={bountyHunt.totalBounty}
                      bountyId={bountyHunt.id}
                      bountyTitle={bountyHunt.title}
                    />
                    {!isEditing ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 w-full sm:w-auto"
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
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
              <p className="leading-relaxed text-foreground">
                This Local Bounty is a Draft. Deposit π{" "}
                <span className="font-semibold tabular-nums">
                  {totalBountyLabel}
                </span>{" "}
                to activate it and make it public.
              </p>
            </div>
          ) : null}

          {canEdit && isEditing ? (
            <EditGeneralInfo
              defaultValues={{
                ...bountyHunt,
                accessToken,
                description: bountyHunt.description ?? undefined,
              }}
              onCancel={() => setIsEditing(false)}
              onSaved={() => setIsEditing(false)}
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
              Deleting this draft permanently removes this Local Bounty. This
              action cannot be undone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DeleteBountyModal bountyId={bountyHunt.id} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
