"use client";

import { AlertTriangle } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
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
import useCurrentSession from "@/components/providers/session-provider";
import { LoadingAnimation } from "@/components/common/loading-animation";
import { exchangePoints } from "@/actions/rewards/exchange-points";

export function ExchangePointsModal({ disabled }: { disabled: boolean }) {
  const { accessToken } = useCurrentSession();

  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function onClick() {
    startTransition(async () => {
      try {
        const response = await exchangePoints(accessToken);

        if (response.success) {
          setOpen(false);
          toast.success(
            "Points Exchange submitted. Pi will arrive in your wallet within 24–48 hours.",
          );
          router.push(`/app/exchange/ecosystem/${response.exchangeId}`);
        } else {
          toast.error(response.error);
        }
      } catch {
        toast.error("Unable to start Points Exchange. Please try again.");
      }
    });
  }

  const handleOpen = () => {
    setOpen(true);
  };

  if (!accessToken) {
    return null;
  }

  return (
    <Credenza open={open} onOpenChange={setOpen}>
      <CredenzaTrigger asChild>
        <Button
          disabled={disabled}
          onClick={handleOpen}
          className="min-h-11 w-full"
        >
          Exchange Points
        </Button>
      </CredenzaTrigger>
      <CredenzaContent className="p-4 sm:p-6">
        <CredenzaHeader>
          <CredenzaTitle>Confirm Points Exchange</CredenzaTitle>
          <CredenzaDescription>
            Convert your eligible Ecosystem Points into an outbound Pi Payment
            from the rewards Revenue Pot.
          </CredenzaDescription>
        </CredenzaHeader>
        <div className="flex items-start gap-2.5 rounded-sm border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            Warning: All available Ecosystem Points may be forfeited if foul
            play is detected in your planting or verification activity since
            your last Points Exchange.
          </p>
        </div>
        <CredenzaFooter className="gap-2">
          <Button
            onClick={onClick}
            disabled={isPending}
            className="min-h-11"
          >
            {isPending ? (
              <>
                <LoadingAnimation />
                <span>Submitting exchange...</span>
              </>
            ) : (
              "Confirm Exchange"
            )}
          </Button>

          <CredenzaClose asChild>
            <Button
              variant="secondary"
              type="button"
              className="min-h-11"
              disabled={isPending}
            >
              Cancel
            </Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
}
