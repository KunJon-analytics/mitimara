import { MarketingFooter } from "./marketing-footer";
import { MarketingHeader } from "./marketing-header";

export function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-clip bg-background text-foreground">
      <MarketingHeader />
      <main className="w-full flex-1">{children}</main>
      <MarketingFooter />
    </div>
  );
}
