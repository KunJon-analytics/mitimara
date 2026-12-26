"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import LoginModal from "@/components/auth/login-modal";
import {
  DepotButtonLabel,
  depotPrimaryBtnOnCalicoClass,
} from "@/components/marketing/depot-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PublicTreeActionsProps = {
  treeId: string;
  canVerifyStage: boolean;
};

export function PublicTreeActions({
  treeId,
  canVerifyStage,
}: PublicTreeActionsProps) {
  const { session } = useCurrentSession();

  if (session.isLoggedIn) {
    return (
      <>
        <Button asChild className={cn(depotPrimaryBtnOnCalicoClass)}>
          <Link href={`/app/tree/${treeId}`}>
            <DepotButtonLabel>
              <span>Manage in App</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </DepotButtonLabel>
          </Link>
        </Button>
        {canVerifyStage ? (
          <Button asChild variant="outline" className="min-h-11 rounded-none border-[1.5px] border-[var(--depot-green)] text-[var(--depot-green)]">
            <Link href="/app/verify-tree">Verify Nearby</Link>
          </Button>
        ) : null}
      </>
    );
  }

  return (
    <LoginModal
      redirect={canVerifyStage ? "/app/verify-tree" : `/app/tree/${treeId}`}
      buttonText={canVerifyStage ? "Sign in to Verify Nearby" : "Sign in with Pi"}
      className={cn(depotPrimaryBtnOnCalicoClass)}
    />
  );
}
