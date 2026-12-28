import type { SiteConfig } from "@/types/config";

export const ACTIVE_COUNTRIES = 29;

export const siteConfig: Readonly<SiteConfig> = Object.freeze({
  name: "MitiMara",
  description: `MitiMara is a community-verified tree planting app live on Pi Mainnet across ${ACTIVE_COUNTRIES} countries. Plant a tree on your phone, check nearby trees with a fresh photo, or fund real growth with Pi through open pools.`,
  admin: { email: "kunjonng@gmail.com", name: "KunJon" },
  links: {
    twitter: "https://x.com/MitimaraPi",
    github: "https://github.com/KunJon-analytics/mitimara",
    telegram: "https://t.me/mitimara_pi",
  },
});
