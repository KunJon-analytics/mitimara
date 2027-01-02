import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { socialsConfig } from "@/config/socials";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import { ModeToggle } from "@/components/common/mode-toggle";
import { BrandName } from "./brand-name";
import { SocialIconButton } from "./social-icon-button";

interface Props {
  className?: string;
}

export function MarketingFooter({ className }: Props) {
  return (
    <footer
      className={cn(
        "w-full border-t border-border bg-secondary/40 text-foreground",
        className
      )}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-5">
          <div className="col-span-2 flex flex-col gap-4">
            <BrandName />
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              Plant and verify real trees on Pi&apos;s KYC&apos;d-Pioneer Living
              Grid, adopt a tree or neighborhood hex, or sponsor a Grove. Live on
              Pi Mainnet, with every tree and open pool visible.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {socialsConfig.map(({ title, href, icon }) => (
                <SocialIconButton key={title} {...{ href, icon, title }} />
              ))}
              <ModeToggle />
            </div>
          </div>

          <div className="flex flex-col gap-2.5 text-sm">
            <p className="mb-1 text-sm font-semibold text-foreground">
              Platform
            </p>
            <FooterLink href="/trees" label="Living Grid" />
            <FooterLink href="/groves" label="Groves" />
            <FooterLink href="/revenue-pots" label="Pi Pools" />
            <FooterLink href="/donate" label="Adopt & Fund" />
          </div>

          <div className="flex flex-col gap-2.5 text-sm">
            <p className="mb-1 text-sm font-semibold text-foreground">Guides</p>
            <FooterLink href="/blog/how-to-plant-a-tree" label="How to Plant" />
            <FooterLink
              href="/blog/how-to-verify-a-tree"
              label="How to Check a Tree"
            />
            <FooterLink
              href="/donate#adopt"
              label="Adopt a Tree or Hex"
            />
            <FooterLink
              href="/docs/groves-and-adoption"
              label="Grove & Adoption Guide"
            />
            <FooterLink href="/blog" label="All Guides" />
            <FooterLink href="/docs" label="Full Docs" />
          </div>

          <div className="flex flex-col gap-2.5 text-sm">
            <p className="mb-1 text-sm font-semibold text-foreground">
              Project
            </p>
            <FooterLink href="/about" label="About" />
            <FooterLink href="/roadmap" label="Roadmap" />
            <FooterLink href="/legal/terms" label="Terms" />
            <FooterLink href="/legal/privacy" label="Privacy" />
            <FooterLink href={siteConfig.links.github} label="GitHub" external />
          </div>
        </div>

        <div className="flex flex-col items-start justify-between gap-4 border-t border-border pt-6 sm:flex-row sm:items-center">
          <p className="text-xs text-muted-foreground tabular-nums">
            © {new Date().getFullYear()} {siteConfig.name}. All rights reserved.
            Live on Pi Mainnet.
          </p>
          <Link
            href="/donate"
            className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            Adopt &amp; Fund
          </Link>
        </div>
      </div>
    </footer>
  );
}

interface FooterLinkProps {
  href: string;
  label: string;
  external?: boolean;
}

function FooterLink({ href, label, external = false }: FooterLinkProps) {
  const isExternal = external || href.startsWith("http");

  const externalProps = isExternal
    ? {
        target: "_blank",
        rel: "noreferrer",
      }
    : {};

  return (
    <Link
      className="inline-flex w-fit items-center gap-1 text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      href={href}
      {...externalProps}
    >
      <span>{label}</span>
      {isExternal ? (
        <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
      ) : null}
    </Link>
  );
}
