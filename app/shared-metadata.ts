import type { Metadata } from "next";

import { siteConfig } from "@/config/site";
import { env } from "@/env.mjs";
import { isStagingRuntime } from "@/lib/seo/environment";

export const TITLE = siteConfig.name;
export const DEFAULT_HOME_TITLE =
  "MitiMara | Plant Trees, Verify Nearby, and Fund Growth With Pi";
export const DESCRIPTION = siteConfig.description;

export const defaultMetadata: Metadata = {
  title: {
    template: `%s | ${TITLE}`,
    default: DEFAULT_HOME_TITLE,
  },
  description: DESCRIPTION,
  metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
  robots: isStagingRuntime()
    ? { index: false, follow: false }
    : { index: true, follow: true },
};

const OG_IMAGE = {
  url: "/api/og",
  width: 1200,
  height: 630,
  alt: DEFAULT_HOME_TITLE,
} as const;

export const twitterMetadata: Metadata["twitter"] = {
  title: DEFAULT_HOME_TITLE,
  description: DESCRIPTION,
  card: "summary_large_image",
  site: "@MitimaraPi",
  creator: "@MitimaraPi",
  images: [OG_IMAGE],
};

export const ogMetadata: Metadata["openGraph"] = {
  title: DEFAULT_HOME_TITLE,
  description: DESCRIPTION,
  siteName: TITLE,
  type: "website",
  images: [OG_IMAGE],
};
