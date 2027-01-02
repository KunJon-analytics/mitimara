import {
  getStagingBannerLabel,
  isStagingRuntime,
} from "@/lib/seo/environment";

import { StagingBannerFrame } from "./staging-banner-frame";

export function StagingBanner() {
  return (
    <StagingBannerFrame
      isStaging={isStagingRuntime()}
      label={getStagingBannerLabel()}
    />
  );
}
