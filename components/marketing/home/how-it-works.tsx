"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Coins,
  MapPin,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { StalledQuorumStrip } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  adoptionConfig,
  CUTOFF_VERIFICATIONS,
  epochEconomyConfig,
  groveConfig,
  operationalPointsConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";

type StageValue = "01" | "02" | "03" | "04";

type Stage = {
  value: StageValue;
  label: string;
  summary: string;
  detail: string;
  icon: LucideIcon;
};

const releasePct = Math.round(epochEconomyConfig.potReleaseFraction * 100);
const treePotPct = Math.round(adoptionConfig.treePotFraction * 100);
const treeEscrowPct = Math.round(adoptionConfig.treeEscrowFraction * 100);

const stages: Stage[] = [
  {
    value: "01",
    label: "Plant",
    summary: `${treeLogicConfig.minPlanterPoints} points stake · Up to ${treeLogicConfig.maxNoOfTreeEvidences} live photos`,
    detail: `Plant a real tree, lock its spot on the map, and add up to ${treeLogicConfig.maxNoOfTreeEvidences} live photos showing the tree and its short code. When neighbors confirm the planting, your ${treeLogicConfig.minPlanterPoints}-point stake comes back plus ${operationalPointsConfig.plantingRefill} more points.`,
    icon: MapPin,
  },
  {
    value: "02",
    label: "Neighbor Check",
    summary: `Two fresh-photo checks within ${verificationV2Config.maxPhysicalVerifyMeters} m`,
    detail: `People within ${treeLogicConfig.maxVerifierDistance} km see the tree on the map and walk over to take a fresh photo from within ${verificationV2Config.maxPhysicalVerifyMeters} m. Checking costs ${treeLogicConfig.minVerifierPoints} points. ${CUTOFF_VERIFICATIONS} matching checks confirm the tree. After ${verificationV2Config.localVerificationWindowDays} days without them, trusted community reviewers step in.`,
    icon: ShieldCheck,
  },
  {
    value: "03",
    label: "Survival Check-Ins",
    summary: "90-day and one-year check-ins",
    detail:
      "Return to your confirmed tree at 90 days and at one year with fresh photos so long-term survival counts toward your reward share. Trees planted inside a local tree drive earn from that drive's own pool as each survival stage opens.",
    icon: Check,
  },
  {
    value: "04",
    label: "Earn Pi",
    summary: `${epochEconomyConfig.epochDurationDays}-day payouts · Claim in Pi Browser`,
    detail: `Each ${epochEconomyConfig.epochDurationDays}-day cycle releases up to ${releasePct}% of each active pool to confirmed planting and checking work. Payouts have fair caps and stay claimable for ${epochEconomyConfig.claimExpiryDays} days. Local tree drives pay from their own pool as each survival stage opens.`,
    icon: Coins,
  },
];

export default function HowItWorks() {
  const [active, setActive] = React.useState<StageValue>("02");
  const activeIndex = stages.findIndex((stage) => stage.value === active);
  const currentIndex = activeIndex >= 0 ? activeIndex : 0;

  const handleAdvance = () => {
    const next = stages[(currentIndex + 1) % stages.length] ?? stages[0];
    setActive(next.value);
  };

  return (
    <section id="how-it-works" className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2">
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              How a tree earns Pi
            </h2>
            <p className="max-w-[56ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
              Four simple stages from planting to Pi payout. A tree waits at step
              two until two neighbors confirm it, or trusted community reviewers
              step in after {verificationV2Config.localVerificationWindowDays}{" "}
              days.
            </p>
          </div>

          <Button
            type="button"
            onClick={handleAdvance}
            className="w-full shrink-0 sm:w-auto"
          >
            Next step
            <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <Tabs
          value={active}
          onValueChange={(value) => setActive(value as StageValue)}
        >
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-4">
            {stages.map((stage) => (
              <TabsTrigger
                key={stage.value}
                value={stage.value}
                className="min-h-11 justify-start gap-2 px-3 py-2 text-left"
              >
                <span className="font-serif text-base font-semibold tabular-nums sm:text-lg">
                  {stage.value}
                </span>
                <span className="text-xs font-medium sm:text-sm">
                  {stage.label}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>

          {stages.map((stage) => {
            const Icon = stage.icon;
            return (
              <TabsContent
                key={stage.value}
                value={stage.value}
                forceMount
                className="mt-3 data-[state=inactive]:hidden"
              >
                <Card className="flex flex-col gap-5 p-5 sm:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 flex-col gap-1">
                      <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                        {stage.value} · {stage.label}
                      </h3>
                      <p className="text-sm font-medium text-muted-foreground tabular-nums">
                        {stage.summary}
                      </p>
                    </div>
                    <Icon
                      aria-hidden="true"
                      className="size-6 shrink-0 text-primary"
                    />
                  </div>

                  {stage.value === "02" ? (
                    <StalledQuorumStrip
                      currentCount={1}
                      quorumCount={CUTOFF_VERIFICATIONS}
                      maxCount={3}
                      statusLabel="Waiting on a nearby check"
                    />
                  ) : null}

                  <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
                    {stage.detail}
                  </p>
                </Card>
              </TabsContent>
            );
          })}
        </Tabs>

        <div className="mt-8">
          <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
            Adopt a tree, guard a hex, or sponsor a Grove
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Card className="flex flex-col gap-2 p-4">
              <h4 className="text-sm font-semibold text-foreground">
                Adopt a Tree
              </h4>
              <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                Back an existing tree&apos;s survival checks with{" "}
                {adoptionConfig.treeMinPi}–{adoptionConfig.treeMaxPi} Pi.{" "}
                {treePotPct}% goes to open pools and {treeEscrowPct}% backs the
                planter&apos;s survival bonus. The earliest supporter earns
                First Guardian, with a dedication of up to{" "}
                {adoptionConfig.maxDedicationLength} characters.
              </p>
              <Link
                href="/donate#adopt"
                className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Adopt a Tree
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Card>
            <Card className="flex flex-col gap-2 p-4">
              <h4 className="text-sm font-semibold text-foreground">
                Guard a Hex on the Living Grid
              </h4>
              <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                {adoptionConfig.hexMinPi}–{adoptionConfig.hexMaxPi} Pi guards
                one neighborhood cell on the Living Grid. 100% funds open pools,
                and active guardians earn the Hex Guardian badge.
              </p>
              <Link
                href="/trees?view=map&mode=adopt-hex"
                className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Guard a Hex
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Card>
            <Card className="flex flex-col gap-2 p-4">
              <h4 className="text-sm font-semibold text-foreground">
                Sponsor a Grove
              </h4>
              <p className="text-xs leading-relaxed text-muted-foreground tabular-nums">
                Group local tree drives under one persistent public page, with a
                Verified Impact Widget and audit pack. Requires Trust Score ≥{" "}
                {groveConfig.minCreatorTrustScore} or Admin, with no Pi creation
                fee.
              </p>
              <Link
                href="/groves"
                className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Explore Sponsor Groves
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Card>
          </div>
        </div>

        <div className="mt-6 border-t border-border pt-4">
          <Link
            href="/docs"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Want the exact rules and payout math? Read the full Docs
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
