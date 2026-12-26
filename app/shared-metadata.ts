import type { Metadata } from "next";

import { siteConfig } from "@/config/site";
import { env } from "@/env.mjs";

export const TITLE = siteConfig.name;
export const DEFAULT_HOME_TITLE =
  "MitiMara — Peer-Verified Tree Planting & Pi Rewards on Pi Mainnet";
export const DESCRIPTION = siteConfig.description;

export const defaultMetadata: Metadata = {
  title: {
    template: `%s | ${TITLE}`,
    default: DEFAULT_HOME_TITLE,
  },
  description: DESCRIPTION,
  metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
};

export const twitterMetadata: Metadata["twitter"] = {
  title: DEFAULT_HOME_TITLE,
  description: DESCRIPTION,
  card: "summary_large_image",
  images: ["/api/og"],
};

export const ogMetadata: Metadata["openGraph"] = {
  title: DEFAULT_HOME_TITLE,
  description: DESCRIPTION,
  siteName: TITLE,
  type: "website",
  images: ["/api/og"],
};
