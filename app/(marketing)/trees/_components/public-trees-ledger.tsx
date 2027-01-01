"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import type { TreeMapItemWithDistance } from "@/lib/queries/types";
import { formatPublicTreesLedgerCopy } from "@/lib/trees/public-trees-query";
import { PublicTreesLedgerCard } from "./public-trees-ledger-card";

const LEDGER_PAGE_SIZE = 18;

type PublicTreesLedgerProps = {
  trees: TreeMapItemWithDistance[];
  interactive: boolean;
  totalCount?: number;
  hasActiveFilters?: boolean;
  totalMatching?: number | null;
};

export function PublicTreesLedger({
  trees,
  interactive,
  totalCount,
  hasActiveFilters = false,
  totalMatching = null,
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
    <section className="border-b border-border bg-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Recorded trees
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground tabular-nums">
              {ledgerTrees.length > 0
                ? formatPublicTreesLedgerCopy({
                    shownCount: ledgerTrees.length,
                    loadedCount: trees.length,
                    totalMatching,
                    totalCount: totalCount ?? null,
                    hasActiveFilters,
                  })
                : "No trees match the active filters."}
            </p>
          </div>
          <Link
            href="/revenue-pots"
            className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <span>Open Pi Pools</span>
            <ArrowRight className="size-4" aria-hidden="true" />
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
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() =>
                    setLedgerPage({
                      trees,
                      count: visibleLedgerCount + LEDGER_PAGE_SIZE,
                    })
                  }
                >
                  Show more trees ({remainingLedgerCount} more)
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle as="h2">No trees match these filters</EmptyTitle>
              <EmptyDescription>
                Reset filters above or{" "}
                <Link href="/trees">view all trees</Link>.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </section>
  );
}
