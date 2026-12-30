"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";

import useCurrentSession from "@/components/providers/session-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  PI_OAUTH_REDIRECT_KEY,
  PI_OAUTH_REFERRAL_KEY,
  PI_OAUTH_STATE_KEY,
  getPiSignInErrorMessage,
  parsePiSignInHash,
  sanitizePostLoginRedirect,
} from "@/lib/auth/pi-sign-in";
import { signInResponseSchema } from "@/lib/validations/session";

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
      <Alert
        variant="destructive"
        className="mx-auto flex w-full max-w-lg flex-col gap-5 p-6 sm:p-8"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-destructive"
          />
          <div className="flex flex-col gap-2">
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Pi sign-in failed
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {errorMessage}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            type="button"
            size="lg"
            onClick={() => void login({ redirect: "/app" })}
            className="w-full sm:w-auto"
          >
            Try again
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="w-full sm:w-auto"
          >
            <Link href="/trees">
              Explore Live Trees
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </Alert>
    );
  }

  return (
    <Card
      role="status"
      aria-live="polite"
      className="mx-auto flex w-full max-w-lg items-center gap-4 p-6 sm:p-8"
    >
      <Loader2
        aria-hidden="true"
        className="size-5 shrink-0 animate-spin text-primary"
      />
      <div className="flex flex-col gap-1">
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
          Completing Pi sign-in
        </h1>
        <p className="text-sm text-muted-foreground">
          Verifying your Pi Identity and opening MitiMara.
        </p>
      </div>
    </Card>
  );
}
