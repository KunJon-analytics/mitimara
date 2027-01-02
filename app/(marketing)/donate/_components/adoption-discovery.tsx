import Link from "next/link";
import { ArrowRight, Hexagon, MapPin, TreeDeciduous } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { adoptionConfig } from "@/config/rules";
import type { RecentVerifiedTree } from "@/lib/queries/types";

type AdoptionDiscoveryProps = {
  trees?: readonly RecentVerifiedTree[];
};

export function AdoptionDiscovery({ trees = [] }: AdoptionDiscoveryProps) {
  const treeRange = `${adoptionConfig.treeMinPi}–${adoptionConfig.treeMaxPi} Pi`;
  const hexRange = `${adoptionConfig.hexMinPi}–${adoptionConfig.hexMaxPi} Pi`;
  const treePotPct = Math.round(adoptionConfig.treePotFraction * 100);
  const treeEscrowPct = Math.round(adoptionConfig.treeEscrowFraction * 100);

  return (
    <section id="adopt" className="scroll-mt-20 border-b border-border bg-secondary/35">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-6 flex max-w-[62ch] flex-col gap-2">
          <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Back a specific Tree or neighborhood
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Sponsor a verified Tree&apos;s survival checks or guard a
            neighborhood hex on the Living Grid. Both are one-time Pi adoptions
            with public proof and no legal ownership claim.
          </p>
        </div>

        {trees.length > 0 ? (
          <div className="mb-8 flex flex-col gap-4">
            <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
              Ready to adopt right now
            </h3>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {trees.slice(0, 4).map((tree) => {
                const shortId = tree.id.slice(-6);
                const imageUrl = tree.mediaEvidence[0]?.url;

                return (
                  <li key={tree.id} className="min-w-0">
                    <Card className="flex h-full flex-col overflow-hidden">
                      {imageUrl ? (
                        <div className="border-b border-border bg-muted">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={imageUrl}
                            alt={`Verified Tree #${shortId} planted by @${tree.planter.username}`}
                            className="aspect-[16/10] w-full object-cover"
                            loading="lazy"
                          />
                        </div>
                      ) : null}
                      <div className="flex flex-1 flex-col gap-2 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-serif text-lg font-semibold tracking-tight text-foreground tabular-nums">
                            Tree #{shortId}
                          </h4>
                          <Badge variant="success">
                            {tree.verificationBadge ?? "Verified"}
                          </Badge>
                        </div>
                        <p className="text-xs font-medium text-muted-foreground">
                          @{tree.planter.username}
                        </p>
                        <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <MapPin
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          {tree.isPublicExactPin ? (
                            <span className="font-mono tabular-nums">
                              {tree.latitude.toFixed(3)},{" "}
                              {tree.longitude.toFixed(3)}
                            </span>
                          ) : (
                            <span className="font-mono tabular-nums">
                              {tree.zoneCode}
                            </span>
                          )}
                        </p>
                        <Link
                          href={`/trees/${tree.id}`}
                          className="mt-auto inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        >
                          <span className="tabular-nums">
                            Adopt from {adoptionConfig.treeMinPi} Pi
                          </span>
                          <ArrowRight
                            className="size-4"
                            aria-hidden="true"
                          />
                        </Link>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <Card className="flex flex-col justify-between gap-5 p-5 sm:p-6">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2.5">
                <TreeDeciduous
                  className="size-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  Adopt a Verified Tree
                </h3>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
                {treeRange} one-time. {treePotPct}% funds MitiMara&apos;s open
                70/5/5/20 Revenue Pots, and {treeEscrowPct}% backs the
                planter&apos;s survival bonus across remaining checks.
              </p>
              <ul className="flex flex-col gap-1.5 text-xs leading-relaxed text-muted-foreground">
                <li>
                  The earliest active supporter is tagged as First Guardian on
                  the public Tree page, with a{" "}
                  {adoptionConfig.maxDedicationLength}-character dedication.
                </li>
                <li>
                  Stewardship sponsorship backs survival check-ins and public
                  tree care. It does not confer legal land or tree ownership.
                </li>
              </ul>
            </div>
            <Button
              asChild
              variant="pi"
              size="lg"
              className="min-h-11 w-full sm:w-auto sm:self-start"
            >
              <Link href="/trees?stage=confirmed_planting">
                <span className="tabular-nums">
                  Browse verified trees ({treeRange})
                </span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </Card>

          <Card className="flex flex-col justify-between gap-5 p-5 sm:p-6">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2.5">
                <Hexagon
                  className="size-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <h3 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  Adopt a Neighborhood Hex
                </h3>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground tabular-nums">
                {hexRange} one-time. 100% funds MitiMara&apos;s open 70/5/5/20
                Revenue Pots and awards a persistent Hex Pi Guardian badge on
                that neighborhood cell.
              </p>
              <ul className="flex flex-col gap-1.5 text-xs leading-relaxed text-muted-foreground">
                <li>
                  Open the Living Grid on the Trees map and zoom to
                  neighborhood resolution to pick a cell.
                </li>
                <li>
                  Supports real planters, verifiers, and policing worldwide.
                </li>
              </ul>
            </div>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="min-h-11 w-full sm:w-auto sm:self-start"
            >
              <Link href="/trees?view=map&mode=adopt-hex">
                <span className="tabular-nums">
                  Pick a neighborhood cell ({hexRange})
                </span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </Card>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
          Want to coordinate multiple Local Bounty rounds under one verifiable
          ledger?{" "}
          <Link
            href="/groves"
            className="font-medium text-foreground underline underline-offset-4"
          >
            Explore Sponsor Groves
          </Link>{" "}
          for a persistent public page with a Verified Impact Widget and audit
          pack.
        </p>
      </div>
    </section>
  );
}
