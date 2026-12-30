import Link from "next/link";
import { ArrowRight, Coins, MapPin, Trees } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  STARTER_POINTS,
  epochEconomyConfig,
  treeLogicConfig,
  verificationV2Config,
} from "@/config/rules";

export function PublicTreesCtaCourse() {
  return (
    <section className="bg-secondary/40">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Take part on Pi Mainnet
        </h2>

        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          <Card className="flex flex-col gap-4 p-6">
            <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
              <Trees className="size-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
              Plant where you live
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Start with {STARTER_POINTS} free operational points. Pin a real
              tree, snap a live photo, and earn Pi shares across planting, 90-day,
              and 1-year survival checks.
            </p>
            <div className="mt-auto pt-2">
              <Button asChild variant="default" className="min-h-11">
                <Link href="/app/plant-tree">Plant a Tree</Link>
              </Button>
            </div>
          </Card>

          <Card className="flex flex-col gap-4 p-6">
            <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
              <MapPin className="size-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
              Verify nearby trees
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              No land needed. Inspect trees within{" "}
              {treeLogicConfig.maxVerifierDistance} km from within{" "}
              {verificationV2Config.maxPhysicalVerifyMeters} m with a fresh photo
              and earn Pi on every {epochEconomyConfig.epochDurationDays}-day
              cycle.
            </p>
            <div className="mt-auto pt-2">
              <Button asChild variant="default" className="min-h-11">
                <Link href="/app/verify-tree">Check Nearby Trees</Link>
              </Button>
            </div>
          </Card>

          <Card className="flex flex-col gap-4 p-6">
            <div className="flex size-10 items-center justify-center rounded-lg border border-border bg-secondary text-primary">
              <Coins className="size-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif text-xl font-semibold tracking-tight text-foreground">
              Fund real growth
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Donate Pi to open 70/5/5/20 pools or sponsor a local tree drive with
              staged survival payouts.
            </p>
            <div className="mt-auto flex flex-col gap-3 pt-2">
              <Button asChild variant="pi" className="min-h-11">
                <Link href="/donate">Fund Trees With Pi</Link>
              </Button>
              <Link
                href="/revenue-pots"
                className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <span>Inspect Open Pi Pools</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}
