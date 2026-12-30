import { Suspense } from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ModeToggle } from "@/components/common/mode-toggle";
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
        "sticky top-0 z-40 w-full border-b border-border bg-background text-foreground",
        className
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <BrandName className="shrink-0" />

        <MarketingNavLinks />

        <div className="flex items-center gap-2">
          <ModeToggle />

          <div className="hidden md:block">
            <Suspense
              fallback={
                <Button asChild size="sm">
                  <Link href="/app">Open App</Link>
                </Button>
              }
            >
              <LoginButton
                buttonText="Open App"
                loggedInText="Open App"
                size="sm"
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
