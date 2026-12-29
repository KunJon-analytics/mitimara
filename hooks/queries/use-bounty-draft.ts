import { skipToken, useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import type { BountyHuntDetail } from "@/lib/queries/types";

export function useBountyDraft(bountyId: string) {
  const {
    accessToken,
    session,
    isPending: isSessionPending,
  } = useCurrentSession();
  const canLoadDraft = Boolean(
    !isSessionPending && session.isLoggedIn && accessToken,
  );

  const { data, isPending, isError } = useQuery({
    queryKey: ["bounty-draft", bountyId, session.id],
    retry: false,
    queryFn: canLoadDraft
      ? async () => {
          const response = await fetch(`/api/local-bounty/${bountyId}/draft`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!response.ok) {
            throw new Error("Draft not available");
          }
          return (await response.json()) as BountyHuntDetail;
        }
      : skipToken,
  });

  return { data, isPending, isError };
}

export default useBountyDraft;
