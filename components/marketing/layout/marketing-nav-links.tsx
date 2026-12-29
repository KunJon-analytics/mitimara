"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const navLinks = [
  { href: "/trees", label: "Trees" },
  { href: "/donate", label: "Donate" },
  { href: "/revenue-pots", label: "Pots" },
  { href: "/blog", label: "Guides" },
  { href: "/docs", label: "Docs" },
  { href: "/about", label: "About" },
] as const;

export function MarketingNavLinks() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary navigation"
      className="hidden items-center gap-1 md:flex"
    >
      {navLinks.map((link) => {
        const isActive =
          pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              "depot-label inline-flex min-h-9 items-center px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]",
              isActive
                ? "depot-bias bg-[var(--depot-yellow)] font-bold text-[var(--depot-yellow-ink)]"
                : "text-[var(--depot-on-green)] hover:text-[var(--depot-yellow)]",
            )}
          >
            <span className={isActive ? "inline-block" : undefined}>
              {link.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
