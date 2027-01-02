"use client";

import useCurrentSession from "@/components/providers/session-provider";
import useMyGroves from "@/hooks/queries/use-my-groves";

export type GroveLinkTarget = {
  id: string;
  slug: string;
  isPublic: boolean;
};

export function useGroveHref(
  grove: GroveLinkTarget | null | undefined,
): string | null {
  const { session } = useCurrentSession();
  const { groves } = useMyGroves();

  if (!grove) return null;

  const isSponsorOrAdmin =
    session.isLoggedIn &&
    (session.isAdmin || groves.some((item) => item.id === grove.id));

  if (isSponsorOrAdmin) {
    return `/app/groves/${grove.slug}`;
  }

  return grove.isPublic ? `/groves/${grove.slug}` : null;
}
