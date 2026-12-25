"use client";

import React from "react";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";

import useCurrentSession from "@/components/providers/session-provider";
import { LoadingAnimation } from "@/components/common/loading-animation";
import LoginModal from "@/components/auth/login-modal";
import { Button } from "@/components/ui/button";

type LinkCardButtonProps = {
  redirect: string;
  referral?: string;
  label: string;
};

const LinkCardButton = ({
  redirect,
  referral,
  label,
}: LinkCardButtonProps) => {
  const { session, isPending, status } = useCurrentSession();
  const router = useRouter();

  if (isPending) {
    return (
      <Button disabled className="min-h-11 w-full">
        <LoadingAnimation />
        <span>Loading...</span>
      </Button>
    );
  }

  if (!session.isLoggedIn || status === "error") {
    return (
      <LoginModal
        redirect={redirect}
        referral={referral}
        buttonText={label}
        className="min-h-11 w-full"
      />
    );
  }

  return (
    <Button
      className="min-h-11 w-full"
      onClick={() => router.push(redirect)}
    >
      {label}
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
};

export default LinkCardButton;
