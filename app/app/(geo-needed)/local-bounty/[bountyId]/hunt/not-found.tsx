"use client";

import Link from "next/link";
import { Target } from "lucide-react";

import { EmptyState } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto w-full max-w-xl py-8">
      <EmptyState
        icon={<Target />}
        title="Local Bounty Not Active"
        description="This Local Bounty is not active right now. It may have ended or not yet been activated by its creator."
        action={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
            <Button asChild className="min-h-11 w-full sm:w-auto">
              <Link href="/app/local-bounty/active">Live Now</Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
            >
              <Link href="/app/local-bounty">Local Bounties</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
