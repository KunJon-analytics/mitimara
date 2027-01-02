"use client";

import Link from "next/link";
import {
  ArrowRight,
  HeartHandshake,
  MapPinCheck,
  Sprout,
} from "lucide-react";

import {
  adoptionConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";
import {
  useSelectOnboardingRole,
  useUpdateOnboardingIntent,
} from "@/hooks/queries/use-onboarding";
import type { OnboardingRole } from "@/lib/onboarding/state";

type RoleOption = {
  role: OnboardingRole;
  href: string;
  title: string;
  description: string;
  icon: typeof Sprout;
  secondaryHref?: string;
  secondaryLabel?: string;
};

const ROLE_OPTIONS: readonly RoleOption[] = [
  {
    role: "PLANTER",
    href: "/app/plant-tree",
    title: "Plant a Tree",
    description:
      "Log a real tree where you live with a live photo and earn Pi as it survives.",
    icon: Sprout,
  },
  {
    role: "VERIFIER",
    href: "/app/verify-tree",
    title: "Verify Nearby",
    description: `No land needed; walk to check nearby trees within ${treeLogicConfig.maxVerifierDistance} km with a fresh photo from within ${verificationV2Config.maxPhysicalVerifyMeters} m.`,
    icon: MapPinCheck,
  },
  {
    role: "SPONSOR",
    href: "/app/trees?view=map&mode=adopt-hex",
    title: "Fund Local Growth",
    description: `Apartment-friendly; adopt a verified tree (${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi) or neighborhood grid cell (${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi), back open 70/5/5/20 Pi pools, or run a Sponsor Grove.`,
    icon: HeartHandshake,
    secondaryHref: "/app/groves",
    secondaryLabel: "Explore Sponsor Groves",
  },
];

export default function OnboardingRoleRouter() {
  const selectRole = useSelectOnboardingRole();
  const updateRoleRouter = useUpdateOnboardingIntent();

  return (
    <section
      aria-labelledby="onboarding-role-router-heading"
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2
            id="onboarding-role-router-heading"
            className="font-sans text-2xl font-semibold leading-tight tracking-[-0.015em] text-foreground"
          >
            Choose how you want to start
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Pick one path to begin. You can try the others any time from the
            workspace.
          </p>
        </div>
        <button
          type="button"
          disabled={updateRoleRouter.isPending}
          onClick={() => updateRoleRouter.mutate("dismiss_role_router")}
          className="min-h-11 shrink-0 rounded-md px-2 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
        >
          Skip for now
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {ROLE_OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <div
              key={option.role}
              className="flex h-full flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/60 hover:bg-muted/40"
            >
              <Link
                href={option.href}
                onClick={() => selectRole.mutate(option.role)}
                className="group flex flex-1 flex-col gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-primary [&_svg]:size-5"
                    aria-hidden="true"
                  >
                    <Icon />
                  </span>
                  <ArrowRight
                    className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="font-sans text-lg font-semibold leading-snug tracking-[-0.015em] text-foreground">
                    {option.title}
                  </span>
                  <span className="text-sm leading-relaxed text-muted-foreground tabular-nums">
                    {option.description}
                  </span>
                </div>
              </Link>
              {option.secondaryHref && option.secondaryLabel ? (
                <Link
                  href={option.secondaryHref}
                  className="mt-3 inline-flex min-h-11 items-center text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                >
                  {option.secondaryLabel}
                </Link>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
