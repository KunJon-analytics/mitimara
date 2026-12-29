import Link from "next/link";
import { memo, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import CodeDisplayBlock from "./code-display-block";

const OPENING_FENCE_PATTERN = /^(`{3,}|~{3,})(.*)$/;
const CLOSING_FENCE_PATTERN = /^(`{3,}|~{3,})\s*$/;

export function parseMarkdownIntoBlocks(markdown: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const blocks: string[] = [];
  let current: string[] = [];
  let fence: { marker: string; length: number } | null = null;

  const flush = () => {
    if (current.length === 0) return;
    const block = current.join("\n").trim();
    if (block.length > 0) {
      blocks.push(block);
    }
    current = [];
  };

  for (const line of lines) {
    const trimmedStart = line.trimStart();

    if (fence) {
      current.push(line);
      const closing = CLOSING_FENCE_PATTERN.exec(trimmedStart);
      if (
        closing &&
        closing[1][0] === fence.marker &&
        closing[1].length >= fence.length
      ) {
        fence = null;
      }
      continue;
    }

    const opening = OPENING_FENCE_PATTERN.exec(trimmedStart);
    if (opening) {
      flush();
      fence = { marker: opening[1][0], length: opening[1].length };
      current.push(line);
      continue;
    }

    if (trimmedStart.trim().length === 0) {
      flush();
      continue;
    }

    current.push(line);
  }

  flush();
  return blocks;
}

const LANGUAGE_CLASS_PATTERN = /language-([\w-]+)/;
const REMARK_PLUGINS = [remarkGfm];

function isSafeHref(href: string): boolean {
  const lower = href.toLowerCase();
  if (href.startsWith("//")) return false;
  return (
    href.startsWith("/") ||
    href.startsWith("#") ||
    lower.startsWith("https://") ||
    lower.startsWith("http://")
  );
}

function createMarkdownComponents(onNavigate?: () => void): Components {
  return {
    pre: ({ children }) => <>{children}</>,
    img: () => null,
    code: ({ className, children }) => {
      const rawCode = String(children);
      const languageMatch = LANGUAGE_CLASS_PATTERN.exec(className ?? "");
      const isFenced = Boolean(languageMatch) || rawCode.includes("\n");

      if (isFenced) {
        return (
          <CodeDisplayBlock
            code={rawCode.replace(/\n$/, "")}
            lang={languageMatch?.[1]}
          />
        );
      }

      return (
        <code className="rounded-sm border border-border bg-background/70 px-1 py-0.5 font-mono text-[0.85em]">
          {children}
        </code>
      );
    },
    a: ({ href, children }) => {
      if (!href || !isSafeHref(href)) {
        return <span>{children}</span>;
      }

      if (href.startsWith("/") || href.startsWith("#")) {
        return (
          <Link
            href={href}
            onClick={onNavigate}
            className="font-medium underline underline-offset-2 hover:opacity-80"
          >
            {children}
          </Link>
        );
      }

      return (
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          className="font-medium underline underline-offset-2 hover:opacity-80"
        >
          {children}
        </a>
      );
    },
    p: ({ children }) => (
      <p className="my-2 leading-relaxed [&:first-child]:mt-0 [&:last-child]:mb-0">
        {children}
      </p>
    ),
    ul: ({ children }) => (
      <ul className="my-2 flex list-disc flex-col gap-1 pl-5 marker:text-muted-foreground [&:first-child]:mt-0 [&:last-child]:mb-0">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="my-2 flex list-decimal flex-col gap-1 pl-5 marker:text-muted-foreground [&:first-child]:mt-0 [&:last-child]:mb-0">
        {children}
      </ol>
    ),
    li: ({ children }) => (
      <li className="pl-0.5 leading-relaxed [&>p]:my-1 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
        {children}
      </li>
    ),
    h1: ({ children }) => (
      <h1 className="mt-4 mb-2 text-base font-bold tracking-[-0.01em] [&:first-child]:mt-0 [&:last-child]:mb-0">
        {children}
      </h1>
    ),
    h2: ({ children }) => (
      <h2 className="mt-3.5 mb-1.5 text-[0.95rem] font-bold tracking-[-0.01em] [&:first-child]:mt-0 [&:last-child]:mb-0">
        {children}
      </h2>
    ),
    h3: ({ children }) => (
      <h3 className="mt-3 mb-1 text-sm font-semibold [&:first-child]:mt-0 [&:last-child]:mb-0">
        {children}
      </h3>
    ),
    h4: ({ children }) => (
      <h4 className="mt-3 mb-1 text-sm font-semibold [&:first-child]:mt-0 [&:last-child]:mb-0">
        {children}
      </h4>
    ),
    blockquote: ({ children }) => (
      <blockquote className="my-2 rounded-sm border border-border bg-muted/40 px-3 py-2 text-muted-foreground italic [&:first-child]:mt-0 [&:last-child]:mb-0 [&>p]:my-0">
        {children}
      </blockquote>
    ),
    table: ({ children }) => (
      <div className="my-2 w-full max-w-full overflow-x-auto rounded-sm border border-border [&:first-child]:mt-0 [&:last-child]:mb-0">
        <table className="w-max min-w-full border-collapse text-left text-xs">
          {children}
        </table>
      </div>
    ),
    thead: ({ children }) => (
      <thead className="bg-muted/50">{children}</thead>
    ),
    th: ({ children }) => (
      <th className="border-b border-border px-2 py-1.5 font-semibold">
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td className="border-b border-border/60 px-2 py-1.5 align-top">
        {children}
      </td>
    ),
    strong: ({ children }) => (
      <strong className="font-semibold">{children}</strong>
    ),
  };
}

const MemoizedMarkdownBlock = memo(
  ({
    content,
    onNavigate,
  }: {
    content: string;
    onNavigate?: () => void;
  }) => {
    const components = useMemo(
      () => createMarkdownComponents(onNavigate),
      [onNavigate]
    );

    return (
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={components}>
        {content}
      </ReactMarkdown>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.content === nextProps.content &&
      prevProps.onNavigate === nextProps.onNavigate
    );
  }
);

MemoizedMarkdownBlock.displayName = "MemoizedMarkdownBlock";

export const MemoizedMarkdown = memo(
  ({
    content,
    id,
    onNavigate,
  }: {
    content: string;
    id: string;
    onNavigate?: () => void;
  }) => {
    const blocks = useMemo(() => parseMarkdownIntoBlocks(content), [content]);

    return blocks.map((block, index) => (
      <MemoizedMarkdownBlock
        content={block}
        onNavigate={onNavigate}
        key={`${id}-block_${index}`}
      />
    ));
  },
  (prevProps, nextProps) => {
    return (
      prevProps.content === nextProps.content &&
      prevProps.id === nextProps.id &&
      prevProps.onNavigate === nextProps.onNavigate
    );
  }
);

MemoizedMarkdown.displayName = "MemoizedMarkdown";
