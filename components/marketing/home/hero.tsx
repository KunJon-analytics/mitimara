import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { adoptionConfig, verificationV2Config } from "@/config/rules";
import { getSiteStats } from "@/lib/queries";

export async function Hero() {
  const { activeCountries } = await getSiteStats();
  const countryLabel =
    activeCountries > 0
      ? `${activeCountries} ${activeCountries === 1 ? "country" : "countries"}`
      : null;

  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
        <h1 className="max-w-[22ch] font-serif text-[clamp(2.5rem,7vw,4.5rem)] font-semibold leading-[1.06] tracking-[-0.025em] text-foreground [text-wrap:balance]">
          Real trees, verified by neighbors, funded with{" "}
          <span className="italic text-pi">Pi.</span>
        </h1>

        <p className="max-w-[58ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
          Log a real tree you planted, check a nearby tree within{" "}
          {verificationV2Config.maxPhysicalVerifyMeters} m, or adopt a living tree
          or grove with Pi. Verified Pi accounts confirm real people, while
          fresh photos and staged payouts prove which trees survive.
        </p>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
          <Button asChild size="lg" className="w-full sm:w-auto">
            <Link href="/trees">
              Explore Live Map
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>

          <Button
            asChild
            variant="outline"
            size="lg"
            className="w-full sm:w-auto"
          >
            <Link href="/donate#adopt">
              Adopt a Tree from {adoptionConfig.treeMinPi} Pi
            </Link>
          </Button>
        </div>

        <p className="inline-flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground tabular-nums">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-success"
          />
          <span>
            Live on Pi Mainnet{countryLabel ? ` · ${countryLabel}` : ""} · Public
            map and open Pi pools
          </span>
        </p>
      </div>
    </section>
  );
}
