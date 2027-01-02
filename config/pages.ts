import type { ValidIcon } from "@/components/common/icons";
import { siteConfig } from "./site";

export type Page = {
  title: string;
  subtitle?: string;
  description: string;
  href: string;
  icon: ValidIcon;
  disabled?: boolean;
  segment: string;
  children?: Page[];
};

export const marketingCompanyPagesConfig = [
  {
    href: "/about",
    title: "About",
    description: "How MitiMara started and what we stand for.",
    segment: "about",
    icon: "book",
  },
  {
    href: "/roadmap",
    title: "Roadmap",
    description: `See what ${siteConfig.name} has live on Pi Mainnet and what comes next.`,
    segment: "roadmap",
    icon: "route",
  },
  {
    href: "/#how-it-works",
    title: "How It Works",
    description: "Plant a tree, check a nearby tree, or fund local growth.",
    segment: "",
    icon: "cog",
  },
  {
    href: "/#faq",
    title: "FAQ",
    description: "Plain answers to common questions.",
    segment: "FAQ",
    icon: "puzzle",
  },
] as const satisfies Page[];
