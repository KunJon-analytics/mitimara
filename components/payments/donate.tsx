"use client";

import React, { ReactNode, useState, useTransition } from "react";
import { HandCoins } from "lucide-react";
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
};

const Donate = ({
  className,
  defaultAmount,
  buttonText,
  ...props
}: DonateProps) => {
  const [open, setOpen] = useState(false);
  const { session, logout, status, accessToken } = useCurrentSession();
  const [isPending, startTransition] = useTransition();

  const renderedText =
    props.size === "icon" ? (
      <HandCoins className="h-4 w-4" />
    ) : (
      buttonText ?? (
        <>
          <HandCoins className="h-4 w-4" /> Donate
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

        const payment = await window.Pi.createPayment(
          paymentData,
          createPiPaymentCallbacks(accessToken)
        );
        console.log({ payment });
      } catch (error) {
        console.log("donate ERROR", { error });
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
          <CredenzaTitle>{`Donate Pi to ${siteConfig.name}`}</CredenzaTitle>
          <CredenzaDescription>
            Fund verified tree planting and local verifier rewards through
            MitiMara&apos;s open Revenue Pots.
          </CredenzaDescription>
        </CredenzaHeader>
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
                      <Input type="number" {...field} />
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
              <Button type="submit" disabled={isPending}>
                {isPending ? <LoadingAnimation /> : "Donate Pi"}
              </Button>
              <CredenzaClose asChild>
                <Button variant={"outline"} type="button">
                  Cancel
                </Button>
              </CredenzaClose>
            </CredenzaFooter>
          </form>
        </Form>
      </CredenzaContent>
    </Credenza>
  );
};

export default Donate;
