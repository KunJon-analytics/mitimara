"use client";

import Link from "next/link";
import { TreePine } from "lucide-react";

import { EmptyState } from "@/components/app/operate-primitives";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto w-full max-w-xl py-8">
      <EmptyState
        icon={<TreePine />}
        title="Tree Not Found"
        description="This Tree may have been archived or the link is no longer valid. Check My Trees or explore the Trees Map."
        action={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
            <Button asChild className="min-h-11 w-full sm:w-auto">
              <Link href="/app/my-trees">My Trees</Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
            >
              <Link href="/app/trees">Trees Map</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
