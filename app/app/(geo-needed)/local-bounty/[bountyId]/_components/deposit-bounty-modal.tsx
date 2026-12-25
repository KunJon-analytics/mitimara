"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Pi } from "lucide-react";
import { toast } from "sonner";

import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentSession from "@/components/providers/session-provider";
import { Button, ButtonProps } from "@/components/ui/button";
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
import { siteConfig } from "@/config/site";
import { createPiPaymentCallbacks } from "@/lib/pi/callbacks";
import { cn } from "@/lib/utils";
import { PaymentDTOMemo } from "@/types/pi";

type DepositBountyProps = ButtonProps & {
  amount: number;
  bountyId: string;
  bountyTitle: string;
};

const DepositBountyModal = ({
  className,
  bountyId,
  amount,
  bountyTitle,
  ...props
}: DepositBountyProps) => {
  const [open, setOpen] = useState(false);
  const { logout, session, accessToken } = useCurrentSession();
  const [isPending, startTransition] = useTransition();
  const queryClient = useQueryClient();
  const router = useRouter();

  function depositBounty() {
    startTransition(async () => {
      try {
        if (!accessToken) {
          toast.error("Session expired, please sign in again.");
          return;
        }

        const paymentData: {
          amount: number;
          memo: string;
          metadata: PaymentDTOMemo;
        } = {
          amount,
          memo: `Deposit π${amount} for ${siteConfig.name} bounty hunt contest`,
          metadata: { purpose: bountyId, type: "LOCAL_BOUNTY" },
        };

        await window.Pi.createPayment(
          paymentData,
          createPiPaymentCallbacks(accessToken)
        );

        toast.success("Local Bounty deposit submitted", {
          description:
            "Your Local Bounty will activate after Payment Settlement completes.",
        });
        setOpen(false);
        queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
        router.refresh();
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === 'Cannot create a payment without "payments" scope'
        ) {
          logout();
          toast.error("Session expired, please sign in again.");
        } else {
          toast.error(
            "Unable to start the Pi Payment. Try again from Pi Browser."
          );
        }
      }
    });
  }

  return (
    <Credenza open={open} onOpenChange={setOpen}>
      <CredenzaTrigger asChild>
        <Button
          type="button"
          className={cn("min-h-11 w-full sm:w-auto", className)}
          {...props}
        >
          <Pi className="h-4 w-4" aria-hidden="true" />
          Deposit π{amount} to Activate
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Activate Local Bounty</CredenzaTitle>
          <CredenzaDescription>
            Deposit π{amount} to activate{" "}
            <span className="font-semibold text-foreground">
              {bountyTitle}
            </span>
            . This makes the Local Bounty public so participants can plant and
            verify Trees within its radius.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaFooter>
          <CredenzaClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </CredenzaClose>
          <Button
            type="button"
            onClick={() => depositBounty()}
            disabled={isPending}
          >
            {isPending ? <LoadingAnimation /> : `Deposit π${amount}`}
          </Button>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
};

export default DepositBountyModal;
