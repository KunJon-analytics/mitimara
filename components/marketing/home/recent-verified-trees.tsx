import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";

import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineOnCalicoBtnClass,
} from "@/components/marketing/depot-primitives";
import { getRecentVerifiedTrees } from "@/lib/queries";
import { cn } from "@/lib/utils";

export async function RecentVerifiedTrees() {
  const trees = await getRecentVerifiedTrees(4);

  if (trees.length === 0) {
    return null;
  }

  return (
    <DepotCourse tone="calico" className="py-10 sm:py-14">
      <div className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-calico-ink)] sm:text-5xl">
            Latest Verified Trees
          </h2>
          <p className="mt-2 max-w-[54ch] text-sm text-[var(--depot-calico-muted)] sm:text-base">
            Recent plantings settled through 2-of-3 Verification Quorum. Inspect
            any Tree&apos;s locked GPS record and attached Tree Evidence.
          </p>
        </div>

        <Link
          href="/trees"
          className={cn(
            depotOutlineOnCalicoBtnClass,
            "inline-flex w-full shrink-0 items-center justify-center sm:w-auto",
          )}
        >
          <DepotButtonLabel>
            <span>Explore Trees Map</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </DepotButtonLabel>
        </Link>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {trees.map((tree) => {
          const shortId = tree.id.slice(-6);
          const imageUrl = tree.mediaEvidence[0]?.url;

          return (
            <li
              key={tree.id}
              className="flex flex-col justify-between border border-[#0b2d23]/30 bg-[#f7f4ec] text-[var(--depot-calico-ink)]"
            >
              <div>
                {imageUrl ? (
                  <div className="border-b border-[#0b2d23]/20 bg-[#e7e2d4]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl}
                      alt={`Verified Tree #${shortId} planted by @${tree.planter.username}`}
                      className="aspect-[16/10] w-full object-cover"
                      loading="lazy"
                    />
                  </div>
                ) : null}
                <div className="space-y-2 p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="depot-display text-xl font-bold text-[var(--depot-calico-ink)] tabular-nums">
                      Tree #{shortId}
                    </h3>
                    <span className="depot-label text-xs font-bold text-[var(--depot-green)] tabular-nums">
                      {tree._count.verifications} verified
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[var(--depot-calico-muted)]">
                    @{tree.planter.username} ·{" "}
                    <span className="tabular-nums">
                      {new Date(tree.createdAt).toLocaleDateString()}
                    </span>
                  </p>
                  <p className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-[var(--depot-calico-muted)]">
                    <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {tree.latitude.toFixed(3)}, {tree.longitude.toFixed(3)}
                  </p>
                </div>
              </div>

              <div className="border-t border-dashed border-[#0e3a2e]/20 px-4 py-3">
                <Link
                  href={`/trees/${tree.id}`}
                  className="depot-label inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-green)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-green)]"
                >
                  <span>Inspect Proof</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </DepotCourse>
  );
}
