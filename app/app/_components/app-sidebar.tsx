"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  CheckSquare,
  Coins,
  Globe,
  Heart,
  Home,
  Map,
  Palette,
  Send,
  Sparkles,
  Target,
  TreePine,
  Trees,
  Users,
  type LucideIcon,
} from "lucide-react";

import {
  isAppNavItemActive,
  SIDEBAR_ACTIVITY_ITEMS,
  SIDEBAR_FIELD_ITEMS,
  type AppNavIcon,
  type AppNavItem,
} from "@/lib/app/nav";
import { cn } from "@/lib/utils";

const NAV_ICONS: Record<AppNavIcon, LucideIcon> = {
  home: Home,
  trees: Map,
  plant: Trees,
  verify: CheckSquare,
  bounty: Target,
  "my-trees": TreePine,
  rewards: Coins,
  recommendations: Sparkles,
  referrals: Users,
  appearance: Palette,
};

const QUIET_LINKS = [
  {
    href: "/docs",
    label: "Docs",
    icon: BookOpen,
    external: false,
  },
  {
    href: "/donate#one-time-impact",
    label: "Donate Pi",
    icon: Heart,
    external: false,
  },
  {
    href: "/",
    label: "Public Site",
    icon: Globe,
    external: false,
  },
  {
    href: "/telegram",
    label: "Telegram",
    icon: Send,
    external: true,
  },
] as const;

function SidebarGroup({
  label,
  items,
  pathname,
}: {
  label: string;
  items: readonly AppNavItem[];
  pathname: string;
}) {
  return (
    <div className="space-y-1.5">
      <p className="px-2.5 font-display text-xs font-bold uppercase tracking-[0.08em] text-foreground/70 dark:text-[var(--depot-on-green-muted)]">
        {label}
      </p>
      <ul className="space-y-1">
        {items.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const active = isAppNavItemActive(pathname, item.href);

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-2.5 rounded-sm border px-2.5 py-2 text-sm font-medium leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  active
                    ? "border-primary/40 bg-card font-semibold text-foreground dark:border-[var(--depot-yellow)]/50 dark:bg-[var(--depot-green-raised)] dark:text-[var(--depot-yellow)]"
                    : "border-transparent text-foreground/75 hover:bg-muted hover:text-foreground dark:text-[var(--depot-on-green-muted)] dark:hover:bg-[var(--depot-green-raised)]/60 dark:hover:text-[var(--depot-on-green)]",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function AppSidebar() {
  const pathname = usePathname();

  return (
    <aside
      aria-label="Workspace sidebar"
      className="sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 flex-col justify-between overflow-y-auto border-r border-border bg-secondary/70 p-4 dark:bg-[var(--depot-green-deep)] lg:flex lg:w-60"
    >
      <nav aria-label="Workspace navigation" className="space-y-6">
        <SidebarGroup
          label="Field Actions"
          items={SIDEBAR_FIELD_ITEMS}
          pathname={pathname}
        />
        <SidebarGroup
          label="Your Activity"
          items={SIDEBAR_ACTIVITY_ITEMS}
          pathname={pathname}
        />
      </nav>
      <div className="mt-6 border-t border-border pt-3">
        <ul className="space-y-0.5">
          {QUIET_LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <li key={link.href}>
                {link.external ? (
                  <Link
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-9 items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm text-foreground/80 transition-colors hover:bg-muted hover:text-foreground dark:text-[var(--depot-on-green-muted)] dark:hover:text-[var(--depot-on-green)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{link.label}</span>
                  </Link>
                ) : (
                  <Link
                    href={link.href}
                    className="flex min-h-9 items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm text-foreground/80 transition-colors hover:bg-muted hover:text-foreground dark:text-[var(--depot-on-green-muted)] dark:hover:text-[var(--depot-on-green)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{link.label}</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
