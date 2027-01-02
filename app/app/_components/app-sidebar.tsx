"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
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
  groves: Trees,
  recommendations: Sparkles,
  referrals: Users,
  appearance: Palette,
  bell: Bell,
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
    <div className="flex flex-col gap-1.5">
      <p className="px-2.5 font-sans text-xs font-medium text-muted-foreground">
        {label}
      </p>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const active = isAppNavItemActive(pathname, item.href);

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-sm leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  active
                    ? "border-primary/30 bg-primary/10 font-medium text-primary"
                    : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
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
      className="sticky top-16 hidden h-[calc(100vh-4rem)] shrink-0 flex-col justify-between overflow-y-auto border-r border-border bg-card p-4 lg:flex lg:w-60"
    >
      <nav aria-label="Workspace navigation" className="flex flex-col gap-6">
        <SidebarGroup
          label="Field actions"
          items={SIDEBAR_FIELD_ITEMS}
          pathname={pathname}
        />
        <SidebarGroup
          label="Your activity"
          items={SIDEBAR_ACTIVITY_ITEMS}
          pathname={pathname}
        />
      </nav>
      <div className="mt-6 border-t border-border pt-3">
        <ul className="flex flex-col gap-0.5">
          {QUIET_LINKS.map((link) => {
            const Icon = link.icon;
            const linkClass =
              "flex min-h-10 items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
            return (
              <li key={link.href}>
                {link.external ? (
                  <Link
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span>{link.label}</span>
                  </Link>
                ) : (
                  <Link href={link.href} className={linkClass}>
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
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
