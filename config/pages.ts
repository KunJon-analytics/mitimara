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

export const marketingPagesConfig = [
  {
    href: "/about",
    description: `Find out about ${siteConfig.name}`,
    title: "Company",
    segment: "",
    icon: "library",
    children: marketingCompanyPagesConfig,
  },
  {
    href: "/donate",
    title: "Donate",
    description: "Fund real tree growth with Pi.",
    segment: "",
    icon: "donate",
  },
  {
    href: "/revenue-pots",
    title: "Pots",
    description: "See live balances in the open Pi pools.",
    segment: "",
    icon: "donate",
  },
  {
    href: "/blog",
    title: "Guides",
    description: `Plain-English guides from ${siteConfig.name}.`,
    segment: "blog",
    icon: "book",
  },
  {
    href: "/docs",
    title: "Docs",
    description: "Exact rules and payout math for anyone who wants the fine print.",
    segment: "docs",
    icon: "library",
  },
  {
    href: "/app/trees",
    title: "Trees",
    description: "View our network of trees.",
    segment: "trees",
    icon: "trees",
  },
] satisfies Page[];
