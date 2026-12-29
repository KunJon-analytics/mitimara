import { useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";

export type BountyRewardDetail = {
  id: string;
  userId: string;
  treesPlanted: number;
  treesVerified: number;
  isClaimed: boolean;
  claimedAmount: number | null;
  estimatedAmountPi: number;
  pendingStageTrees: number;
  bounty: {
    id: string;
    title: string;
    startDate: string;
    endDate: string;
    mode: "QUICK_PLANTING" | "SURVIVAL_ESCROW";
    funded: boolean;
  };
};

export function useBountyRewardDetail(rewardId: string) {
  const { accessToken, session } = useCurrentSession();

  const { data, isLoading, error } = useQuery({
    queryKey: ["bounty-reward-detail", rewardId, session.id],
    enabled: Boolean(accessToken && session.isLoggedIn),
    retry: false,
    queryFn: async () => {
      const response = await fetch(
        `/api/rewards/bounty-contest/${encodeURIComponent(rewardId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!response.ok) {
        throw new Error(
          response.status === 404
            ? "Reward not found"
            : "Unable to load reward",
        );
      }
      return (await response.json()) as BountyRewardDetail;
    },
  });

  return { data, isLoading, error };
}

export default useBountyRewardDetail;
