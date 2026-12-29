"use client";

import Link from "next/link";
import { Plus } from "lucide-react";

import { PageHeader } from "@/components/app/operate-primitives";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";

type CreatorBountiesHeaderProps = {
  creatorId: string;
};

export function CreatorBountiesHeader({
  creatorId,
}: CreatorBountiesHeaderProps) {
  const { session } = useCurrentSession();
  const isOwner = session.isLoggedIn && session.id === creatorId;

  return (
    <PageHeader
      title={isOwner ? "My Local Bounties" : "Creator Local Bounties"}
      description={
        isOwner
          ? "Local Bounties you created. Drafts stay private until the Pi deposit activates them."
          : "Public Local Bounties created by this User."
      }
      actions={
        <Button asChild className="min-h-11">
          <Link href="/app/local-bounty/create">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Local Bounty
          </Link>
        </Button>
      }
    />
  );
}
