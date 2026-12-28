"use client";

import useCurrentLocation from "@/components/providers/location-provider";
import { RequestTreeRecommendation } from "@/components/trees/request-tree-recommendation";

export function TreeRecommendation() {
  const {
    state: { latitude, longitude },
  } = useCurrentLocation();

  const initialCoordinates =
    latitude !== null && longitude !== null
      ? { latitude, longitude }
      : null;

  return (
    <RequestTreeRecommendation
      buttonLabel="Tree Recommendation"
      buttonVariant="outline"
      buttonSize="sm"
      initialCoordinates={initialCoordinates}
      redirectToRecommendations
    />
  );
}
