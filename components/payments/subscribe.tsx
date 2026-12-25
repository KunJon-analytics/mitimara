"use client";

import { useTransition, useState, ReactNode } from "react";
import { Pi } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { siteConfig } from "@/config/site";
import { subscriptionConfig } from "@/config/rules";
import { LoadingAnimation } from "@/components/common/loading-animation";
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
import { PaymentDTOMemo } from "@/types/pi";
import { createPiPaymentCallbacks } from "@/lib/pi/callbacks";
import { cn } from "@/lib/utils";
import { Button, ButtonProps } from "../ui/button";
import useCurrentSession from "../providers/session-provider";

type SubscribeProps = ButtonProps & {
  buttonText?: ReactNode;
  modalDescription?: string;
};

const Subscribe = ({
  className,
  buttonText,
  modalDescription,
  ...props
}: SubscribeProps) => {
  const [open, setOpen] = useState(false);
  const { session, logout, status, accessToken } = useCurrentSession();
  const [isPending, startTransition] = useTransition();
  const queryClient = useQueryClient();

  const defaultDescription = `Subscribe with ${subscriptionConfig.fee} Pi to receive ${subscriptionConfig.userPointsPerPi} Ecosystem Points for planting trees, verifying nearby plantings, and funding open Revenue Pots.`;

  const renderedText =
    props.size === "icon" ? (
      <Pi className="h-4 w-4" />
    ) : (
      buttonText ?? (
        <>
          <Pi className="h-4 w-4" /> Subscribe
        </>
      )
    );

  function subscribe() {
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
          amount: subscriptionConfig.fee,
          memo: `Subscribe with π${subscriptionConfig.fee} for ${subscriptionConfig.userPointsPerPi} ${siteConfig.name} points`,
          metadata: { purpose: session.id, type: "SUBSCRIBE" },
        };

        const payment = await window.Pi.createPayment(
          paymentData,
          createPiPaymentCallbacks(accessToken)
        );
        console.log({ payment });
      } catch (error) {
        console.log("subscribe ERROR", { error });
        if (error instanceof Error) {
          // Inside this block, err is known to be a Error
          if (
            error.message === 'Cannot create a payment without "payments" scope'
          ) {
            logout();
            toast.error("Session expired, please sign in again.");
          }
        }
      } finally {
        setOpen(false);
        queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
        queryClient.invalidateQueries({ queryKey: ["nearby-tree"] });
      }
    });
  }

  if (!session.isLoggedIn || status !== "success") {
    return null;
  }

  return (
    <Credenza open={open} onOpenChange={setOpen}>
      <CredenzaTrigger asChild>
        <Button
          className={cn(className)}
          {...props}
          onClick={() => setOpen(true)}
        >
          <span className="inline-flex items-center justify-center gap-2">
            {renderedText}
          </span>
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Subscribe for Ecosystem Points</CredenzaTitle>
          <CredenzaDescription>
            {modalDescription ? modalDescription : defaultDescription}
          </CredenzaDescription>
        </CredenzaHeader>

        <CredenzaFooter>
          <Button onClick={() => subscribe()} disabled={isPending}>
            {isPending ? <LoadingAnimation /> : "Subscribe"}
          </Button>
          <CredenzaClose asChild>
            <Button variant={"outline"} type="button">
              Cancel
            </Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
};

export default Subscribe;
