"use client";

import { skipToken, useQuery } from "@tanstack/react-query";

import useCurrentSession from "@/components/providers/session-provider";
import {
  verificationMissionsResponseSchema,
  type VerificationMissionsResponse,
} from "@/lib/validations/missions";

export const VERIFICATION_MISSIONS_QUERY_KEY = [
  "verification-missions",
] as const;

export type UseVerificationMissionsInput = {
  latitude: number | null;
  longitude: number | null;
  enabled?: boolean;
};

export function useVerificationMissions({
  latitude,
  longitude,
  enabled = true,
}: UseVerificationMissionsInput) {
  const { accessToken, session } = useCurrentSession();
  const hasCoordinates =
    latitude !== null &&
    longitude !== null &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude);
  const canFetch = Boolean(
    enabled && accessToken && session.isLoggedIn && hasCoordinates,
  );

  const query = useQuery<VerificationMissionsResponse>({
    queryKey: [
      ...VERIFICATION_MISSIONS_QUERY_KEY,
      session.id,
      latitude,
      longitude,
      enabled,
    ],
    staleTime: 30_000,
    queryFn: canFetch
      ? async () => {
          const params = new URLSearchParams({
            lat: String(latitude),
            lng: String(longitude),
          });
          const response = await fetch(
            `/api/me/missions?${params.toString()}`,
            {
              headers: { Authorization: `Bearer ${accessToken}` },
            },
          );
          if (!response.ok) {
            throw new Error("Network response was not ok");
          }
          const json: unknown = await response.json();
          const parsed = verificationMissionsResponseSchema.safeParse(json);
          if (!parsed.success) {
            throw new Error("Unexpected verification missions response format");
          }
          return parsed.data;
        }
      : skipToken,
  });

  return {
    ...query,
    missions: query.data?.missions ?? [],
    eligible: query.data?.eligible ?? true,
    totalPendingTrees: query.data?.totalPendingTrees ?? 0,
    restrictionReason: query.data?.restrictionReason ?? null,
  };
}

export default useVerificationMissions;
