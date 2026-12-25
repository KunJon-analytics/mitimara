"use client";

import { LogIn } from "lucide-react";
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
  const { isPending, login, session } = useCurrentSession();
  const iconOnly = props.size === "icon";
  const { "aria-label": ariaLabel, ...buttonProps } = props;

  const renderedText = iconOnly ? (
    <LogIn aria-hidden="true" />
  ) : (
    buttonText ?? "Sign in with Pi Browser"
  );

  const onClick = async () => {
    if (typeof window === "undefined" || !window.Pi) {
      toast.error(
        "Open MitiMara inside Pi Browser to sign in with your Pi wallet.",
      );
      return;
    }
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
          className={cn("rounded-sm", className)}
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
            Authenticate through Pi Browser to access {siteConfig.name}.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody>
          Sign in with your Pi Browser wallet to plant geotagged Trees, verify
          Trees within {treeLogicConfig.maxVerifierDistance} km, and earn
          Ecosystem Points.
        </CredenzaBody>
        <CredenzaFooter>
          <Button onClick={onClick} disabled={isPending}>
            {isPending ? <LoadingAnimation /> : "Continue with Pi Browser"}
          </Button>
          <CredenzaClose asChild>
            <Button variant={"outline"}>Cancel</Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
};

export default LoginModal;
