"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ModeToggle } from "@/components/common/mode-toggle";
import {
  DepotButtonLabel,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import { BrandName } from "./brand-name";
import { LoginButton } from "./login-button";
import { MarketingMenu } from "./marketing-menu";

const navLinks = [
  { href: "/donate", label: "Donate" },
  { href: "/revenue-pots", label: "Pots" },
  { href: "/blog", label: "Blog" },
  { href: "/about", label: "About" },
  { href: "/roadmap", label: "Roadmap" },
  { href: "/app/trees", label: "Trees" },
] as const;

interface Props {
  className?: string;
}

export function MarketingHeader({ className }: Props) {
  const pathname = usePathname();

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full border-b border-[var(--depot-yellow)]/35 bg-[var(--depot-green-deep)] text-[var(--depot-on-green)]",
        className
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <BrandName variant="depot" className="shrink-0" />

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
                    : "text-[var(--depot-on-green)] hover:text-[var(--depot-yellow)]"
                )}
              >
                <span className={isActive ? "inline-block" : undefined}>
                  {link.label}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <ModeToggle className="relative h-10 w-10 rounded-none border-[var(--depot-yellow)]/45 bg-transparent text-[var(--depot-on-green)] shadow-none hover:border-[var(--depot-yellow)] hover:bg-[var(--depot-yellow)] hover:text-[var(--depot-yellow-ink)] focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]" />

          <div className="hidden md:block">
            <Suspense
              fallback={
                <Button
                  asChild
                  className={cn(depotPrimaryBtnClass, "min-h-9 px-4 py-2 text-xs")}
                >
                  <Link href="/app">
                    <DepotButtonLabel>Open App</DepotButtonLabel>
                  </Link>
                </Button>
              }
            >
              <LoginButton
                buttonText="Open App"
                loggedInText="Open App"
                className={cn(depotPrimaryBtnClass, "min-h-9 px-4 py-2 text-xs")}
              />
            </Suspense>
          </div>

          <div className="block md:hidden">
            <MarketingMenu />
          </div>
        </div>
      </div>
    </header>
  );
}
