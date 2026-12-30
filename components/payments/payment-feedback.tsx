"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  Loader2,
  LogIn,
  RefreshCw,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type { PaymentFlowState } from "@/lib/pi/payment-client";
import { cn } from "@/lib/utils";

type PaymentFeedbackProps = {
  state: PaymentFlowState;
  onReauthenticate?: () => void;
  onRetrySdk?: () => void;
  onCopyUrl?: () => void;
  onReload?: () => void;
  isRetryingSdk?: boolean;
};

export function PaymentFeedback({
  state,
  onReauthenticate,
  onRetrySdk,
  onCopyUrl,
  onReload,
  isRetryingSdk = false,
}: PaymentFeedbackProps) {
  if (state.phase === "idle") {
    return null;
  }

  const handleReload =
    onReload ??
    (() => {
      if (typeof window !== "undefined") {
        window.location.reload();
      }
    });

  const handleCopyUrl =
    onCopyUrl ??
    (() => {
      if (
        typeof window !== "undefined" &&
        typeof navigator !== "undefined" &&
        navigator.clipboard?.writeText
      ) {
        void navigator.clipboard.writeText(window.location.href);
      }
    });

  if (
    state.phase === "reauthenticating" ||
    state.phase === "starting" ||
    state.phase === "approving" ||
    state.phase === "completing"
  ) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-start gap-2.5 rounded-lg border border-info/40 bg-info/10 p-3 text-sm text-foreground"
      >
        <Loader2
          className="mt-0.5 size-4 shrink-0 animate-spin text-info"
          aria-hidden="true"
        />
        <p className="min-w-0 flex-1 break-words leading-relaxed">
          {state.message}
        </p>
      </div>
    );
  }

  if (state.phase === "succeeded") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-start gap-2.5 rounded-lg border border-success/40 bg-success/10 p-3 text-sm text-foreground"
      >
        <CheckCircle2
          className="mt-0.5 size-4 shrink-0 text-success"
          aria-hidden="true"
        />
        <p className="min-w-0 flex-1 break-words leading-relaxed">
          {state.message}
        </p>
      </div>
    );
  }

  if (state.phase === "restored") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-start gap-2.5 rounded-lg border border-info/40 bg-info/10 p-3 text-sm text-foreground"
      >
        <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
        <p className="min-w-0 flex-1 break-words leading-relaxed">
          {state.message}
        </p>
      </div>
    );
  }

  if (state.phase === "cancelled") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/50 p-3 text-sm text-foreground"
      >
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <p className="min-w-0 flex-1 break-words leading-relaxed">
          {state.message}
        </p>
      </div>
    );
  }

  if (state.phase === "needs_reauth") {
    return (
      <div
        role="alert"
        className="flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-foreground"
      >
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-warning"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="break-words leading-relaxed">{state.message}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-10 sm:min-h-11"
              onClick={onReauthenticate}
            >
              <LogIn className="size-4" aria-hidden="true" />
              {state.duringCompletion
                ? "Sign in with Pi to Finish"
                : "Sign in with Pi & Continue"}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (state.phase === "no_pi_sdk") {
    return (
      <div
        role="alert"
        className="flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-foreground"
      >
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-warning"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="break-words leading-relaxed">{state.message}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-10 sm:min-h-11"
              onClick={onRetrySdk}
              disabled={isRetryingSdk}
            >
              {isRetryingSdk ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-4" aria-hidden="true" />
              )}
              Retry Pi Wallet
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-10 sm:min-h-11"
              onClick={handleReload}
            >
              Reload Page
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-10 sm:min-h-11"
              onClick={handleCopyUrl}
            >
              <Copy className="size-4" aria-hidden="true" />
              Copy Page URL
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground",
      )}
    >
      <AlertTriangle
        className="mt-0.5 size-4 shrink-0 text-destructive"
        aria-hidden="true"
      />
      <p className="min-w-0 flex-1 break-words leading-relaxed">
        {state.message}
      </p>
    </div>
  );
}
