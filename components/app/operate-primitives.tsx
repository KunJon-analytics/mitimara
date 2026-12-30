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
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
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
      <div className="flex min-w-0 flex-col gap-2">
        {backHref ? (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {backLabel ?? "Back"}
          </Link>
        ) : null}
        <h1 className="font-sans text-3xl font-semibold leading-tight tracking-tight text-foreground sm:text-4xl">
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

const STATUS_BADGE_VARIANTS = {
  success: "success",
  warning: "warning",
  destructive: "destructive",
  info: "info",
  neutral: "neutral",
} as const satisfies Record<StatusTone, NonNullable<BadgeProps["variant"]>>;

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
    <Badge
      variant={STATUS_BADGE_VARIANTS[tone]}
      className={cn(
        "gap-1.5 whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0",
        className,
      )}
    >
      {icon}
      {children}
    </Badge>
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
    "flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-4 text-card-foreground transition-colors",
    href &&
      "hover:border-primary/60 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    className,
  );

  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="font-sans text-xs font-semibold tracking-tight text-muted-foreground">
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
      <p className="break-words font-sans text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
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
    <Empty className={className}>
      <EmptyHeader>
        <EmptyMedia variant="icon" aria-hidden="true">
          {icon ?? <Inbox />}
        </EmptyMedia>
        <EmptyTitle as="h2">{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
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
    <Alert
      variant="destructive"
      className={cn(
        "flex flex-col gap-4 rounded-lg p-5 sm:flex-row sm:items-start",
        className,
      )}
    >
      <div
        className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-destructive/35 bg-destructive/10 text-destructive [&_svg]:size-5"
        aria-hidden="true"
      >
        <AlertTriangle />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-sans text-lg font-semibold leading-snug tracking-tight text-foreground">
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
                <RotateCw className="size-4" aria-hidden="true" />
                {retryLabel ?? "Try again"}
              </Button>
            ) : null}
            {action}
          </div>
        ) : null}
      </div>
    </Alert>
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
        "mx-auto flex max-w-lg flex-col items-center gap-4 rounded-xl border border-border bg-card p-6 text-center text-card-foreground sm:p-8",
        className,
      )}
    >
      <div
        className="flex size-12 items-center justify-center rounded-lg border border-border bg-muted text-primary [&_svg]:size-5"
        aria-hidden="true"
      >
        <LogIn />
      </div>
      <div className="flex flex-col gap-1.5">
        <Heading className="font-sans text-2xl font-semibold leading-tight tracking-tight text-foreground">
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
        className="w-full rounded-md sm:w-auto"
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
        "flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-card-foreground",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="font-sans text-sm font-semibold tracking-tight text-foreground">
          {statusLabel}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {safeCurrent} of {safeMax} Tree Verifications · Verification Quorum{" "}
          {safeQuorum}
        </p>
      </div>
      <div className="relative h-2.5 w-full">
        <div className="flex h-full w-full overflow-hidden rounded-full border border-border bg-muted">
          {Array.from({ length: safeMax }, (_, index) => (
            <span
              key={index}
              aria-hidden="true"
              className={cn(
                "h-full flex-1 border-r border-card last:border-r-0",
                index < safeCurrent ? filledClass : "bg-muted",
              )}
            />
          ))}
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-10 w-1 -translate-x-1/2 rounded-full bg-pi ring-2 ring-card"
          style={{ left: quorumMarkerLeft }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Quorum marker sits at {safeQuorum} of {safeMax} slots.
      </p>
    </div>
  );
}
