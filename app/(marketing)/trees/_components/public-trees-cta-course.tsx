"use client";

import Link from "next/link";
import { ArrowRight, Coins, TreeDeciduous, Trees } from "lucide-react";

import { OPEN_MARA_EVENT } from "@/components/chat/events";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  STARTER_POINTS,
  adoptionConfig,
  epochEconomyConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";

export function PublicTreesCtaCourse() {
  const treeRange = `${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi`;
  const hexRange = `${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi`;

  const openMara = () => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(OPEN_MARA_EVENT));
  };

  return (
    <section className="bg-secondary/40">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Take part on Pi Mainnet
        </h2>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          <Card className="flex flex-col gap-4 p-6">
            <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
              <Trees className="size-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
              Plant or verify nearby
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
              Start with {STARTER_POINTS} free operational points. Plant a tree
              and check nearby trees within {treeLogicConfig.maxVerifierDistance}{" "}
              km from within {verificationV2Config.maxPhysicalVerifyMeters} m
              with a fresh photo to earn Pi shares every{" "}
              {epochEconomyConfig.epochDurationDays}-day cycle.
            </p>
            <div className="mt-auto flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
              <Button asChild variant="default" className="min-h-11">
                <Link href="/app/plant-tree">Plant a Tree</Link>
              </Button>
              <Link
                href="/app/verify-tree"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Check nearby trees
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </Card>

          <Card className="flex flex-col gap-4 p-6">
            <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
              <TreeDeciduous className="size-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
              Adopt a tree or cell
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
              Back a tree&apos;s survival checks for {treeRange} or guard a
              neighborhood cell on the Living Grid for {hexRange}. Add a
              dedication up to {adoptionConfig.maxDedicationLength} characters
              and earn the First Guardian or Hex Pi Guardian badge.
            </p>
            <div className="mt-auto flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
              <Button asChild variant="pi" className="min-h-11">
                <Link href="/donate#adopt">Adopt a Tree</Link>
              </Button>
              <Link
                href="/trees?view=map&mode=adopt-hex"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Guard a neighborhood cell
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </Card>

          <Card className="flex flex-col gap-4 p-6">
            <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
              <Coins className="size-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
              Fund open Pi pools
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Donate Pi to open 70/5/5/20 pools or sponsor a local tree drive
              with staged survival payouts.
            </p>
            <div className="mt-auto flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
              <Button asChild variant="outline" className="min-h-11">
                <Link href="/donate">Fund Trees With Pi</Link>
              </Button>
              <Link
                href="/revenue-pots"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Inspect Open Pi Pools
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-sm font-medium text-foreground">
            Not sure where to start?
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            onClick={openMara}
          >
            Ask Mara
          </Button>
        </div>
      </div>
    </section>
  );
}
