import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type GuideProseProps = {
  children: ReactNode;
  className?: string;
};

export function GuideProse({ children, className }: GuideProseProps) {
  return (
    <div
      className={cn(
        "prose prose-sm max-w-none break-words text-card-foreground",
        "prose-p:text-[0.9375rem] prose-p:leading-relaxed prose-p:text-card-foreground",
        "prose-li:text-[0.9375rem] prose-li:leading-relaxed prose-li:text-card-foreground",
        "prose-li:marker:text-primary",
        "prose-strong:font-semibold prose-strong:text-foreground",
        "prose-headings:font-display prose-headings:uppercase prose-headings:tracking-[-0.01em] prose-headings:font-bold prose-headings:text-foreground",
        "prose-h2:mt-2 prose-h2:mb-3 prose-h2:text-lg prose-h2:border-b prose-h2:border-dashed prose-h2:border-border prose-h2:pb-1.5",
        "prose-h3:text-base",
        "prose-a:font-semibold prose-a:text-primary prose-a:underline prose-a:underline-offset-4 hover:prose-a:opacity-80",
        className,
      )}
    >
      {children}
    </div>
  );
}

export default GuideProse;
