"use client";

import Link from "next/link";
import { useEffect } from "react";

import { ErrorStateCard } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";

export default function PublicGroveError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] w-full flex-col bg-background px-4 py-10 text-foreground sm:px-6 sm:py-16 lg:px-8">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">
            Sponsor Grove
          </p>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Unable to load this Grove
          </h1>
          <p className="max-w-[58ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
            A temporary database or network issue interrupted this public Grove
            page. Your Grove data is safe.
          </p>
        </div>

        <ErrorStateCard
          title="We could not load this Grove right now"
          description="Try again in a moment. If the problem continues, return to the Sponsor Groves directory and open the Grove from there."
          retryLabel="Try again"
          onRetry={() => reset()}
          action={
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/groves">Back to Sponsor Groves</Link>
            </Button>
          }
        />
      </div>
    </main>
  );
}
