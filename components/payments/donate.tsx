"use client";

import React, { ReactNode, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, HandCoins } from "lucide-react";
import { toast } from "sonner";
import { useForm } from "react-hook-form";

import { siteConfig } from "@/config/site";
import { subscriptionConfig } from "@/config/rules";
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
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { usePiPayment } from "@/hooks/use-pi-payment";
import { formatDonationMemo, formatPiForMemo } from "@/lib/payments/rules/memos";
import { donationSchema, DonationSchema } from "@/lib/validations/payments";
import { cn } from "@/lib/utils";
import { zodFormResolver } from "@/lib/zod-form-resolver";
import { Button, ButtonProps } from "../ui/button";
import useCurrentSession from "../providers/session-provider";

type DonateProps = ButtonProps & {
  buttonText?: ReactNode;
  defaultAmount?: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
};

const Donate = ({
  className,
  defaultAmount,
  buttonText,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  ...props
}: DonateProps) => {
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
      toast.success("Page URL copied — open it in Pi Browser to donate");
    } catch {
      toast.error("Copy this URL from your address bar to open in Pi Browser.");
    }
  };

  const renderedText =
    props.size === "icon" ? (
      <HandCoins className="size-4" aria-hidden="true" />
    ) : (
      buttonText ?? (
        <>
          <HandCoins className="size-4" aria-hidden="true" /> Donate
        </>
      )
    );

  const form = useForm<DonationSchema>({
    resolver: zodFormResolver(donationSchema),
    defaultValues: {
      amount: defaultAmount ?? subscriptionConfig.fee,
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({ amount: defaultAmount ?? subscriptionConfig.fee });
    }
  }, [open, defaultAmount, form]);

  const refreshDonorState = () => {
    queryClient.invalidateQueries({ queryKey: ["profile", session.id] });
    queryClient.invalidateQueries({ queryKey: ["epoch-rewards", session.id] });
    router.refresh();
  };

  function onSubmit(values: DonationSchema) {
    void payment.startPayment(
      (activeSessionId) => ({
        amount: values.amount,
        memo: formatDonationMemo({
          amount: values.amount,
          siteName: siteConfig.name,
        }),
        metadata: { purpose: activeSessionId, type: "DONATE" },
      }),
      {
        successMessage: `Thank you! Your π${formatPiForMemo(values.amount)} donation to ${siteConfig.name}'s open Revenue Pots is confirmed.`,
        onCompleted: refreshDonorState,
        onSessionRestored: refreshDonorState,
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
              (props.size === "icon" ? "Donate Pi" : undefined)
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
          <CredenzaTitle>{`Donate Pi to ${siteConfig.name}`}</CredenzaTitle>
          <CredenzaDescription>
            Fund verified Tree planting and local verifier rewards through
            MitiMara&apos;s open Revenue Pots.
          </CredenzaDescription>
        </CredenzaHeader>
        {!isPiBrowser ? (
          <>
            <CredenzaBody className="flex flex-col gap-3 text-sm leading-relaxed text-muted-foreground">
              <p className="text-foreground">
                On-chain Pi Payments run inside Pi Browser for native wallet
                signing.
              </p>
              <p>
                Copy this page link and open it in Pi Browser to send your
                donation. Your Pi Sign-In session here stays active.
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
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
              <CredenzaBody className="flex flex-col gap-4">
                <FormField
                  control={form.control}
                  name="amount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Amount</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={1}
                          step="any"
                          {...field}
                          disabled={payment.isBusy}
                        />
                      </FormControl>
                      <FormDescription>
                        Enter the amount of Pi you want to donate.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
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
                      type="submit"
                      variant="pi"
                      disabled={payment.isBusy || isSessionPending}
                    >
                      {payment.isBusy ? (
                        <LoadingAnimation />
                      ) : (
                        <>
                          <HandCoins className="size-4" aria-hidden="true" />{" "}
                          Donate Pi
                        </>
                      )}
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
            </form>
          </Form>
        )}
      </CredenzaContent>
    </Credenza>
  );
};

export default Donate;
