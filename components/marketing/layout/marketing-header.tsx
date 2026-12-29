import { Suspense } from "react";
import Link from "next/link";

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
import { MarketingNavLinks } from "./marketing-nav-links";

interface Props {
  className?: string;
}

export function MarketingHeader({ className }: Props) {
  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full border-b border-[var(--depot-yellow)]/35 bg-[var(--depot-green-deep)] text-[var(--depot-on-green)]",
        className
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <BrandName variant="depot" className="shrink-0" />

        <MarketingNavLinks />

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
