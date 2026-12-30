"use client";

import dynamic from "next/dynamic";
import { Map as MapIcon } from "lucide-react";

const DynamicTreesMap = dynamic(
  () => import("./trees-map").then((mod) => mod.TreesMap),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="flex h-full min-h-[260px] w-full flex-col items-center justify-center gap-2 bg-card text-sm text-muted-foreground"
      >
        <MapIcon className="h-5 w-5 motion-safe:animate-pulse" aria-hidden="true" />
        <span>Loading live map…</span>
      </div>
    ),
  },
);

export { DynamicTreesMap };
