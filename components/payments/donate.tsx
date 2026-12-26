"use client";

import React, { ReactNode, useState, useTransition } from "react";
import { Copy, HandCoins } from "lucide-react";
import { toast } from "sonner";
import { useForm } from "react-hook-form";

import { siteConfig } from "@/config/site";
import { subscriptionConfig } from "@/config/rules";
import { LoadingAnimation } from "@/components/common/loading-animation";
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
import { PaymentDTOMemo } from "@/types/pi";
import { donationSchema, DonationSchema } from "@/lib/validations/payments";
import { createPiPaymentCallbacks } from "@/lib/pi/callbacks";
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
  const setOpen = (nextOpen: boolean) => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };
  const { session, isPiBrowser, logout, status, accessToken } =
    useCurrentSession();
  const [isPending, startTransition] = useTransition();
  const canTransact = status === "success";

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
      <HandCoins className="h-4 w-4" aria-hidden="true" />
    ) : (
      buttonText ?? (
        <>
          <HandCoins className="h-4 w-4" aria-hidden="true" /> Donate
        </>
      )
    );

  // 1. Define your form.
  const form = useForm<DonationSchema>({
    resolver: zodFormResolver(donationSchema),
    defaultValues: {
      amount: defaultAmount ?? subscriptionConfig.fee,
    },
  });

  function onSubmit(values: DonationSchema) {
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
          amount: values.amount,
          memo: `Donate π${values.amount} to ${siteConfig.name} `,
          metadata: { purpose: session.id, type: "DONATE" },
        };

        await window.Pi.createPayment(
          paymentData,
          createPiPaymentCallbacks(accessToken)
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
              (props.size === "icon" ? "Donate Pi" : undefined)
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
          <CredenzaTitle>{`Donate Pi to ${siteConfig.name}`}</CredenzaTitle>
          <CredenzaDescription>
            Fund verified Tree planting and local verifier rewards through
            MitiMara&apos;s open Revenue Pots.
          </CredenzaDescription>
        </CredenzaHeader>
        {!isPiBrowser ? (
          <>
            <CredenzaBody className="space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p className="text-foreground">
                On-chain Pi Payments run inside Pi Browser for native wallet
                signing.
              </p>
              <p>
                Copy this page link and open it in Pi Browser to send your
                donation. Your Pi Sign-In session here stays active.
              </p>
            </CredenzaBody>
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
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              <CredenzaBody>
                <FormField
                  control={form.control}
                  name="amount"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Amount</FormLabel>
                      <FormControl>
                        <Input type="number" min={1} step="any" {...field} />
                      </FormControl>
                      <FormDescription>
                        Enter the amount of Pi you want to donate.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CredenzaBody>
              <CredenzaFooter>
                <Button type="submit" disabled={isPending || !canTransact}>
                  {isPending ? (
                    <LoadingAnimation />
                  ) : (
                    <>
                      <HandCoins className="h-4 w-4" aria-hidden="true" /> Donate
                      Pi
                    </>
                  )}
                </Button>
                <CredenzaClose asChild>
                  <Button variant={"outline"} type="button">
                    Cancel
                  </Button>
                </CredenzaClose>
              </CredenzaFooter>
            </form>
          </Form>
        )}
      </CredenzaContent>
    </Credenza>
  );
};

export default Donate;
