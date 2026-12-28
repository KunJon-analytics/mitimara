"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Inbox,
  LogIn,
  RotateCw,
} from "lucide-react";

import LoginModal from "@/components/auth/login-modal";
import { Button } from "@/components/ui/button";
import type { StatusTone } from "@/lib/app/status-mappers";
import { cn } from "@/lib/utils";

type PageHeaderProps = {
  title: string;
  description?: ReactNode;
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
  className?: string;
};

export function PageHeader({
  title,
  description,
  backHref,
  backLabel,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-2">
        {backHref ? (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {backLabel ?? "Back"}
          </Link>
        ) : null}
        <h1 className="font-display text-3xl font-extrabold uppercase leading-none tracking-[-0.015em] text-foreground sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}

const STATUS_BADGE_TONES: Record<StatusTone, string> = {
  success: "border-transparent bg-success text-success-foreground",
  warning: "border-transparent bg-warning text-warning-foreground",
  destructive: "border-transparent bg-destructive text-destructive-foreground",
  info: "border-transparent bg-info text-info-foreground",
  neutral: "border-border bg-muted text-muted-foreground",
};

type StatusBadgeProps = {
  tone: StatusTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
};

export function StatusBadge({
  tone,
  icon,
  children,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-1 text-xs font-semibold leading-none [&_svg]:size-3.5 [&_svg]:shrink-0",
        STATUS_BADGE_TONES[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

export type MetricAccent = "default" | "primary" | StatusTone;

const METRIC_ICON_ACCENTS: Record<MetricAccent, string> = {
  default: "text-primary",
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
  info: "text-info",
  neutral: "text-muted-foreground",
};

type MetricTileProps = {
  label: string;
  value: ReactNode;
  sublabel?: ReactNode;
  href?: string;
  icon?: ReactNode;
  accent?: MetricAccent;
  className?: string;
};

export function MetricTile({
  label,
  value,
  sublabel,
  href,
  icon,
  accent = "default",
  className,
}: MetricTileProps) {
  const classes = cn(
    "flex h-full flex-col gap-2 rounded-sm border border-border bg-card p-4 text-card-foreground transition-colors",
    href &&
      "hover:border-primary/60 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    className,
  );

  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
          {label}
        </p>
        {icon ? (
          <span
            className={cn("shrink-0 [&_svg]:size-4", METRIC_ICON_ACCENTS[accent])}
            aria-hidden="true"
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p className="break-words font-display text-3xl font-extrabold leading-none tracking-[-0.015em] text-foreground tabular-nums">
        {value}
      </p>
      {sublabel ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {sublabel}
        </p>
      ) : null}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }

  return <div className={classes}>{content}</div>;
}

type EmptyStateProps = {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-sm border border-dashed border-border bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <div
        className="flex h-12 w-12 items-center justify-center rounded-sm border border-border bg-muted text-muted-foreground [&_svg]:size-5"
        aria-hidden="true"
      >
        {icon ?? <Inbox />}
      </div>
      <div className="space-y-1.5">
        <h2 className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
          {title}
        </h2>
        <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

type ErrorStateCardProps = {
  title?: string;
  description: string;
  onRetry?: () => void;
  retryLabel?: string;
  action?: ReactNode;
  className?: string;
};

export function ErrorStateCard({
  title = "Unable to load this section",
  description,
  onRetry,
  retryLabel,
  action,
  className,
}: ErrorStateCardProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-4 rounded-sm border border-destructive/40 bg-card p-5 text-card-foreground sm:flex-row sm:items-start",
        className,
      )}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-destructive/40 bg-destructive/10 text-destructive [&_svg]:size-5"
        aria-hidden="true"
      >
        <AlertTriangle />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
            {title}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>
        {onRetry || action ? (
          <div className="flex flex-wrap items-center gap-2">
            {onRetry ? (
              <Button type="button" variant="outline" onClick={onRetry}>
                <RotateCw className="h-4 w-4" aria-hidden="true" />
                {retryLabel ?? "Try again"}
              </Button>
            ) : null}
            {action}
          </div>
        ) : null}
      </div>
    </div>
  );
}

type AuthGateCardProps = {
  title?: string;
  description: string;
  redirect?: string;
  referral?: string;
  className?: string;
  headingAs?: "h1" | "h2";
};

export function AuthGateCard({
  title = "Sign in to continue",
  description,
  redirect,
  referral,
  className,
  headingAs = "h2",
}: AuthGateCardProps) {
  const Heading = headingAs;

  return (
    <section
      className={cn(
        "mx-auto flex max-w-lg flex-col items-center gap-4 rounded-sm border border-border bg-card p-6 text-center text-card-foreground sm:p-8",
        className,
      )}
    >
      <div
        className="flex h-12 w-12 items-center justify-center rounded-sm border border-border bg-muted text-primary [&_svg]:size-5"
        aria-hidden="true"
      >
        <LogIn />
      </div>
      <div className="space-y-1.5">
        <Heading className="font-display text-2xl font-extrabold uppercase leading-none tracking-[-0.015em] text-foreground">
          {title}
        </Heading>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      <LoginModal
        redirect={redirect}
        referral={referral}
        buttonText="Sign in with Pi Browser"
        className="w-full rounded-sm sm:w-auto"
      />
    </section>
  );
}

type StalledQuorumStripProps = {
  currentCount: number;
  quorumCount: number;
  maxCount: number;
  statusLabel: string;
  isAuthentic?: boolean;
  className?: string;
};

export function StalledQuorumStrip({
  currentCount,
  quorumCount,
  maxCount,
  statusLabel,
  isAuthentic,
  className,
}: StalledQuorumStripProps) {
  const safeMax = Math.max(1, Math.trunc(maxCount) || 0);
  const safeCurrent = Math.min(
    safeMax,
    Math.max(0, Math.trunc(currentCount) || 0),
  );
  const safeQuorum = Math.min(
    safeMax,
    Math.max(0, Math.trunc(quorumCount) || 0),
  );
  const quorumMarkerLeft = `${(safeQuorum / safeMax) * 100}%`;
  const filledClass =
    isAuthentic === true
      ? "bg-success"
      : isAuthentic === false
        ? "bg-destructive"
        : "bg-info";

  return (
    <div
      role="group"
      aria-label={`${statusLabel}: ${safeCurrent} of ${safeMax} Tree Verifications, Verification Quorum ${safeQuorum}`}
      className={cn(
        "space-y-2 rounded-sm border border-border bg-card p-4 text-card-foreground",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="font-display text-sm font-bold uppercase leading-none tracking-[-0.015em] text-foreground">
          {statusLabel}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {safeCurrent} of {safeMax} Tree Verifications · Verification Quorum{" "}
          {safeQuorum}
        </p>
      </div>
      <div className="relative h-3 w-full">
        <div className="flex h-full w-full overflow-hidden rounded-sm border border-border bg-muted">
          {Array.from({ length: safeMax }, (_, index) => (
            <span
              key={index}
              aria-hidden="true"
              className={cn(
                "h-full flex-1 border-r border-border last:border-r-0",
                index < safeCurrent ? filledClass : "bg-muted",
              )}
            />
          ))}
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-10 w-1 -translate-x-1/2 rounded-none bg-[var(--depot-yellow)] outline outline-1 -outline-offset-1 outline-[var(--depot-green-deep)]"
          style={{ left: quorumMarkerLeft }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Quorum marker sits at {safeQuorum} of {safeMax} slots.
      </p>
    </div>
  );
}
