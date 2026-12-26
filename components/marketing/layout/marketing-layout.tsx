import { DepotEyeletRail } from "@/components/marketing/depot-primitives";
import { MarketingFooter } from "./marketing-footer";
import { MarketingHeader } from "./marketing-header";

export function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="depot-surface flex min-h-screen w-full flex-col overflow-x-clip bg-[var(--depot-ground)] text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)]">
      <MarketingHeader />
      <div className="mx-auto flex w-full max-w-6xl flex-1 border-x border-[var(--depot-green)]/20 dark:border-[var(--depot-yellow)]/20">
        <DepotEyeletRail />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <MarketingFooter />
    </div>
  );
}
