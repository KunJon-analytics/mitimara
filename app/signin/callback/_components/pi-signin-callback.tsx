"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  DepotButtonLabel,
  depotOutlineAdaptiveBtnClass,
  depotPrimaryBtnOnCalicoClass,
} from "@/components/marketing/depot-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  PI_OAUTH_REDIRECT_KEY,
  PI_OAUTH_REFERRAL_KEY,
  PI_OAUTH_STATE_KEY,
  getPiSignInErrorMessage,
  parsePiSignInHash,
  sanitizePostLoginRedirect,
} from "@/lib/auth/pi-sign-in";
import { signInResponseSchema } from "@/lib/validations/session";
import { cn } from "@/lib/utils";

export function PiSignInCallback() {
  const router = useRouter();
  const { completeExternalSignIn, login } = useCurrentSession();
  const processedRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (processedRef.current) return;
    processedRef.current = true;

    const hash = window.location.hash;
    window.history.replaceState(null, "", window.location.pathname);

    const fail = (message: string) => {
      queueMicrotask(() => setErrorMessage(message));
    };

    let expectedState: string | null = null;
    let redirectPath = "/app";
    let referral: string | undefined;

    try {
      expectedState = sessionStorage.getItem(PI_OAUTH_STATE_KEY);
      redirectPath = sanitizePostLoginRedirect(
        sessionStorage.getItem(PI_OAUTH_REDIRECT_KEY),
      );
      referral = sessionStorage.getItem(PI_OAUTH_REFERRAL_KEY) || undefined;
      sessionStorage.removeItem(PI_OAUTH_STATE_KEY);
      sessionStorage.removeItem(PI_OAUTH_REDIRECT_KEY);
      sessionStorage.removeItem(PI_OAUTH_REFERRAL_KEY);
    } catch {
      fail(getPiSignInErrorMessage("state_mismatch"));
      return;
    }

    const parsed = parsePiSignInHash(hash);
    if (!expectedState || parsed.state !== expectedState) {
      fail(getPiSignInErrorMessage("state_mismatch"));
      return;
    }

    if (!parsed.ok) {
      fail(getPiSignInErrorMessage(parsed.error));
      return;
    }

    void (async () => {
      try {
        const response = await fetch("/api/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessToken: parsed.accessToken,
            ...(referral ? { referral } : {}),
          }),
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            error?: string;
          } | null;
          setErrorMessage(
            payload?.error || getPiSignInErrorMessage("server_error"),
          );
          return;
        }

        const json: unknown = await response.json().catch(() => null);
        const parsedResponse = signInResponseSchema.safeParse(json);
        if (!parsedResponse.success) {
          setErrorMessage(getPiSignInErrorMessage("server_error"));
          return;
        }

        completeExternalSignIn(parsedResponse.data.sessionToken, {
          id: parsedResponse.data.id,
          username: parsedResponse.data.username,
          isLoggedIn: parsedResponse.data.isLoggedIn,
          isAdmin: parsedResponse.data.isAdmin,
        });
        toast.success("Signed in with Pi");
        router.replace(redirectPath);
      } catch {
        setErrorMessage(getPiSignInErrorMessage("server_error"));
      }
    })();
  }, [completeExternalSignIn, router]);

  if (errorMessage) {
    return (
      <div className="mx-auto w-full max-w-lg border-2 border-[#0b2d23] bg-[#f2efe6] p-6 text-[#0e2b22] sm:p-8">
        <div className="flex items-start gap-3">
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
          />
          <div className="space-y-2">
            <h1 className="depot-display text-3xl font-extrabold text-[#0e2b22]">
              Pi Sign-In Failed
            </h1>
            <p className="text-sm leading-relaxed text-[#3a564c]">
              {errorMessage}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button
            type="button"
            onClick={() => void login({ redirect: "/app" })}
            className={cn(depotPrimaryBtnOnCalicoClass, "w-full sm:w-auto")}
          >
            <DepotButtonLabel>Try Again</DepotButtonLabel>
          </Button>
          <Link
            href="/trees"
            className={cn(
              depotOutlineAdaptiveBtnClass,
              "inline-flex w-full items-center justify-center sm:w-auto",
            )}
          >
            <DepotButtonLabel>
              <span>Explore Live Trees</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </DepotButtonLabel>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex w-full max-w-lg items-center gap-3 border-2 border-[#0b2d23] bg-[#f2efe6] p-6 text-[#0e2b22] sm:p-8"
    >
      <Loader2
        aria-hidden="true"
        className="h-5 w-5 shrink-0 animate-spin text-[#0e3a2e]"
      />
      <div>
        <h1 className="depot-display text-2xl font-extrabold text-[#0e2b22]">
          Completing Pi Sign-In
        </h1>
        <p className="mt-1 text-sm text-[#3a564c]">
          Verifying your Pi Identity and opening MitiMara.
        </p>
      </div>
    </div>
  );
}
