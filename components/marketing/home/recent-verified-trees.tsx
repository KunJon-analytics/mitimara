import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getRecentVerifiedTrees } from "@/lib/queries";

export async function RecentVerifiedTrees() {
  const trees = await getRecentVerifiedTrees(4);

  if (trees.length === 0) {
    return null;
  }

  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2">
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Recent confirmed trees
            </h2>
            <p className="max-w-[54ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
              Real plantings confirmed by neighbors with fresh photos. Open any
              tree to see its live photos and pinned location.
            </p>
          </div>

          <Button asChild variant="outline" className="w-full shrink-0 sm:w-auto">
            <Link href="/trees">
              Explore Trees Map
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {trees.map((tree) => {
            const shortId = tree.id.slice(-6);
            const imageUrl = tree.mediaEvidence[0]?.url;

            return (
              <li key={tree.id} className="min-w-0">
                <Card className="flex h-full flex-col overflow-hidden">
                  <Link
                    href={`/trees/${tree.id}`}
                    className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    {imageUrl ? (
                      <div className="border-b border-border bg-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={imageUrl}
                          alt={`Confirmed Tree #${shortId} planted by @${tree.planter.username}`}
                          className="aspect-[16/10] w-full object-cover"
                          loading="lazy"
                        />
                      </div>
                    ) : null}
                    <div className="flex flex-col gap-2 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-serif text-lg font-semibold tracking-tight text-foreground tabular-nums">
                          Tree #{shortId}
                        </h3>
                        <Badge variant="success" className="tabular-nums">
                          {tree._count.verifications} checks
                        </Badge>
                      </div>
                      <p className="text-xs font-medium text-muted-foreground">
                        @{tree.planter.username} ·{" "}
                        <span className="tabular-nums">
                          {new Date(tree.createdAt).toLocaleDateString()}
                        </span>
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
                          <>
                            Area ·{" "}
                            <span className="font-mono tabular-nums">
                              {tree.zoneCode}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </Link>

                  <div className="border-t border-border px-4 py-3">
                    <Link
                      href={`/trees/${tree.id}`}
                      className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      Inspect or adopt
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
