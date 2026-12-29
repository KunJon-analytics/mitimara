import { skipToken, useQuery } from "@tanstack/react-query";

import type { BountyHunt } from "@/app/app/(geo-needed)/local-bounty/_components/bounty-hunt-card";
import useCurrentSession from "@/components/providers/session-provider";

export function useMyBountyDrafts(options?: { enabled?: boolean }) {
  const { accessToken, session } = useCurrentSession();
  const enabled = Boolean(
    accessToken &&
      session.isLoggedIn &&
      (options?.enabled ?? true),
  );

  const { data = [], isPending } = useQuery({
    queryKey: ["my-bounty-drafts", session.id],
    queryFn: enabled
      ? async () => {
          const response = await fetch("/api/me/bounty-drafts", {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!response.ok) {
            throw new Error("Failed to load draft Local Bounties");
          }
          return (await response.json()) as BountyHunt[];
        }
      : skipToken,
  });

  return { data, isPending };
}

export default useMyBountyDrafts;
