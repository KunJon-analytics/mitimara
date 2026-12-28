"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { socialsConfig } from "@/config/socials";
import { cn } from "@/lib/utils";
import { ModeToggle } from "@/components/common/mode-toggle";
import {
  DepotButtonLabel,
  depotPrimaryBtnClass,
} from "@/components/marketing/depot-primitives";
import { BrandName } from "./brand-name";
import { LoginButton } from "./login-button";
import { SocialIconButton } from "./social-icon-button";

const menuLinks = [
  { href: "/", label: "Home" },
  { href: "/trees", label: "Trees Map" },
  { href: "/donate", label: "Donate" },
  { href: "/revenue-pots", label: "Pots" },
  { href: "/blog", label: "Guides" },
  { href: "/docs", label: "Docs" },
  { href: "/about", label: "About" },
  { href: "/roadmap", label: "Roadmap" },
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/privacy", label: "Privacy" },
] as const;

export function MarketingMenu() {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          size="icon"
          variant="outline"
          className="h-11 w-11 rounded-none border-[var(--depot-yellow)]/55 bg-transparent text-[var(--depot-yellow)] shadow-none hover:bg-[var(--depot-yellow)] hover:text-[var(--depot-yellow-ink)] focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="depot-surface flex w-[86vw] max-w-sm flex-col border-l border-[#ffd200]/35 bg-[#09271f] p-0 text-[#f2efe6]"
      >
        <SheetHeader className="border-b border-[var(--depot-yellow)]/25 px-5 py-4">
          <SheetTitle className="text-left">
            <BrandName variant="depot" />
          </SheetTitle>
        </SheetHeader>

        <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto px-5 py-4">
          <ul className="divide-y divide-dashed divide-[#ffd200]/30">
            {menuLinks.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "depot-label flex min-h-12 items-center justify-between py-3 text-base font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd200]",
                      isActive
                        ? "text-[#ffd200]"
                        : "text-[#f2efe6] hover:text-[#ffd200]"
                    )}
                  >
                    <span>{item.label}</span>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 bg-[#ffd200]"
                      />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-[#ffd200]/30 px-5 py-5 space-y-4">
          <React.Suspense
            fallback={
              <Button asChild className={cn(depotPrimaryBtnClass, "w-full")}>
                <Link href="/app" onClick={() => setOpen(false)}>
                  <DepotButtonLabel>Start in Pi Browser</DepotButtonLabel>
                </Link>
              </Button>
            }
          >
            <LoginButton
              buttonText="Start in Pi Browser"
              loggedInText="Open MitiMara App"
              className={cn(depotPrimaryBtnClass, "w-full")}
            />
          </React.Suspense>

          <div className="flex items-center justify-between gap-3">
            <ul className="flex flex-wrap gap-2">
              {socialsConfig.map((props) => (
                <li key={props.title}>
                  <SocialIconButton {...props} />
                </li>
              ))}
            </ul>
            <ModeToggle className="relative h-10 w-10 rounded-none border-[#ffd200]/45 bg-transparent text-[#f2efe6] shadow-none hover:border-[#ffd200] hover:bg-[#ffd200] hover:text-[#0b2d23]" />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
