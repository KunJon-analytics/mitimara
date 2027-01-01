import { skipToken, useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import type { EligibleBountyOption } from "@/lib/queries/types";

type Params = {
  lat: number | null;
  lng: number | null;
};

type SerializedEligibleBountyOption = Omit<
  EligibleBountyOption,
  "endDate"
> & {
  endDate: string | Date;
};

export function useEligibleBounties({ lat, lng }: Params) {
  const { accessToken, session } = useCurrentSession();
  const hasLocation = lat !== null && lng !== null;
  const enabled = Boolean(accessToken && session.isLoggedIn && hasLocation);

  const { status, data, isLoading, error, refetch } = useQuery({
    queryKey: ["eligible-bounties", session.id, lat, lng],
    queryFn: enabled
      ? async () => {
          const response = await fetch(
            `/api/local-bounties/eligible?lat=${lat}&lng=${lng}`,
            {
              headers: { Authorization: `Bearer ${accessToken}` },
            },
          );
          if (!response.ok) {
            throw new Error("Network response was not ok");
          }
          const json = (await response.json()) as SerializedEligibleBountyOption[];
          return json.map((bounty) => ({
            ...bounty,
            endDate: new Date(bounty.endDate),
          }));
        }
      : skipToken,
  });

  return {
    status,
    data,
    isLoading,
    isError: status === "error",
    error,
    refetch,
  };
}

export default useEligibleBounties;
