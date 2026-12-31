import type { SiteConfig } from "@/types/config";

export const siteConfig: Readonly<SiteConfig> = Object.freeze({
  name: "MitiMara",
  description:
    "MitiMara is a community-verified tree planting app live on Pi Mainnet. Plant trees where you live, check nearby trees with a photo, or fund local tree growth with Pi.",
  admin: { email: "kunjonng@gmail.com", name: "KunJon" },
  links: {
    twitter: "https://x.com/MitimaraPi",
    github: "https://github.com/KunJon-analytics/mitimara",
    telegram: "https://t.me/mitimara_pi",
  },
});
