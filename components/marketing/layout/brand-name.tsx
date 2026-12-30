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

export function BrandName({ homeLink, className }: BrandNameProps) {
  return (
    <ContextMenu>
      <ContextMenuTrigger>
        <Link
          href={homeLink ? homeLink : "/"}
          className={cn(
            "inline-flex items-center gap-2.5 text-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            className
          )}
        >
          <BrandLogo className="size-8 shrink-0 rounded-full border border-border p-1 text-primary" />
          <span className="font-serif text-xl font-semibold tracking-tight text-foreground">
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
