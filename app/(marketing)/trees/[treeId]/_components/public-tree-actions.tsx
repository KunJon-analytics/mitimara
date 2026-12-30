"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import LoginModal from "@/components/auth/login-modal";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";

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
        <Button asChild className="min-h-11">
          <Link href={`/app/tree/${treeId}`}>
            <span>Manage in App</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
        {canVerifyStage ? (
          <Button asChild variant="outline" className="min-h-11">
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
      className="min-h-11"
    />
  );
}
