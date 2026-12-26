import { highlight } from "sugar-high";
import { lang } from "sugar-high/lang";

const LANGUAGE_CLASS_PATTERN =
  /(?:^|\s)language-([a-z0-9_+#-]+)(?=\s|$)/i;
const PLAINTEXT_LANGUAGES = new Set(["plain", "plaintext", "text", "txt"]);

export type CodeHighlightResult = {
  highlightedHtml: string | null;
  normalizedClassName?: string;
};

export function resolveCodeHighlight(
  children: unknown,
  className?: string,
): CodeHighlightResult {
  const rawLanguage = className
    ?.match(LANGUAGE_CLASS_PATTERN)?.[1]
    ?.toLowerCase();

  if (
    !rawLanguage ||
    typeof children !== "string" ||
    PLAINTEXT_LANGUAGES.has(rawLanguage)
  ) {
    return { highlightedHtml: null, normalizedClassName: className };
  }

  let canonical: ReturnType<typeof lang>;
  try {
    canonical = lang(rawLanguage);
  } catch {
    return { highlightedHtml: null, normalizedClassName: className };
  }

  if (!canonical || canonical === "plaintext") {
    return { highlightedHtml: null, normalizedClassName: className };
  }

  try {
    const highlightedHtml = highlight(children, { lang: canonical });
    return { highlightedHtml, normalizedClassName: className };
  } catch {
    return { highlightedHtml: null, normalizedClassName: className };
  }
}
