"use client";

import Link from "next/link";
import { Copy, LogIn } from "lucide-react";
import { ReactNode } from "react";
import { toast } from "sonner";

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
import { cn } from "@/lib/utils";
import { siteConfig } from "@/config/site";
import { treeLogicConfig } from "@/config/rules";
import { LoginParams } from "@/lib/validations/session";
import useCurrentSession from "../providers/session-provider";
import { Button, ButtonProps } from "../ui/button";
import { LoadingAnimation } from "../common/loading-animation";

type LoginModalProps = ButtonProps & LoginParams & { buttonText?: ReactNode };

const LoginModal = ({
  className,
  redirect,
  referral,
  buttonText,
  ...props
}: LoginModalProps) => {
  const { isPending, isPiBrowser, canUsePiSignIn, login, session } =
    useCurrentSession();
  const iconOnly = props.size === "icon";
  const { "aria-label": ariaLabel, ...buttonProps } = props;

  const renderedText = iconOnly ? (
    <LogIn aria-hidden="true" />
  ) : (
    buttonText ?? "Sign in with Pi"
  );

  const onCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("URL copied — paste it into Pi Browser");
    } catch {
      toast.error("Copy this page URL from your address bar for Pi Browser.");
    }
  };

  const onClick = async () => {
    await login({ redirect, referral });
  };

  if (session.isLoggedIn) {
    return null;
  }

  return (
    <Credenza>
      <CredenzaTrigger asChild>
        <Button
          {...buttonProps}
          className={cn("rounded-lg", className)}
          aria-label={iconOnly ? ariaLabel ?? "Sign in with Pi" : ariaLabel}
        >
          <span className="inline-flex items-center justify-center gap-2">
            {renderedText}
          </span>
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Sign in with Pi</CredenzaTitle>
          <CredenzaDescription>
            {isPiBrowser
              ? `Authenticate through Pi Browser to access ${siteConfig.name}.`
              : canUsePiSignIn
                ? `Approve sign-in inside Pi Browser or via QR code to continue on ${siteConfig.name}.`
                : `Open ${siteConfig.name} inside Pi Browser to sign in and transact with Pi.`}
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody className="flex flex-col gap-3 text-sm leading-relaxed">
          {isPiBrowser ? (
            <p>
              Sign in with your Pi Browser wallet to plant geotagged Trees,
              verify Trees within {treeLogicConfig.maxVerifierDistance} km, and
              earn Ecosystem Points.
            </p>
          ) : canUsePiSignIn ? (
            <>
              <p>
                Pi Sign-In verifies your Pi username and wallet address in this
                browser without leaving your session.
              </p>
              <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                On-chain Pi Payments (donations, subscriptions, and Local
                Bounties) still require opening {siteConfig.name} inside Pi
                Browser.
              </p>
            </>
          ) : (
            <ol className="flex list-decimal flex-col gap-1.5 pl-5">
              <li>Copy the {siteConfig.name} link below.</li>
              <li>Open Pi Browser on your phone and paste the link to sign in.</li>
            </ol>
          )}
        </CredenzaBody>
        <CredenzaFooter className="flex-wrap gap-2">
          {isPiBrowser ? (
            <Button onClick={onClick} disabled={isPending}>
              {isPending ? <LoadingAnimation /> : "Continue with Pi Browser"}
            </Button>
          ) : canUsePiSignIn ? (
            <Button onClick={onClick} disabled={isPending}>
              {isPending ? <LoadingAnimation /> : "Continue with Pi Sign-In"}
            </Button>
          ) : (
            <Button type="button" onClick={onCopyUrl}>
              <Copy className="size-4" aria-hidden="true" />
              Copy MitiMara URL
            </Button>
          )}
          {!isPiBrowser ? (
            <CredenzaClose asChild>
              <Button variant="outline" asChild>
                <Link href="/trees">Explore Live Trees</Link>
              </Button>
            </CredenzaClose>
          ) : null}
          <CredenzaClose asChild>
            <Button variant="outline">Cancel</Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
};

export default LoginModal;
