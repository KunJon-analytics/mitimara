"use client";

import { useState, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Pi } from "lucide-react";
import { toast } from "sonner";

import { operationalPointsConfig, subscriptionConfig } from "@/config/rules";
import { LoadingAnimation } from "@/components/common/loading-animation";
import { PaymentFeedback } from "@/components/payments/payment-feedback";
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
import { usePiPayment } from "@/hooks/use-pi-payment";
import { formatSubscriptionMemo } from "@/lib/payments/rules/memos";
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
  const { session, isPiBrowser, isPending: isSessionPending } =
    useCurrentSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const payment = usePiPayment();

  const setOpen = (nextOpen: boolean) => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && payment.isSettling) {
      return;
    }
    if (!nextOpen) {
      payment.reset();
    }
    setOpen(nextOpen);
  };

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
      <Pi className="size-4" aria-hidden="true" />
    ) : (
      buttonText ?? (
        <>
          <Pi className="size-4" aria-hidden="true" /> Subscribe
        </>
      )
    );

  const refreshSupporterState = () => {
    queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
    queryClient.invalidateQueries({ queryKey: ["epoch-rewards", session.id] });
    queryClient.invalidateQueries({
      queryKey: ["profile-rewards", session.id],
    });
    queryClient.invalidateQueries({ queryKey: ["nearby-tree"] });
    router.refresh();
  };

  function subscribe() {
    void payment.startPayment(
      (activeSessionId) => ({
        amount: subscriptionConfig.fee,
        memo: formatSubscriptionMemo(),
        metadata: { purpose: activeSessionId, type: "SUBSCRIBE" },
      }),
      {
        successMessage: `Supporter activated! +${subscriptionConfig.userPointsPerPi} Ecosystem Points, ${operationalPointsConfig.supporterDurationDays} days of Supporter status, and ${operationalPointsConfig.supporterFreeAiRecs} free AI Tree Recommendations added.`,
        onCompleted: refreshSupporterState,
        onSessionRestored: refreshSupporterState,
      },
    );
  }

  if (!session.isLoggedIn) {
    return null;
  }

  return (
    <Credenza open={open} onOpenChange={handleOpenChange}>
      {hideTrigger ? null : (
        <CredenzaTrigger asChild>
          <Button
            {...props}
            className={cn(className)}
            disabled={props.disabled || isSessionPending}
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
      <CredenzaContent noInteractOutside={payment.isSettling}>
        <CredenzaHeader>
          <CredenzaTitle>Subscribe for Ecosystem Points</CredenzaTitle>
          <CredenzaDescription>
            {modalDescription ? modalDescription : defaultDescription}
          </CredenzaDescription>
        </CredenzaHeader>

        {!isPiBrowser ? (
          <>
            <CredenzaBody className="flex flex-col gap-3">
              <p className="text-sm leading-relaxed text-muted-foreground">
                On-chain Pi Payments run inside Pi Browser for native wallet
                signing. Copy this page link and open it in Pi Browser to
                subscribe. Your Pi Sign-In session here stays active.
              </p>
              <PaymentFeedback
                state={payment.flowState}
                onReauthenticate={() => {
                  void payment.reauthenticateAndRetry();
                }}
                onRetrySdk={() => {
                  void payment.retryPiSdk();
                }}
                onCopyUrl={onCopyPageUrl}
                isRetryingSdk={payment.isRetryingSdk}
              />
            </CredenzaBody>
            <CredenzaFooter>
              <Button type="button" onClick={onCopyPageUrl}>
                <Copy className="size-4" aria-hidden="true" /> Copy Page URL
              </Button>
              <CredenzaClose asChild>
                <Button variant="outline" type="button">
                  Close
                </Button>
              </CredenzaClose>
            </CredenzaFooter>
          </>
        ) : (
          <>
            {payment.flowState.phase !== "idle" ? (
              <CredenzaBody>
                <PaymentFeedback
                  state={payment.flowState}
                  onReauthenticate={() => {
                    void payment.reauthenticateAndRetry();
                  }}
                  onRetrySdk={() => {
                    void payment.retryPiSdk();
                  }}
                  onCopyUrl={onCopyPageUrl}
                  isRetryingSdk={payment.isRetryingSdk}
                />
              </CredenzaBody>
            ) : null}
            <CredenzaFooter>
              {payment.flowState.phase === "succeeded" ||
              payment.flowState.phase === "restored" ? (
                <Button
                  type="button"
                  size="lg"
                  className="min-h-11 w-full sm:w-auto"
                  onClick={() => handleOpenChange(false)}
                >
                  Done
                </Button>
              ) : (
                <>
                  <Button
                    variant="pi"
                    onClick={() => subscribe()}
                    disabled={payment.isBusy || isSessionPending}
                  >
                    {payment.isBusy ? <LoadingAnimation /> : "Subscribe"}
                  </Button>
                  <CredenzaClose asChild>
                    <Button
                      variant={"outline"}
                      type="button"
                      disabled={payment.isSettling}
                    >
                      Cancel
                    </Button>
                  </CredenzaClose>
                </>
              )}
            </CredenzaFooter>
          </>
        )}
      </CredenzaContent>
    </Credenza>
  );
};

export default Subscribe;
