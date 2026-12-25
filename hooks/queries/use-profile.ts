import { skipToken, useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import { defaultProfile, profileSchema } from "@/lib/validations/profile";

function useProfile() {
  const { accessToken, session } = useCurrentSession();

  const { status, data, isLoading, refetch, isFetching, error } = useQuery({
    queryKey: ["profile", session.id],
    refetchInterval: 1000 * 60 * 10,
    queryFn: Boolean(accessToken && session.isLoggedIn)
      ? async () => {
          const response = await fetch("/api/me/profile", {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!response.ok) {
            throw new Error("Network response was not ok");
          }
          const json = await response.json();
          const data = profileSchema.safeParse(json);
          if (!data.success) return defaultProfile;
          return data.data;
        }
      : skipToken,
  });

  return { status, data, isLoading, refetch, isFetching, error };
}

export default useProfile;
