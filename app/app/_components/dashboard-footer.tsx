"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CheckSquare,
  Coins,
  Home,
  Map,
  Palette,
  Sparkles,
  Target,
  TreePine,
  Trees,
  Users,
  type LucideIcon,
} from "lucide-react";

import {
  isMobileDockItemActive,
  MOBILE_DOCK_ITEMS,
  type AppNavIcon,
} from "@/lib/app/nav";
import { cn } from "@/lib/utils";

const DOCK_ICONS: Record<AppNavIcon, LucideIcon> = {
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

const DashboardFooter = () => {
  const pathname = usePathname();

  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--depot-yellow)]/30 bg-[var(--depot-green-deep)] pb-[env(safe-area-inset-bottom)] text-[var(--depot-on-green)] lg:hidden">
      <nav aria-label="Primary navigation" className="mx-auto grid max-w-lg grid-cols-5">
        {MOBILE_DOCK_ITEMS.map((item) => {
          const Icon = DOCK_ICONS[item.icon];
          const active = isMobileDockItemActive(pathname, item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--depot-yellow)]",
                active
                  ? "text-[var(--depot-yellow)]"
                  : "text-[var(--depot-on-green-muted)] hover:text-[var(--depot-on-green)]",
              )}
            >
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-0.5 bg-[var(--depot-yellow)]"
                />
              ) : null}
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </footer>
  );
};

export default DashboardFooter;
