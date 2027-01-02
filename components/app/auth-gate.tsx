"use client";

import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";

import { AuthGateCard } from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Skeleton } from "@/components/ui/skeleton";
import type { SessionData } from "@/lib/validations/session";
import { cn } from "@/lib/utils";

export type AuthGateProps = {
  title?: string;
  description?: string;
  redirect?: string;
  referral?: string;
  requireAdmin?: boolean;
  adminTitle?: string;
  adminDescription?: string;
  loadingFallback?: ReactNode;
  headingAs?: "h1" | "h2";
  className?: string;
  unauthenticatedFallback?: ReactNode;
  children:
    | ReactNode
    | ((ctx: { session: SessionData; accessToken: string }) => ReactNode);
};

function DefaultAuthGateSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn(
        "flex flex-col gap-4 rounded-xl border border-border bg-card p-5",
        className,
      )}
    >
      <Skeleton className="h-5 w-48 rounded-md" />
      <Skeleton className="h-4 w-full max-w-md rounded-md" />
      <Skeleton className="h-24 w-full rounded-md" />
    </div>
  );
}

export function AuthGate({
  title = "Sign in to continue",
  description = "Sign in with Pi to unlock this page.",
  redirect,
  referral,
  requireAdmin = false,
  adminTitle = "Admin access required",
  adminDescription = "You are not authorized to view this page. Only an Admin can access this content.",
  loadingFallback,
  headingAs = "h2",
  className,
  unauthenticatedFallback,
  children,
}: AuthGateProps) {
  const { session, accessToken, isPending } = useCurrentSession();
  const Heading = headingAs;

  if (isPending) {
    return (
      <>
        {loadingFallback ?? <DefaultAuthGateSkeleton className={className} />}
      </>
    );
  }

  if (!session.isLoggedIn) {
    if (unauthenticatedFallback !== undefined) {
      return <>{unauthenticatedFallback}</>;
    }
    return (
      <AuthGateCard
        title={title}
        description={description}
        redirect={redirect}
        referral={referral}
        headingAs={headingAs}
        className={className}
      />
    );
  }

  if (requireAdmin && !session.isAdmin) {
    return (
      <section
        role="status"
        className={cn(
          "mx-auto flex max-w-lg flex-col items-center gap-4 rounded-xl border border-border bg-card p-6 text-center text-card-foreground sm:p-8",
          className,
        )}
      >
        <div
          className="flex size-12 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground [&_svg]:size-5"
          aria-hidden="true"
        >
          <ShieldAlert />
        </div>
        <div className="flex flex-col gap-1.5">
          <Heading className="font-sans text-2xl font-semibold leading-tight tracking-tight text-foreground">
            {adminTitle}
          </Heading>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {adminDescription}
          </p>
        </div>
      </section>
    );
  }

  return (
    <>
      {typeof children === "function"
        ? children({ session, accessToken })
        : children}
    </>
  );
}

export default AuthGate;
