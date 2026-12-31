import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getSiteStats } from "@/lib/queries";
import NearestTreesButton from "@/app/app/(geo-needed)/verify-tree/_components/nearest-trees-button";
import { LoginButton } from "../layout/login-button";

export async function Hero() {
  const { activeCountries } = await getSiteStats();
  const countryLabel =
    activeCountries > 0
      ? `${activeCountries} ${activeCountries === 1 ? "country" : "countries"}`
      : null;

  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
        <h1 className="max-w-[20ch] font-serif text-[clamp(2.5rem,7vw,4.5rem)] font-semibold leading-[1.06] tracking-[-0.025em] text-foreground [text-wrap:balance]">
          Plant trees. Verify nearby.{" "}
          <br className="hidden sm:inline" />
          <span className="italic text-pi">Fund real growth.</span>
        </h1>

        <p className="max-w-[56ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
          Log a real tree on your phone, check a nearby tree with a fresh photo,
          or fund local growth with Pi. MitiMara is live on Pi Mainnet{" "}
          {countryLabel
            ? `across ${countryLabel}, with every tree and open pool visible to anyone.`
            : "across communities worldwide, with every tree and open pool visible to anyone."}
        </p>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
          <Suspense
            fallback={
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href="/app">Open in Pi Browser</Link>
              </Button>
            }
          >
            <LoginButton
              id="hero-start-cta"
              size="lg"
              buttonText="Open in Pi Browser"
              loggedInText="Open MitiMara App"
              className="w-full sm:w-auto"
            />
          </Suspense>

          <NearestTreesButton
            buttontext="Explore Live Trees"
            hrefBase="/trees"
            searchParams={{}}
            variant="outline"
            size="lg"
            className="w-full sm:w-auto"
          />

          <Link
            href="/donate"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Fund trees with Pi
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        <p className="inline-flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground tabular-nums">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-success"
          />
          <span>
            Live on Pi Mainnet{countryLabel ? ` · ${countryLabel}` : ""} · Public
            map &amp; open pools
          </span>
        </p>
      </div>
    </section>
  );
}
