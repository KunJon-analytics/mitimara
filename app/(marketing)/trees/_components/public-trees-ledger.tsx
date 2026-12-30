"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";

import {
  DepotButtonLabel,
  DepotCourse,
  depotOutlineOnGreenBtnClass,
} from "@/components/marketing/depot-primitives";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import { cn } from "@/lib/utils";
import { PublicTreesLedgerCard } from "./public-trees-ledger-card";

const LEDGER_PAGE_SIZE = 18;

type PublicTreesLedgerProps = {
  trees: TreeMapItemWithDistance[];
  interactive: boolean;
};

export function PublicTreesLedger({
  trees,
  interactive,
}: PublicTreesLedgerProps) {
  const [ledgerPage, setLedgerPage] = useState<{
    trees: TreeMapItemWithDistance[];
    count: number;
  }>({ trees, count: LEDGER_PAGE_SIZE });
  const visibleLedgerCount =
    ledgerPage.trees === trees ? ledgerPage.count : LEDGER_PAGE_SIZE;
  const ledgerTrees = trees.slice(0, visibleLedgerCount);
  const remainingLedgerCount = Math.max(0, trees.length - ledgerTrees.length);

  return (
    <DepotCourse tone="green" className="py-10 sm:py-14">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="depot-display text-3xl font-extrabold text-[var(--depot-yellow)] sm:text-4xl">
            Recorded Trees
          </h2>
          <p className="mt-1.5 text-sm text-[var(--depot-on-green-muted)] tabular-nums">
            {ledgerTrees.length > 0
              ? `Showing ${ledgerTrees.length} of ${trees.length} matching trees.`
              : "No trees match the active filters."}
          </p>
        </div>
        <Link
          href="/revenue-pots"
          className="depot-label inline-flex items-center gap-1 text-xs font-bold text-[var(--depot-yellow)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
        >
          <span>Open Pi Pools</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {ledgerTrees.length > 0 ? (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ledgerTrees.map((tree) => (
              <PublicTreesLedgerCard key={tree.id} tree={tree} />
            ))}
          </ul>

          {interactive && remainingLedgerCount > 0 ? (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() =>
                  setLedgerPage({
                    trees,
                    count: visibleLedgerCount + LEDGER_PAGE_SIZE,
                  })
                }
                className={cn(
                  depotOutlineOnGreenBtnClass,
                  "inline-flex items-center justify-center",
                )}
              >
                <DepotButtonLabel>
                  Show More Trees ({remainingLedgerCount} more)
                </DepotButtonLabel>
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <div className="border border-dashed border-[#ffd200]/45 p-8 text-center text-sm text-[var(--depot-on-green-muted)]">
          No trees match these filters. Reset the filters on the map above or{" "}
          <Link
            href="/trees"
            className="font-semibold text-[var(--depot-yellow)] underline underline-offset-4"
          >
            view all trees
          </Link>
          .
        </div>
      )}
    </DepotCourse>
  );
}
