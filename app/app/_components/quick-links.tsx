import Link from "next/link";
import {
  ArrowRight,
  CheckSquare,
  Coins,
  HeartHandshake,
  Map,
  Sparkles,
  Target,
  TreePine,
  Trees,
  Users,
} from "lucide-react";

import {
  epochEconomyConfig,
  epochShareWeights,
  operationalPointsConfig,
  trustTierConfig,
  verificationV2Config,
} from "@/config/rules";

const WORKSPACE_LINKS = [
  { href: "/app/trees", label: "Trees Map", icon: Map },
  { href: "/app/my-trees", label: "My Trees", icon: TreePine },
  { href: "/app/local-bounty", label: "Local Bounties", icon: Target },
  { href: "/app/rewards", label: "Rewards", icon: Coins },
  {
    href: "/app/my-recommendations",
    label: "Tree Recommendations",
    icon: Sparkles,
  },
  { href: "/app/referrals", label: "Referrals", icon: Users },
  { href: "/app/groves", label: "Sponsor Groves", icon: Trees },
  { href: "/donate#adopt", label: "Adopt a Tree or Hex", icon: HeartHandshake },
] as const;

export default function QuickLinks() {
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <section aria-labelledby="field-actions-heading" className="flex flex-col gap-3">
        <h2
          id="field-actions-heading"
          className="font-sans text-xl font-semibold leading-none tracking-[-0.015em] text-foreground"
        >
          Field actions
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            href="/app/plant-tree"
            className="group flex flex-col gap-3 rounded-xl border border-border bg-card p-5 text-card-foreground transition-colors hover:border-primary/60 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-primary [&_svg]:size-5"
                  aria-hidden="true"
                >
                  <Trees />
                </span>
                <span className="font-sans text-2xl font-semibold leading-none tracking-[-0.015em]">
                  Plant a Tree
                </span>
              </div>
              <ArrowRight
                className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Set aside{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {trustTierConfig.baseStakes.PLANTING} operational points
              </span>{" "}
              (your trust level can change this). When neighbors confirm your
              tree, you get the points back,{" "}
              <span className="font-semibold tabular-nums text-foreground">
                +{operationalPointsConfig.plantingRefill} points
              </span>
              , and{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {epochShareWeights.planting} planting shares
              </span>{" "}
              for the {epochEconomyConfig.epochDurationDays}-day payout cycle.
            </p>
          </Link>

          <Link
            href="/app/verify-tree"
            className="group flex flex-col gap-3 rounded-xl border border-border bg-card p-5 text-card-foreground transition-colors hover:border-primary/60 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-primary [&_svg]:size-5"
                  aria-hidden="true"
                >
                  <CheckSquare />
                </span>
                <span className="font-sans text-2xl font-semibold leading-none tracking-[-0.015em]">
                  Verify a Tree
                </span>
              </div>
              <ArrowRight
                className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Set aside{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {trustTierConfig.baseStakes.LOCAL_VERIFY} operational points
              </span>{" "}
              (your trust level can change this). Walk within{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {verificationV2Config.maxPhysicalVerifyMeters} m
              </span>{" "}
              of the tree and take a fresh photo. When your check agrees with
              other neighbors, you get the points back,{" "}
              <span className="font-semibold tabular-nums text-foreground">
                +{operationalPointsConfig.verifyRefill} point
              </span>
              , and{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {epochShareWeights.localVerifyPlanting} check shares (
                {epochShareWeights.localVerifySurvival} on survival checks)
              </span>{" "}
              for the {epochEconomyConfig.epochDurationDays}-day payout cycle.
            </p>
          </Link>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Want the exact rules? Read{" "}
          <Link
            href="/docs/verification-and-survival"
            className="font-medium text-foreground underline underline-offset-2"
          >
            Verification and survival
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="workspace-links-heading" className="flex flex-col gap-3">
        <h2
          id="workspace-links-heading"
          className="font-sans text-xl font-semibold leading-none tracking-[-0.015em] text-foreground"
        >
          Workspace
        </h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {WORKSPACE_LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium text-card-foreground transition-colors hover:border-primary/60 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Icon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate">{link.label}</span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
