import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { socialsConfig } from "@/config/socials";
import { ACTIVE_COUNTRIES, siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import { ModeToggle } from "@/components/common/mode-toggle";
import PaymentButton from "@/components/payments/payment-button";
import { depotOutlineOnGreenBtnClass } from "@/components/marketing/depot-primitives";
import { BrandName } from "./brand-name";
import { SocialIconButton } from "./social-icon-button";

interface Props {
  className?: string;
}

export function MarketingFooter({ className }: Props) {
  return (
    <footer
      className={cn(
        "w-full border-t border-[var(--depot-yellow)]/35 bg-[var(--depot-green-deep)] text-[var(--depot-on-green)]",
        className
      )}
    >
      <div aria-hidden="true" className="depot-seam-on-green" />
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-5">
          <div className="col-span-2 flex flex-col gap-4">
            <BrandName variant="depot" />
            <p className="max-w-sm text-sm leading-relaxed text-[var(--depot-on-green-muted)]">
              Plant trees where you live, check nearby trees with a fresh photo,
              or fund local tree growth with Pi. Live on Pi Mainnet across{" "}
              {ACTIVE_COUNTRIES} countries, with every tree and open pool
              visible.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {socialsConfig.map(({ title, href, icon }) => (
                <SocialIconButton key={title} {...{ href, icon, title }} />
              ))}
              <ModeToggle className="relative h-10 w-10 rounded-none border-[var(--depot-yellow)]/45 bg-transparent text-[var(--depot-on-green)] shadow-none hover:border-[var(--depot-yellow)] hover:bg-[var(--depot-yellow)] hover:text-[var(--depot-yellow-ink)] focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]" />
            </div>
          </div>

          <div className="flex flex-col gap-2.5 text-sm">
            <p className="depot-label mb-1 text-sm font-bold text-[var(--depot-yellow)]">
              Platform
            </p>
            <FooterLink href="/trees" label="Trees Map" />
            <FooterLink href="/revenue-pots" label="Open Pi Pools" />
            <FooterLink href="/donate" label="Fund Trees" />
          </div>

          <div className="flex flex-col gap-2.5 text-sm">
            <p className="depot-label mb-1 text-sm font-bold text-[var(--depot-yellow)]">
              Guides
            </p>
            <FooterLink href="/blog/how-to-plant-a-tree" label="How to Plant" />
            <FooterLink
              href="/blog/how-to-verify-a-tree"
              label="How to Check a Tree"
            />
            <FooterLink href="/blog" label="All Guides" />
            <FooterLink href="/docs" label="Full Docs" />
          </div>

          <div className="flex flex-col gap-2.5 text-sm">
            <p className="depot-label mb-1 text-sm font-bold text-[var(--depot-yellow)]">
              Project
            </p>
            <FooterLink href="/about" label="About" />
            <FooterLink href="/roadmap" label="Roadmap" />
            <FooterLink href="/legal/terms" label="Terms" />
            <FooterLink href="/legal/privacy" label="Privacy" />
            <FooterLink href={siteConfig.links.github} label="GitHub" external />
          </div>
        </div>

        <div className="depot-seam-on-green" />

        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <p className="text-xs text-[var(--depot-on-green-muted)] tabular-nums">
            © {new Date().getFullYear()} {siteConfig.name}. All rights reserved.
            Live on Pi Mainnet.
          </p>
          <PaymentButton
            purpose="donate"
            className={cn(depotOutlineOnGreenBtnClass, "min-h-9 px-5 py-2 text-xs")}
            buttonText="Fund Trees With Pi"
          />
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
      className="inline-flex w-fit items-center gap-1 text-[var(--depot-on-green-muted)] underline-offset-4 transition-colors hover:text-[var(--depot-yellow)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
      href={href}
      {...externalProps}
    >
      <span>{label}</span>
      {isExternal ? <ArrowUpRight className="h-3.5 w-3.5 shrink-0" /> : null}
    </Link>
  );
}
