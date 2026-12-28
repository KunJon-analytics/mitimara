import { skipToken, useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import { epochRewardsSchema } from "@/lib/validations/epoch-rewards";

function useEpochRewards() {
  const { accessToken, session } = useCurrentSession();

  const { status, data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ["epoch-rewards", session.id],
    refetchInterval: 1000 * 60,
    queryFn: Boolean(accessToken && session.isLoggedIn)
      ? async () => {
          const response = await fetch("/api/epochs/summary", {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!response.ok) {
            throw new Error("Network response was not ok");
          }
          const json = await response.json();
          const parsed = epochRewardsSchema.safeParse(json);
          if (!parsed.success) {
            throw new Error("Unexpected Reward Epochs response format");
          }
          return parsed.data;
        }
      : skipToken,
  });

  return { status, data, isLoading, refetch, isFetching, error };
}

export default useEpochRewards;
