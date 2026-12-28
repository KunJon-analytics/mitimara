"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { highlight } from "sugar-high";
import { lang as normalizeLanguage } from "sugar-high/lang";
import { toast } from "sonner";

interface ButtonCodeblockProps {
  code: string;
  lang?: string;
}

const SUGAR_HIGH_THEME = {
  "--sh-identifier": "#f2efe6",
  "--sh-class": "#ffd200",
  "--sh-keyword": "#ffd200",
  "--sh-string": "#9ee6bf",
  "--sh-property": "#c8e6d8",
  "--sh-entity": "#ffe46b",
  "--sh-sign": "#c2d4cb",
  "--sh-comment": "#8eb3a2",
  "--sh-jsxliterals": "#f2efe6",
} as React.CSSProperties;

export default function CodeDisplayBlock({
  code,
  lang,
}: ButtonCodeblockProps) {
  const [isCopied, setIsCopied] = useState(false);
  const resetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const normalizedLang = useMemo(() => {
    if (!lang) return undefined;
    try {
      return normalizeLanguage(lang);
    } catch {
      return undefined;
    }
  }, [lang]);

  const highlighted = useMemo(() => {
    try {
      return highlight(
        code,
        normalizedLang ? { lang: normalizedLang } : undefined
      );
    } catch {
      // Fall back to plain escaped text if language highlighting fails.
      return highlight(code);
    }
  }, [code, normalizedLang]);

  useEffect(() => {
    return () => {
      if (resetTimeoutRef.current) {
        clearTimeout(resetTimeoutRef.current);
        resetTimeoutRef.current = null;
      }
    };
  }, []);

  const copyCode = async () => {
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.clipboard?.writeText
      ) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(code);
      setIsCopied(true);
      if (resetTimeoutRef.current) {
        clearTimeout(resetTimeoutRef.current);
      }
      resetTimeoutRef.current = setTimeout(() => {
        setIsCopied(false);
        resetTimeoutRef.current = null;
      }, 1500);
    } catch {
      toast.error("Couldn't copy code");
    }
  };

  return (
    <div
      className="my-2 min-w-0 max-w-full overflow-hidden rounded-sm border border-[var(--depot-green)] bg-[#09271f] text-[#f2efe6] dark:border-[var(--depot-yellow)]/35 [&:first-child]:mt-0 [&:last-child]:mb-0"
      style={SUGAR_HIGH_THEME}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#0e3a2e] px-3 py-1.5 dark:border-[var(--depot-yellow)]/25">
        {normalizedLang ? (
          <span className="min-w-0 truncate font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#c2d4cb]">
            {normalizedLang}
          </span>
        ) : (
          <span aria-hidden="true" />
        )}
        <button
          type="button"
          onClick={copyCode}
          aria-label={isCopied ? "Copied" : "Copy code"}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-[var(--depot-yellow)]/35 px-2 py-1 text-[11px] font-medium text-[#f2efe6] transition-colors hover:border-[var(--depot-yellow)] hover:text-[var(--depot-yellow)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09271f]"
        >
          {isCopied ? (
            <Check className="size-3.5" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
          <span>{isCopied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="min-w-0 max-w-full overflow-x-auto p-2.5 text-[11px] leading-relaxed sm:p-3 sm:text-xs">
        <code
          className="font-mono"
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      </pre>
    </div>
  );
}
