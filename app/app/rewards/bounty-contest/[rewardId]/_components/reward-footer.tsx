"use client";

import axios from "axios";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Clock } from "lucide-react";

import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";
import { LoadingAnimation } from "@/components/common/loading-animation";

type RewardFooterProps = {
  bountyEnded: boolean;
  rewardClaimed: boolean;
  userId: string;
  rewardId: string;
};

const RewardFooter = ({
  bountyEnded,
  rewardClaimed,
  userId,
  rewardId,
}: RewardFooterProps) => {
  const [isPending, startTransition] = useTransition();
  const {
    session,
    accessToken,
    isPending: isSessionPending,
  } = useCurrentSession();
  const router = useRouter();
  const isOwner = session.isLoggedIn && session.id === userId;

  const onClick = () => {
    startTransition(async () => {
      try {
        const response = await axios.post(
          `/api/payments/reward/${rewardId}/claim`,
          {},
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            timeout: 60000,
          }
        );

        if (response.data.success) {
          toast.success(
            "Bounty Claim submitted. Pi will arrive in your wallet soon (check your wallet in 2 minutes)."
          );
          router.refresh();
        } else {
          toast.error(response.data.error || "Unable to claim this reward.");
        }
      } catch {
        toast.error("Unable to claim this reward. Please try again.");
      }
    });
  };

  return (
    <CardFooter className="border-t border-border pt-4">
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
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Reward Claimed
        </div>
      ) : !bountyEnded ? (
        <div className="flex w-full items-center justify-center gap-2 text-sm text-muted-foreground">
          <Clock className="h-4 w-4" aria-hidden="true" />
          Available after this Local Bounty ends
        </div>
      ) : !isOwner ? (
        <div className="flex w-full items-center justify-center gap-2 text-center text-sm text-muted-foreground">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {session.isLoggedIn
            ? "Only the participating User can claim this Bounty Claim."
            : "Sign in as the participating User to claim this Bounty Claim."}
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
    </CardFooter>
  );
};

export default RewardFooter;
