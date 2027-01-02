"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import useCurrentSession from "@/components/providers/session-provider";
import { cn } from "@/lib/utils";

type BountyNavTab = {
  href: string;
  label: string;
  exact?: boolean;
};

export function BountyNavTabs({ className }: { className?: string }) {
  const pathname = usePathname();
  const { session } = useCurrentSession();

  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";

  const tabs: BountyNavTab[] = [
    { href: "/app/local-bounty", label: "Open", exact: true },
    { href: "/app/local-bounty/active", label: "Live Now" },
    ...(session.isLoggedIn
      ? [
          {
            href: `/app/local-bounty/creator/${session.id}`,
            label: "My Bounties",
          },
        ]
      : []),
    { href: "/app/groves", label: "Groves" },
  ];

  return (
    <nav
      aria-label="Local Bounty views"
      className={cn(
        "flex w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1 sm:w-fit",
        className,
      )}
    >
      {tabs.map((tab) => {
        const isActive = tab.exact
          ? normalizedPathname === tab.href
          : normalizedPathname === tab.href ||
            normalizedPathname.startsWith(`${tab.href}/`);

        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 flex-1 items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:flex-none",
              isActive
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
