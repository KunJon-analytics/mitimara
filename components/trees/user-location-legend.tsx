"use client";

import { useMapSearchParams } from "@/hooks/use-map-search-params";

export function UserLocationLegend() {
  const { searchParams } = useMapSearchParams();

  const hasLocation =
    searchParams.latitude !== null && searchParams.longitude !== null;

  if (!hasLocation) {
    return null;
  }

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        aria-hidden="true"
        className="h-2.5 w-2.5 shrink-0 rounded-full bg-pi"
      />
      Your Location
    </span>
  );
}

export default UserLocationLegend;
