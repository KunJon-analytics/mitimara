import { skipToken, useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import { UnverifiedTrees } from "@/lib/validations/tree";

function useMyTrees() {
  const { accessToken, session } = useCurrentSession();

  const { status, data, isLoading } = useQuery({
    queryKey: ["my-trees", session.id],
    refetchInterval: 1000 * 60 * 10,
    queryFn: Boolean(accessToken && session.isLoggedIn)
      ? async () => {
          const response = await fetch("/api/trees", {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!response.ok) {
            throw new Error("Network response was not ok");
          }
          const json = await response.json();

          return json as UnverifiedTrees;
        }
      : skipToken,
  });

  return { status, data, isLoading };
}

export default useMyTrees;
