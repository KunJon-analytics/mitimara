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
  "--sh-identifier": "hsl(var(--canopy-foreground))",
  "--sh-class": "hsl(var(--canopy-accent))",
  "--sh-keyword": "hsl(var(--canopy-accent))",
  "--sh-string": "hsl(var(--canopy-muted))",
  "--sh-property": "hsl(var(--canopy-foreground))",
  "--sh-entity": "hsl(var(--canopy-accent))",
  "--sh-sign": "hsl(var(--canopy-muted))",
  "--sh-comment": "hsl(var(--canopy-muted) / 0.8)",
  "--sh-jsxliterals": "hsl(var(--canopy-foreground))",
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
      className="my-2 min-w-0 max-w-full overflow-hidden rounded-lg border border-canopy-foreground/15 bg-canopy text-canopy-foreground [&:first-child]:mt-0 [&:last-child]:mb-0"
      style={SUGAR_HIGH_THEME}
    >
      <div className="flex items-center justify-between gap-2 border-b border-canopy-foreground/15 px-3 py-1.5">
        {normalizedLang ? (
          <span className="min-w-0 truncate font-mono text-xs font-medium text-canopy-muted">
            {normalizedLang}
          </span>
        ) : (
          <span aria-hidden="true" />
        )}
        <button
          type="button"
          onClick={copyCode}
          aria-label={isCopied ? "Copied" : "Copy code"}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-canopy-foreground/25 px-2 py-1 text-xs font-medium text-canopy-foreground transition-colors hover:border-canopy-accent hover:text-canopy-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canopy-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canopy"
        >
          {isCopied ? (
            <Check className="size-3.5" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
          <span>{isCopied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="min-w-0 max-w-full overflow-x-auto p-2.5 text-xs leading-relaxed sm:p-3">
        <code
          className="font-mono"
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      </pre>
    </div>
  );
}
