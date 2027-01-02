"use client";

import { usePathname } from "next/navigation";

import {
  getStagingBannerLabel,
  isStagingRuntime,
} from "@/lib/seo/environment";

export function StagingBanner() {
  const pathname = usePathname();
  if (pathname === "/embed" || pathname.startsWith("/embed/")) return null;
  if (!isStagingRuntime()) return null;

  return (
    <div
      role="status"
      className="border-b border-warning/30 bg-warning/15 px-4 py-1.5 text-center text-xs font-medium text-foreground"
    >
      {getStagingBannerLabel()}
    </div>
  );
}
