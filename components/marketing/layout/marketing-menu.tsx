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
import { BrandName } from "./brand-name";
import { LoginButton } from "./login-button";
import { SocialIconButton } from "./social-icon-button";

const navSections = [
  {
    label: "Explore",
    links: [
      { href: "/", label: "Home" },
      { href: "/trees", label: "Living Grid" },
      { href: "/groves", label: "Groves" },
      { href: "/revenue-pots", label: "Pi Pools" },
      { href: "/donate", label: "Adopt & Fund" },
    ],
  },
  {
    label: "Learn",
    links: [
      { href: "/blog", label: "Guides" },
      { href: "/docs", label: "Docs" },
      { href: "/about", label: "About" },
      { href: "/roadmap", label: "Roadmap" },
    ],
  },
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
          className="size-10"
          aria-label="Open menu"
        >
          <Menu className="size-5" aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-[86vw] max-w-sm flex-col gap-0 border-l border-border bg-card p-0 text-card-foreground"
      >
        <SheetHeader className="border-b border-border px-5 py-4">
          <SheetTitle className="text-left">
            <BrandName />
          </SheetTitle>
        </SheetHeader>

        <nav
          aria-label="Mobile navigation"
          className="flex-1 overflow-y-auto px-4 py-4"
        >
          <div className="flex flex-col gap-5">
            {navSections.map((section) => (
              <div key={section.label} className="flex flex-col gap-1">
                <p className="px-3 pb-1 text-xs font-semibold text-muted-foreground">
                  {section.label}
                </p>
                <ul className="flex flex-col gap-1">
                  {section.links.map((item) => {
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
                            "flex min-h-11 items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                            isActive
                              ? "bg-secondary font-semibold text-foreground"
                              : "text-foreground hover:bg-accent/60 hover:text-foreground"
                          )}
                        >
                          <span>{item.label}</span>
                          {isActive ? (
                            <span
                              aria-hidden="true"
                              className="size-2 rounded-full bg-primary"
                            />
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        <div className="flex flex-col gap-4 border-t border-border px-5 py-5">
          <div className="flex items-center gap-4 text-xs font-medium text-muted-foreground">
            <Link
              href="/legal/terms"
              onClick={() => setOpen(false)}
              className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              Terms
            </Link>
            <Link
              href="/legal/privacy"
              onClick={() => setOpen(false)}
              className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              Privacy
            </Link>
          </div>

          <React.Suspense
            fallback={
              <Button asChild className="w-full">
                <Link href="/app" onClick={() => setOpen(false)}>
                  Open in Pi Browser
                </Link>
              </Button>
            }
          >
            <LoginButton
              buttonText="Open in Pi Browser"
              loggedInText="Open MitiMara App"
              className="w-full"
            />
          </React.Suspense>

          <div className="flex items-center justify-between gap-3">
            <ul className="flex flex-wrap items-center gap-2">
              {socialsConfig.map((props) => (
                <li key={props.title}>
                  <SocialIconButton {...props} />
                </li>
              ))}
            </ul>
            <ModeToggle />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
