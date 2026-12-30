"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogIn,
  X,
} from "lucide-react";

import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";
import { LoadingAnimation } from "@/components/common/loading-animation";
import { isHttpJsonError, postJson } from "@/lib/http/post-json";

type ClaimFeedback = {
  tone: "success" | "error";
  message: string;
  needsAuth?: boolean;
};

type RewardFooterProps = {
  bountyEnded: boolean;
  bountyFunded: boolean;
  rewardClaimed: boolean;
  userId: string;
  rewardId: string;
  hasPendingVerifications?: boolean;
  onClaimed?: () => void;
};

const RewardFooter = ({
  bountyEnded,
  bountyFunded,
  rewardClaimed,
  userId,
  rewardId,
  hasPendingVerifications = false,
  onClaimed,
}: RewardFooterProps) => {
  const [isPending, startTransition] = useTransition();
  const [claimFeedback, setClaimFeedback] = useState<ClaimFeedback | null>(
    null,
  );
  const {
    session,
    accessToken,
    isPending: isSessionPending,
    login,
  } = useCurrentSession();
  const router = useRouter();
  const isOwner = session.isLoggedIn && session.id === userId;

  const onClick = () => {
    setClaimFeedback(null);
    startTransition(async () => {
      try {
        const response = await postJson<{ success?: boolean; error?: string }>(
          `/api/payments/reward/${rewardId}/claim`,
          {},
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            timeout: 60000,
          }
        );

        if (response.data?.success) {
          const message =
            "Bounty claim submitted. Pi is being sent directly to your wallet.";
          toast.success(message);
          setClaimFeedback({ tone: "success", message });
          onClaimed?.();
          router.refresh();
        } else {
          const message =
            response.data?.error || "Unable to claim this reward.";
          toast.error(message);
          setClaimFeedback({ tone: "error", message });
        }
      } catch (error) {
        const errorData = isHttpJsonError(error)
          ? (error.data as { error?: unknown } | undefined)
          : undefined;
        const status = isHttpJsonError(error) ? error.status : undefined;
        const message =
          typeof errorData?.error === "string" &&
          errorData.error.trim().length > 0
            ? errorData.error
            : "Unable to claim this reward. Please try again.";
        toast.error(message);
        setClaimFeedback({
          tone: "error",
          message,
          needsAuth: status === 401,
        });
      }
    });
  };

  return (
    <CardFooter
      className={
        claimFeedback
          ? "flex-col gap-3 border-t border-border pt-4"
          : "border-t border-border pt-4"
      }
    >
      {isSessionPending ? (
        <div
          role="status"
          aria-label="Checking Bounty Claim status"
          className="flex w-full items-center justify-center gap-2 text-sm text-muted-foreground"
        >
          <LoadingAnimation />
          <span>Checking claim eligibility...</span>
        </div>
      ) : rewardClaimed ? (
        <div className="flex w-full items-center justify-center gap-2 text-sm font-medium text-success">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          Reward Claimed
        </div>
      ) : !bountyFunded ? (
        <div className="flex w-full items-center justify-center gap-2 text-center text-sm text-muted-foreground">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          This Local Bounty has not been funded yet.
        </div>
      ) : !bountyEnded ? (
        <div className="flex w-full items-center justify-center gap-2 text-sm text-muted-foreground">
          <Clock className="size-4" aria-hidden="true" />
          Available after this Local Bounty ends
        </div>
      ) : !isOwner ? (
        <div className="flex w-full items-center justify-center gap-2 text-center text-sm text-muted-foreground">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          {session.isLoggedIn
            ? "Only the participating User can claim this Bounty Claim."
            : "Sign in as the participating User to claim this Bounty Claim."}
        </div>
      ) : hasPendingVerifications ? (
        <div className="flex w-full items-center justify-center gap-2 text-center text-sm text-muted-foreground">
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          Waiting for remaining tree checks in this drive to finish
        </div>
      ) : (
        <Button
          className="min-h-11 w-full"
          disabled={isPending}
          onClick={onClick}
        >
          {isPending ? (
            <>
              <LoadingAnimation />
              <span>Claiming reward...</span>
            </>
          ) : (
            "Claim Reward"
          )}
        </Button>
      )}

      {claimFeedback ? (
        <div
          role={claimFeedback.tone === "success" ? "status" : "alert"}
          className={
            claimFeedback.tone === "success"
              ? "flex w-full items-start gap-2.5 rounded-lg border border-success/40 bg-success/10 p-3 text-sm"
              : "flex w-full items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"
          }
        >
          {claimFeedback.tone === "success" ? (
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0 text-success"
              aria-hidden="true"
            />
          ) : (
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
          )}
          <div className="flex flex-col min-w-0 flex-1 gap-2">
            <p className="break-words leading-relaxed text-foreground">
              {claimFeedback.message}
            </p>
            {claimFeedback.needsAuth ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className="min-h-10 sm:min-h-11"
                  onClick={() => {
                    void (async () => {
                      await login({
                        redirect: `/app/rewards/bounty-contest/${rewardId}`,
                      });
                      router.refresh();
                    })();
                  }}
                >
                  <LogIn className="size-4" aria-hidden="true" />
                  Sign in with Pi
                </Button>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setClaimFeedback(null)}
            aria-label="Dismiss claim message"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </CardFooter>
  );
};

export default RewardFooter;
