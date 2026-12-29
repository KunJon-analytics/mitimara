"use client";

import dynamic from "next/dynamic";

const DynamicTreesMap = dynamic(
  () => import("./trees-map").then((mod) => mod.TreesMap),
  {
    ssr: false,
    loading: () => (
      <div
        className="h-full w-full min-h-[260px] animate-pulse bg-muted/40"
        aria-busy="true"
      />
    ),
  },
);

export { DynamicTreesMap };
