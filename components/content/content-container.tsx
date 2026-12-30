import type { ReactNode } from "react";

const ContentContainer = ({ children }: { children: ReactNode }) => {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      <article className="mx-auto max-w-[68ch]">
        <div className="monograph-prose prose prose-lg max-w-none text-foreground prose-headings:scroll-mt-24 prose-headings:font-serif prose-headings:font-semibold prose-headings:tracking-tight prose-headings:text-foreground prose-h1:text-4xl sm:prose-h1:text-5xl prose-h2:mt-10 prose-h2:border-b prose-h2:border-border prose-h2:pb-2 prose-p:leading-relaxed prose-p:text-foreground/90 prose-li:text-foreground/90 prose-strong:text-foreground prose-a:font-medium prose-a:text-primary prose-a:underline prose-a:underline-offset-4 prose-blockquote:border-l-2 prose-blockquote:border-primary prose-blockquote:bg-secondary/60 prose-blockquote:px-4 prose-blockquote:py-2 prose-blockquote:not-italic prose-blockquote:text-foreground prose-hr:border-border prose-thead:border-border prose-tr:border-border prose-th:text-foreground prose-td:border-border prose-td:text-foreground/90">
          {children}
        </div>
      </article>
    </div>
  );
};

export default ContentContainer;
