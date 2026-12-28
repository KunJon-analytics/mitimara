"use client";

import { useTransition, useState, ReactNode } from "react";
import { Copy, Pi } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { siteConfig } from "@/config/site";
import { operationalPointsConfig, subscriptionConfig } from "@/config/rules";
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
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
};

const Subscribe = ({
  className,
  buttonText,
  modalDescription,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  ...props
}: SubscribeProps) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (nextOpen: boolean) => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };
  const { session, isPiBrowser, logout, status, accessToken } =
    useCurrentSession();
  const [isPending, startTransition] = useTransition();
  const queryClient = useQueryClient();
  const canTransact = status === "success";

  const onCopyPageUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Page URL copied — open it in Pi Browser to subscribe");
    } catch {
      toast.error("Copy this URL from your address bar to open in Pi Browser.");
    }
  };

  const defaultDescription = `Subscribe with ${subscriptionConfig.fee} Pi for +${subscriptionConfig.userPointsPerPi} operational Ecosystem Points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations. Subscriptions are non-dilutive (0 Epoch Shares) and route 70/5/5/20 across open Revenue Pots.`;

  const renderedText =
    props.size === "icon" ? (
      <Pi className="h-4 w-4" aria-hidden="true" />
    ) : (
      buttonText ?? (
        <>
          <Pi className="h-4 w-4" aria-hidden="true" /> Subscribe
        </>
      )
    );

  function subscribe() {
    if (!isPiBrowser) {
      toast.info("Open MitiMara in Pi Browser to complete Pi Payments.");
      return;
    }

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

        await window.Pi.createPayment(
          paymentData,
          createPiPaymentCallbacks(accessToken, {
            onCompleted: () => {
              queryClient.invalidateQueries({
                queryKey: ["profile", session.id],
              });
              queryClient.invalidateQueries({
                queryKey: ["epoch-rewards", session.id],
              });
              queryClient.invalidateQueries({ queryKey: ["nearby-tree"] });
            },
          })
        );
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === 'Cannot create a payment without "payments" scope'
        ) {
          logout();
          toast.error("Session expired, please sign in again.");
        } else {
          toast.error(
            "Unable to start the Pi Payment. Try again from Pi Browser.",
          );
        }
      } finally {
        setOpen(false);
        queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
        queryClient.invalidateQueries({
          queryKey: ["epoch-rewards", session.id],
        });
        queryClient.invalidateQueries({ queryKey: ["nearby-tree"] });
      }
    });
  }

  if (!session.isLoggedIn) {
    return null;
  }

  return (
    <Credenza open={open} onOpenChange={setOpen}>
      {hideTrigger ? null : (
        <CredenzaTrigger asChild>
          <Button
            {...props}
            className={cn(className)}
            disabled={props.disabled || !canTransact}
            aria-label={
              props["aria-label"] ??
              (props.size === "icon"
                ? "Subscribe for Ecosystem Points"
                : undefined)
            }
          >
            <span className="inline-flex items-center justify-center gap-2">
              {renderedText}
            </span>
          </Button>
        </CredenzaTrigger>
      )}
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Subscribe for Ecosystem Points</CredenzaTitle>
          <CredenzaDescription>
            {modalDescription ? modalDescription : defaultDescription}
          </CredenzaDescription>
        </CredenzaHeader>

        {!isPiBrowser ? (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              On-chain Pi Payments run inside Pi Browser for native wallet
              signing. Copy this page link and open it in Pi Browser to
              subscribe. Your Pi Sign-In session here stays active.
            </p>
            <CredenzaFooter>
              <Button type="button" onClick={onCopyPageUrl}>
                <Copy className="h-4 w-4" aria-hidden="true" /> Copy Page URL
              </Button>
              <CredenzaClose asChild>
                <Button variant="outline" type="button">
                  Close
                </Button>
              </CredenzaClose>
            </CredenzaFooter>
          </>
        ) : (
          <CredenzaFooter>
            <Button
              onClick={() => subscribe()}
              disabled={isPending || !canTransact}
            >
              {isPending ? <LoadingAnimation /> : "Subscribe"}
            </Button>
            <CredenzaClose asChild>
              <Button variant={"outline"} type="button">
                Cancel
              </Button>
            </CredenzaClose>
          </CredenzaFooter>
        )}
      </CredenzaContent>
    </Credenza>
  );
};

export default Subscribe;
