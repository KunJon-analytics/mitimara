import { skipToken, useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import { NearbyTreeReturnType } from "@/lib/validations/tree";

type Params = {
  latitude: number | null;
  longitude: number | null;
};

function useFindNearbyTree({ latitude, longitude }: Params) {
  const { accessToken, session } = useCurrentSession();
  const userFound = latitude !== null && longitude !== null;
  const enabled = Boolean(accessToken && session.isLoggedIn && userFound);

  const { status, data, isLoading } = useQuery({
    queryKey: ["nearby-tree", session.id],
    refetchInterval: 1000 * 60 * 10,
    queryFn: enabled
      ? async () => {
          const response = await fetch(
            `/api/trees/find-nearby?lat=${latitude}&lng=${longitude}`,
            {
              headers: { Authorization: `Bearer ${accessToken}` },
            },
          );
          if (!response.ok) {
            throw new Error("Network response was not ok");
          }
          const json = await response.json();

          return json as NearbyTreeReturnType;
        }
      : skipToken,
  });

  return { status, data, isLoading };
}

export default useFindNearbyTree;
