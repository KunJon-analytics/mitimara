"use client";

import dynamic from "next/dynamic";

function MapSkeleton() {
  return (
    <div
      className="h-full w-full min-h-[260px] animate-pulse bg-muted/40"
      aria-busy="true"
    />
  );
}

export const DynamicTreeMap = dynamic(() => import("./tree-map"), {
  ssr: false,
  loading: () => <MapSkeleton />,
});

export const DynamicMapWithRadius = dynamic(
  () => import("./map-with-radius").then((mod) => mod.MapWithRadius),
  {
    ssr: false,
    loading: () => <MapSkeleton />,
  },
);

export const DynamicBountyTerritorySelector = dynamic(
  () =>
    import("./bounty-territory-selector").then(
      (mod) => mod.BountyTerritorySelector,
    ),
  {
    ssr: false,
    loading: () => <MapSkeleton />,
  },
);
