"use client";

import { usePathname } from "next/navigation";

export function StagingBannerFrame({
  isStaging,
  label,
}: {
  isStaging: boolean;
  label: string;
}) {
  const pathname = usePathname();
  if (!isStaging) return null;
  if (pathname === "/embed" || pathname?.startsWith("/embed/")) return null;

  return (
    <div
      role="status"
      className="border-b border-warning/30 bg-warning/15 px-4 py-1.5 text-center text-xs font-medium text-foreground"
    >
      {label}
    </div>
  );
}
