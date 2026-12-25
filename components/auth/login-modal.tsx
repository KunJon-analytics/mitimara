"use client";

import { LogIn } from "lucide-react";
import { ReactNode } from "react";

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

  const renderedText =
    props.size === "icon" ? <LogIn /> : buttonText ?? "Get Started";

  const onClick = async () => {
    await login({ redirect, referral });
  };

  if (session.isLoggedIn) {
    return null;
  }

  return (
    <Credenza>
      <CredenzaTrigger asChild>
        <Button className={cn("rounded-full", className)} {...props}>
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
          nearby plantings within 2 km, and earn Ecosystem Points.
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
