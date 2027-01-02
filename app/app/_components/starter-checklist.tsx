"use client";

import Link from "next/link";
import { CheckCircle2, Circle, X } from "lucide-react";

import { InfoPopover } from "@/components/app/info-surface";
import {
  useDismissStarterChecklist,
  useMarkOnboardingExplored,
  useUpdateOnboardingIntent,
} from "@/hooks/queries/use-onboarding";
import { isActiveSupporter } from "@/lib/app/status-mappers";
import { buildStarterChecklist } from "@/lib/onboarding/state";
import { cn } from "@/lib/utils";
import type { ProfileData } from "@/lib/validations/profile";

type StarterChecklistProps = {
  profile: NonNullable<ProfileData>;
  compact?: boolean;
};

export default function StarterChecklist({
  profile,
  compact = false,
}: StarterChecklistProps) {
  const markExplored = useMarkOnboardingExplored();
  const dismissChecklist = useDismissStarterChecklist();
  const updateRoleRouter = useUpdateOnboardingIntent();

  const checklist = buildStarterChecklist({
    plantedTreesCount: profile._count.plantedTrees,
    treeVerificationsCount: profile._count.treeVerifications,
    milestoneVerificationsCount: profile.milestoneVerificationsCount,
    treeRecommendationsCount: profile.treeRecommendations.length,
    createdBountiesCount: profile.createdBountiesCount,
    claimedPayoutsCount: profile.claimedPayoutsCount,
    isActiveSupporter: isActiveSupporter(profile.supporterUntil),
    onboardingState: profile.onboardingState,
    starterChecklistDismissedAt: profile.starterChecklistDismissedAt,
    activeTreeAdoptionsCount: profile.activeTreeAdoptionsCount,
    activeHexAdoptionsCount: profile.activeHexAdoptionsCount,
    sponsoredGrovesCount: profile.sponsoredGrovesCount,
  });

  const completedLabel = `${checklist.completedCount} of ${checklist.totalCount} completed`;
  const canReopenRoleRouter =
    Boolean(profile.onboardingState.roleRouterDismissedAt) &&
    !profile.onboardingState.role;

  return (
    <section
      aria-labelledby="starter-checklist-heading"
      className={cn(
        "flex flex-col rounded-xl border border-border bg-card text-card-foreground",
        compact ? "gap-3 p-4" : "gap-4 p-5",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2
            id="starter-checklist-heading"
            className={cn(
              "font-sans font-semibold leading-tight tracking-[-0.015em] text-foreground",
              compact ? "text-lg" : "text-xl",
            )}
          >
            Your first steps
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
            {completedLabel}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {canReopenRoleRouter ? (
            <button
              type="button"
              disabled={updateRoleRouter.isPending}
              onClick={() => updateRoleRouter.mutate("reopen_role_router")}
              className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-medium text-primary underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
            >
              Choose a path
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Dismiss starter checklist"
            disabled={dismissChecklist.isPending}
            onClick={() => dismissChecklist.mutate()}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Starter checklist progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={checklist.percent}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${checklist.percent}%` }}
        />
      </div>

      <ol className="flex flex-col divide-y divide-border">
        {checklist.steps.map((step) => (
          <li
            key={step.id}
            className={cn(
              "flex items-start justify-between gap-3",
              compact ? "py-2.5 first:pt-0 last:pb-0" : "py-3 first:pt-0 last:pb-0",
            )}
          >
            <div className="flex min-w-0 items-start gap-3">
              {step.completed ? (
                <CheckCircle2
                  className="mt-0.5 size-4 shrink-0 text-success"
                  aria-hidden="true"
                />
              ) : (
                <Circle
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "text-sm leading-relaxed",
                      step.completed
                        ? "text-muted-foreground"
                        : "font-medium text-foreground",
                    )}
                  >
                    {step.label}
                  </span>
                  {step.hint ? (
                    <InfoPopover
                      label={`More about: ${step.label}`}
                      title={step.label}
                      align="start"
                    >
                      <p>{step.hint}</p>
                    </InfoPopover>
                  ) : null}
                </div>
              </div>
            </div>
            {step.href ? (
              <Link
                href={step.href}
                onClick={() => {
                  if (step.id === "explore_or_mara" && !step.completed) {
                    markExplored.mutate();
                  }
                }}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center self-center rounded-md px-1 text-xs font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                  step.completed
                    ? "text-muted-foreground"
                    : "text-primary",
                )}
              >
                {step.ctaLabel}
              </Link>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
