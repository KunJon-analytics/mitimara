import { skipToken, useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";

type Params = {
  treeId: string;
};

function useTreeCode({ treeId }: Params) {
  const { accessToken, session } = useCurrentSession();
  const enabled = Boolean(accessToken && session.isLoggedIn);

  const { status, data, isLoading } = useQuery({
    queryKey: ["tree-code", { accessToken, treeId }],
    refetchInterval: 1000 * 60 * 10,
    queryFn: enabled
      ? async () => {
          const response = await fetch(`/api/trees/${treeId}/code`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!response.ok) {
            throw new Error("Network response was not ok");
          }
          const json = await response.json();

          return json as {
            code: string;
          } | null;
        }
      : skipToken,
  });

  return { status, data, isLoading };
}

export default useTreeCode;
