import { useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import type { CompletedTreeRecommendation } from "@/lib/queries/types";

export type RecommendedTreeDetail = Omit<
  CompletedTreeRecommendation,
  "userId"
>;

export type RecommendationLoadError = Error & { status?: number };

export function useRecommendedTreeDetail(id: string) {
  const { accessToken, session } = useCurrentSession();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["recommended-tree-detail", id, session.id],
    enabled: Boolean(accessToken && session.isLoggedIn),
    retry: false,
    queryFn: async () => {
      const response = await fetch(
        `/api/recommended-tree/${encodeURIComponent(id)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!response.ok) {
        const loadError = new Error(
          response.status === 404
            ? "Recommendation not found"
            : "Unable to load recommendation",
        ) as RecommendationLoadError;
        loadError.status = response.status;
        throw loadError;
      }
      return (await response.json()) as RecommendedTreeDetail;
    },
  });

  return { data, isLoading, error, refetch };
}

export default useRecommendedTreeDetail;
