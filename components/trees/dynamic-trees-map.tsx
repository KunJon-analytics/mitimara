"use client";

import dynamic from "next/dynamic";
import { Map as MapIcon } from "lucide-react";

export function TreesMapSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="relative flex h-full min-h-[260px] w-full flex-col items-center justify-center gap-3 overflow-hidden border border-border bg-card text-muted-foreground"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex flex-col justify-evenly gap-6 p-6 opacity-70"
      >
        <div className="h-px w-full bg-border" />
        <div className="mx-auto h-px w-4/5 bg-border" />
        <div className="h-px w-full bg-border" />
        <div className="mx-auto h-px w-3/5 bg-border" />
      </div>
      <span className="relative inline-flex size-10 items-center justify-center rounded-full border border-border bg-muted">
        <MapIcon className="size-4 text-muted-foreground" aria-hidden="true" />
      </span>
      <span className="relative text-xs font-medium">
        Loading Living Grid map…
      </span>
    </div>
  );
}

const DynamicTreesMap = dynamic(
  () => import("./trees-map").then((mod) => mod.TreesMap),
  {
    ssr: false,
    loading: () => <TreesMapSkeleton />,
  },
);

export { DynamicTreesMap };
