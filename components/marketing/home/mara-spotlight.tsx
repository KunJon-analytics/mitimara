"use client";

import Link from "next/link";
import { ArrowRight, Bot, Compass } from "lucide-react";

import { OPEN_MARA_EVENT } from "@/components/chat/events";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  operationalPointsConfig,
  subscriptionConfig,
  TREE_RECOMMENDATION_COST,
} from "@/config/rules";

export default function MaraSpotlight() {
  const handleAskMara = () => {
    window.dispatchEvent(new Event(OPEN_MARA_EVENT));
  };

  return (
    <section
      aria-label="Mara help and tree recommendations"
      className="border-b border-border bg-background"
    >
      <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-10 sm:px-6 sm:py-14 md:grid-cols-2 lg:px-8">
        <Card className="flex flex-col gap-4 p-6">
          <div className="flex items-start gap-3">
            <Bot
              aria-hidden="true"
              className="mt-1 size-5 shrink-0 text-primary"
            />
            <div className="flex flex-col gap-1.5">
              <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                Ask Mara AI
              </h2>
              <p className="max-w-[48ch] text-sm leading-relaxed text-muted-foreground">
                Ask how planting, nearby checks, adoption, or Pi payments work
                in plain English. Mara answers in any browser, with no sign-in
                needed.
              </p>
            </div>
          </div>

          <div className="mt-auto flex flex-col gap-3 pt-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={handleAskMara}
            >
              Ask Mara
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
            <Link
              href="/docs"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Read the full Docs
            </Link>
          </div>
        </Card>

        <Card className="flex flex-col gap-4 p-6">
          <div className="flex items-start gap-3">
            <Compass
              aria-hidden="true"
              className="mt-1 size-5 shrink-0 text-primary"
            />
            <div className="flex flex-col gap-1.5">
              <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                AI Tree Recommender
              </h2>
              <p className="max-w-[48ch] text-sm leading-relaxed text-muted-foreground">
                Share your planting spot and local climate for a tree species
                suggestion with a plain-English reason. Each request costs{" "}
                {TREE_RECOMMENDATION_COST} operational points, and a one-time{" "}
                {subscriptionConfig.fee} Pi Supporter payment includes{" "}
                {operationalPointsConfig.supporterFreeAiRecs} free
                recommendations.
              </p>
            </div>
          </div>

          <div className="mt-auto pt-2">
            <Button asChild variant="outline">
              <Link href="/app/my-recommendations">
                Open Tree Recommendations
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </Card>
      </div>
    </section>
  );
}
