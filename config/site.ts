import type { SiteConfig } from "@/types/config";

export const siteConfig: Readonly<SiteConfig> = Object.freeze({
  name: "MitiMara",
  description:
    "Join MitiMara, the decentralized platform that rewards tree planting and verification with Pi tokens. Promote sustainability, boost environmental efforts, and earn rewards. 🌳🌱",
  admin: { email: "kunjonng@gmail.com", name: "KunJon" },
  links: {
    twitter: "https://x.com/MitimaraPi",
    github: "https://github.com/KunJon-analytics/mitimara",
    telegram: "https://t.me/mitimara_pi",
  },
});

export const ACTIVE_COUNTRIES = 29;
