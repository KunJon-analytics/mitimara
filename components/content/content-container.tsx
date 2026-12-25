import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { DepotCourse } from "@/components/marketing/depot-primitives";

const ContentContainer = ({ children }: { children: ReactNode }) => {
  return (
    <DepotCourse tone="prose" seamTop={false} className="py-10 sm:py-16">
      <article className="mx-auto max-w-[68ch]">
        <div
          className={cn(
            "prose prose-lg max-w-none",
            "text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)]",
            "prose-p:text-[17px] prose-p:leading-[1.7] prose-p:text-[var(--depot-calico-ink)] dark:prose-p:text-[var(--depot-prose-ink)]",
            "prose-li:text-[17px] prose-li:leading-[1.65] prose-li:text-[var(--depot-calico-ink)] dark:prose-li:text-[var(--depot-prose-ink)]",
            "prose-strong:font-semibold prose-strong:text-[var(--depot-calico-ink)] dark:prose-strong:text-[var(--depot-yellow)]",
            "prose-headings:scroll-mt-24 prose-headings:font-display prose-headings:uppercase prose-headings:tracking-[-0.01em] prose-headings:font-extrabold prose-headings:text-[var(--depot-calico-ink)] dark:prose-headings:text-[var(--depot-yellow)]",
            "prose-h1:text-4xl sm:prose-h1:text-5xl prose-h1:leading-[0.98]",
            "prose-h2:text-2xl sm:prose-h2:text-3xl prose-h2:mt-10 prose-h2:border-b prose-h2:border-dashed prose-h2:border-[#0e3a2e]/25 dark:prose-h2:border-[#ffd200]/25 prose-h2:pb-2",
            "prose-h3:text-xl sm:prose-h3:text-2xl",
            "prose-a:font-semibold prose-a:text-[var(--depot-green)] prose-a:underline prose-a:decoration-[1.5px] prose-a:underline-offset-4 hover:prose-a:opacity-80 dark:prose-a:text-[var(--depot-yellow)]",
            "prose-blockquote:border-l-2 prose-blockquote:border-[var(--depot-green)] dark:prose-blockquote:border-[var(--depot-yellow)] prose-blockquote:text-[var(--depot-calico-muted)] dark:prose-blockquote:text-[var(--depot-prose-muted)]",
            "prose-code:rounded-none prose-code:bg-[#0e3a2e]/10 prose-code:px-1.5 prose-code:py-0.5 prose-code:font-mono prose-code:text-sm prose-code:text-[var(--depot-green)] dark:prose-code:bg-[#09271f] dark:prose-code:text-[var(--depot-yellow)]",
            "prose-pre:rounded-none prose-pre:border prose-pre:border-[#ffd200]/30 prose-pre:bg-[#09271f] prose-pre:text-[#f2efe6]",
            "prose-hr:border-dashed prose-hr:border-[#0e3a2e]/25 dark:prose-hr:border-[#ffd200]/25",
            "prose-th:text-[var(--depot-calico-ink)] dark:prose-th:text-[var(--depot-yellow)] prose-td:border-[#0e3a2e]/20 dark:prose-td:border-[#ffd200]/20"
          )}
        >
          {children}
        </div>
      </article>
    </DepotCourse>
  );
};

export default ContentContainer;
