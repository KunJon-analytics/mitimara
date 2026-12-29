"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Pi } from "lucide-react";
import { toast } from "sonner";

import { LoadingAnimation } from "@/components/common/loading-animation";
import { PaymentFeedback } from "@/components/payments/payment-feedback";
import useCurrentSession from "@/components/providers/session-provider";
import { Button, ButtonProps } from "@/components/ui/button";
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
import { localBountyLogicConfig } from "@/config/rules";
import { siteConfig } from "@/config/site";
import { usePiPayment } from "@/hooks/use-pi-payment";
import type { LocalBountyMode } from "@/lib/local-bounty/utils";
import {
  formatLocalBountyDepositMemo,
  formatPiForMemo,
} from "@/lib/payments/rules/memos";
import { floorToStroops } from "@/lib/payments/rules/u2a";
import { cn } from "@/lib/utils";

type DepositBountyProps = ButtonProps & {
  amount: number;
  bountyId: string;
  bountyTitle: string;
  mode?: LocalBountyMode;
  endDate?: Date | string;
};

function formatPi(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return String(Math.round(value * 1e7) / 1e7);
}

const DepositBountyModal = ({
  className,
  bountyId,
  amount,
  bountyTitle,
  mode = "QUICK_PLANTING",
  endDate,
  disabled,
  ...props
}: DepositBountyProps) => {
  const [open, setOpen] = useState(false);
  const { session, isPiBrowser, isPending: isSessionPending } =
    useCurrentSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const payment = usePiPayment();

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && payment.isSettling) {
      return;
    }
    if (!nextOpen) {
      payment.reset();
    }
    setOpen(nextOpen);
  };

  const taxRate = localBountyLogicConfig.tax;
  const feePercent = Math.round(taxRate * 100);
  const tax = floorToStroops(amount * taxRate);
  const netEscrow = floorToStroops(amount - tax);
  const modeLabel =
    mode === "SURVIVAL_ESCROW" ? "Staged survival payouts" : "Quick payout";

  const onCopyPageUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success(
        "Page link copied. Open it in Pi Browser to deposit for this Local Bounty.",
      );
    } catch {
      toast.error(
        "Copy this page link from your address bar to open it in Pi Browser.",
      );
    }
  };

  const refreshDraftState = () => {
    queryClient.invalidateQueries({
      queryKey: ["my-bounty-drafts", session.id],
    });
    queryClient.invalidateQueries({
      queryKey: ["bounty-draft", bountyId, session.id],
    });
    router.refresh();
  };

  function depositBounty() {
    if (disabled || payment.isBusy) return;
    const endDateMs =
      endDate !== undefined ? new Date(endDate).getTime() : null;
    if (
      endDateMs !== null &&
      (!Number.isFinite(endDateMs) || endDateMs <= Date.now())
    ) {
      toast.error(
        "This draft's end date has already passed. Update the start and end dates before depositing.",
      );
      handleOpenChange(false);
      queryClient.invalidateQueries({
        queryKey: ["bounty-draft", bountyId, session.id],
      });
      queryClient.invalidateQueries({
        queryKey: ["my-bounty-drafts", session.id],
      });
      router.refresh();
      return;
    }

    void payment.startPayment(
      () => ({
        amount,
        memo: formatLocalBountyDepositMemo({
          amount,
          bountyTitle,
          siteName: siteConfig.name,
        }),
        metadata: { purpose: bountyId, type: "LOCAL_BOUNTY" },
      }),
      {
        successMessage: `Local Bounty deposit confirmed! π${formatPiForMemo(amount)} received — "${bountyTitle}" is activating.`,
        onCompleted: () => {
          queryClient.invalidateQueries({
            queryKey: ["profile", session.id],
          });
          queryClient.invalidateQueries({
            queryKey: ["epoch-rewards", session.id],
          });
          refreshDraftState();
        },
        onApprovalError: () => {
          refreshDraftState();
        },
        onSessionRestored: () => {
          refreshDraftState();
        },
      },
    );
  }

  return (
    <Credenza open={open} onOpenChange={handleOpenChange}>
      <CredenzaTrigger asChild>
        <Button
          type="button"
          className={cn("min-h-11 w-full sm:w-auto", className)}
          {...props}
          disabled={disabled || isSessionPending}
        >
          <Pi className="h-4 w-4" aria-hidden="true" />
          Deposit π{formatPi(amount)} to Activate
        </Button>
      </CredenzaTrigger>
      <CredenzaContent noInteractOutside={payment.isSettling}>
        <CredenzaHeader>
          <CredenzaTitle>Activate Local Bounty</CredenzaTitle>
          <CredenzaDescription>
            Deposit π{formatPi(amount)} to make{" "}
            <span className="font-semibold text-foreground">
              {bountyTitle}
            </span>{" "}
            live. People can then plant and check trees inside its radius.
          </CredenzaDescription>
        </CredenzaHeader>

        <CredenzaBody className="space-y-4">
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-sm border border-border bg-muted/40 p-3">
              <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                Payout Style
              </dt>
              <dd className="mt-1 font-semibold text-foreground">
                {modeLabel}
              </dd>
            </div>
            <div className="rounded-sm border border-border bg-muted/40 p-3">
              <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                Pi Pool
              </dt>
              <dd className="mt-1 font-semibold tabular-nums text-foreground">
                π {formatPi(amount)}
              </dd>
            </div>
            <div className="rounded-sm border border-border bg-muted/40 p-3">
              <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                {feePercent}% Service Fee
              </dt>
              <dd className="mt-1 font-semibold tabular-nums text-foreground">
                π {formatPi(tax)}
              </dd>
            </div>
            <div className="rounded-sm border border-border bg-muted/40 p-3">
              <dt className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                Pi for Rewards
              </dt>
              <dd className="mt-1 font-semibold tabular-nums text-foreground">
                π {formatPi(netEscrow)}
              </dd>
            </div>
          </dl>

          <p className="text-xs leading-relaxed text-muted-foreground">
            Want the exact payout schedule? Read{" "}
            <Link
              href="/docs/local-bounties-and-escrow"
              className="font-medium text-foreground underline underline-offset-2"
            >
              Local Bounties and escrow
            </Link>
            .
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

          {!isPiBrowser ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Pi payments run inside Pi Browser so you can approve them in your
              Pi wallet. Copy this page link, open it in Pi Browser, and deposit
              there. You stay signed in here.
            </p>
          ) : null}
        </CredenzaBody>

        {!isPiBrowser ? (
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
        ) : (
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
                <CredenzaClose asChild>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={payment.isSettling}
                  >
                    Cancel
                  </Button>
                </CredenzaClose>
                <Button
                  type="button"
                  onClick={() => depositBounty()}
                  disabled={payment.isBusy || disabled || isSessionPending}
                >
                  {payment.isBusy ? (
                    <LoadingAnimation />
                  ) : (
                    `Deposit π${formatPi(amount)}`
                  )}
                </Button>
              </>
            )}
          </CredenzaFooter>
        )}
      </CredenzaContent>
    </Credenza>
  );
};

export default DepositBountyModal;
