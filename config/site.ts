import type { SiteConfig } from "@/types/config";

export const siteConfig: Readonly<SiteConfig> = Object.freeze({
  name: "MitiMara",
  description:
    "MitiMara is a decentralized tree-planting and peer-verification platform on Pi Mainnet. Plant geotagged trees, verify nearby plantings within 2 km, and earn Pi rewards backed by open Revenue Pots.",
  admin: { email: "kunjonng@gmail.com", name: "KunJon" },
  links: {
    twitter: "https://x.com/MitimaraPi",
    github: "https://github.com/KunJon-analytics/mitimara",
    telegram: "https://t.me/mitimara_pi",
  },
});

export const ACTIVE_COUNTRIES = 29;
