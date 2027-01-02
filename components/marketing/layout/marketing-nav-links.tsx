"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const navLinks = [
  { href: "/trees", label: "Living Grid" },
  { href: "/groves", label: "Groves" },
  { href: "/revenue-pots", label: "Pi Pools" },
  { href: "/donate", label: "Adopt & Fund" },
  { href: "/blog", label: "Guides" },
  { href: "/docs", label: "Docs" },
] as const;

export function MarketingNavLinks() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary navigation"
      className="hidden items-center gap-0.5 md:flex lg:gap-1"
    >
      {navLinks.map((link) => {
        const isActive =
          pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              "inline-flex min-h-11 items-center rounded-md px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:px-3",
              isActive
                ? "bg-secondary font-semibold text-foreground"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
