import {
  getStagingBannerLabel,
  isStagingRuntime,
} from "@/lib/seo/environment";

export function StagingBanner() {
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
