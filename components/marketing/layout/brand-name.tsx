import Link from "next/link";
import * as React from "react";

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { siteConfig } from "@/config/site";
import { BrandLogo } from "@/components/common/brand-logo";
import { cn } from "@/lib/utils";

type BrandNameProps = {
  homeLink?: string;
  variant?: "default" | "depot";
  className?: string;
};

export function BrandName({
  homeLink,
  variant = "default",
  className,
}: BrandNameProps) {
  return (
    <ContextMenu>
      <ContextMenuTrigger>
        <Link
          href={homeLink ? homeLink : "/"}
          className={cn(
            variant === "depot"
              ? "inline-flex items-center gap-2.5 text-[var(--depot-yellow)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-green-deep)]"
              : "flex items-center gap-2 text-primary",
            className
          )}
        >
          <BrandLogo
            className={cn(
              variant === "depot"
                ? "h-9 w-9 shrink-0 rounded-full border-[1.5px] border-[var(--depot-yellow)] bg-transparent p-0.5 text-[var(--depot-yellow)]"
                : "h-8 w-8 rounded-full border border-border bg-transparent"
            )}
          />
          <span
            className={cn(
              variant === "depot"
                ? "depot-display text-2xl font-extrabold tracking-[0.04em] text-[var(--depot-yellow)]"
                : ""
            )}
          >
            {siteConfig.name}
          </span>
        </Link>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem asChild>
          <a href="/logo.png" download={`${siteConfig.name}.png`}>
            Download Logo
          </a>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
