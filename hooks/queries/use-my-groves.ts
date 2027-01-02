import { skipToken, useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import type { GroveSummary } from "@/lib/groves/types";

export type MyGrovesResponse = {
  groves: GroveSummary[];
  trustScore: number;
  canCreate: boolean;
};

export function useMyGroves() {
  const { accessToken, session } = useCurrentSession();
  const enabled = Boolean(accessToken && session.isLoggedIn);

  const query = useQuery<MyGrovesResponse>({
    queryKey: ["my-groves"],
    queryFn: enabled
      ? async () => {
          const response = await fetch("/api/me/groves", {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!response.ok) {
            throw new Error("Failed to load Groves");
          }
          return (await response.json()) as MyGrovesResponse;
        }
      : skipToken,
  });

  return {
    groves: query.data?.groves ?? [],
    isLoading: query.isLoading,
    isPending: query.isPending,
    error: query.error,
    refetch: query.refetch,
  };
}

export default useMyGroves;
