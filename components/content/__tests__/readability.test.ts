import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { resolveCodeHighlight } from "../code-highlight";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

describe("resolveCodeHighlight", () => {
  it("skips inline code without a language class", () => {
    expect(resolveCodeHighlight("const x = 1")).toEqual({
      highlightedHtml: null,
      normalizedClassName: undefined,
    });
  });

  it("skips plaintext formula blocks so apostrophes are not mis-tokenized", () => {
    const formula =
      "Your Pi Reward = (Your Points / Total Users' Points) * Amount of Pi Tokens in the Planter/Verifier Pot";
    const result = resolveCodeHighlight(formula, "language-plaintext");
    expect(result.highlightedHtml).toBeNull();
    expect(result.normalizedClassName).toBe("language-plaintext");
  });

  it.each(["language-plain", "language-text", "language-txt"])(
    "skips %s fenced blocks",
    (className) => {
      const result = resolveCodeHighlight("some text", className);
      expect(result.highlightedHtml).toBeNull();
      expect(result.normalizedClassName).toBe(className);
    },
  );

  it("skips non-string children", () => {
    expect(
      resolveCodeHighlight(123, "language-ts").highlightedHtml,
    ).toBeNull();
    expect(
      resolveCodeHighlight({ type: "span" }, "language-ts").highlightedHtml,
    ).toBeNull();
    expect(resolveCodeHighlight(null).highlightedHtml).toBeNull();
  });

  it.each(["language-ts", "language-typescript"])(
    "highlights %s fenced blocks",
    (className) => {
      const result = resolveCodeHighlight("const x = 1;", className);
      expect(result.highlightedHtml).toBeTruthy();
      expect(result.highlightedHtml).toContain("sh__line");
      expect(result.normalizedClassName).toBe(className);
    },
  );

  it("resolves language-c# as C# rather than C", () => {
    const snippet =
      "using System;\npublic class Tree { public int Count => 42; }";
    const csharpResult = resolveCodeHighlight(snippet, "language-c#");
    const cResult = resolveCodeHighlight(snippet, "language-c");

    expect(csharpResult.highlightedHtml).toBeTruthy();
    expect(csharpResult.highlightedHtml).toContain("sh__token--keyword");
    expect(csharpResult.highlightedHtml).toContain(">using<");
    expect(csharpResult.highlightedHtml).not.toBe(cResult.highlightedHtml);
    expect(csharpResult.normalizedClassName).toBe("language-c#");
  });

  it("skips unknown languages safely", () => {
    const result = resolveCodeHighlight("some code", "language-nonexistentxyz");
    expect(result.highlightedHtml).toBeNull();
    expect(result.normalizedClassName).toBe("language-nonexistentxyz");
  });
});

describe("content readability static contracts", () => {
  it("RelatedGuidesCta opts out of prose and uses the canopy surface", () => {
    const source = read("components/content/related-guides-cta.tsx");
    expect(source).toContain("not-prose");
    expect(source).toContain("bg-canopy");
    expect(source).not.toContain("depot-primitives");
    expect(source).not.toContain("depotOutlineOnGreenBtnClass");
    expect(source).not.toContain("depotOutlineAdaptiveBtnClass");
  });

  it("Breadcrumbs opts out of prose and resets list styling", () => {
    const source = read("components/content/breadcrumbs.tsx");
    expect(source).toContain("not-prose");
    expect(source).toContain("list-none");
    expect(source).toContain("m-0");
    expect(source).toContain("p-0");
  });

  it("Timeline uses an opaque dark-forest blur placeholder, not neon green", () => {
    const source = read("components/content/timeline.tsx");
    expect(source).not.toContain("WjR9aw");

    const match = source.match(
      /blurDataURL="data:image\/png;base64,([^"]+)"/,
    );
    expect(match).not.toBeNull();

    const bytes = Buffer.from(match?.[1] ?? "", "base64");
    expect([
      ...bytes.subarray(0, 8),
    ]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(bytes.readUInt32BE(16)).toBe(1);
    expect(bytes.readUInt32BE(20)).toBe(1);

    const idatChunks: Buffer[] = [];
    let offset = 8;
    while (offset + 8 <= bytes.length) {
      const length = bytes.readUInt32BE(offset);
      const chunkType = bytes.toString("ascii", offset + 4, offset + 8);
      if (chunkType === "IDAT") {
        idatChunks.push(bytes.subarray(offset + 8, offset + 8 + length));
      }
      offset += 12 + length;
    }

    const scanline = inflateSync(Buffer.concat(idatChunks));
    expect([...scanline]).toEqual([0, 14, 58, 46]);
    expect([...scanline]).not.toContain(255);
  });

  it("Explore MitiMara section opts out of prose", () => {
    const source = read("app/(content)/[slug]/page.tsx");
    const sectionMatch = source.match(
      /<section[\s\S]*?aria-label="Explore MitiMara"[\s\S]*?>/,
    );
    expect(sectionMatch).not.toBeNull();
    expect(sectionMatch?.[0]).toContain("not-prose");
  });

  it("Docs detail page bottom navigation opts out of prose", () => {
    const source = read("app/(content)/docs/[slug]/page.tsx");
    const sectionMatch = source.match(
      /<section[\s\S]*?aria-label="More technical documentation"[\s\S]*?>/,
    );
    expect(sectionMatch).not.toBeNull();
    expect(sectionMatch?.[0]).toContain("not-prose");
  });

  it("CustomMDX wires remarkGfm so Markdown tables render cleanly", () => {
    const source = read("components/content/mdx.tsx");
    expect(source).toContain("remark-gfm");
    expect(source).toContain("remarkPlugins: [remarkGfm]");
  });

  it("ContentContainer scopes prose styles and does not override code colors via prose-code utilities", () => {
    const source = read("components/content/content-container.tsx");
    expect(source).toContain("monograph-prose");
    expect(source).not.toContain("depot-prose");
    expect(source).not.toContain("prose-code:bg-");
    expect(source).not.toContain("prose-code:text-");
  });

  it("globals.css defines canopy prose tokens at root/dark and Sugar High tokens for code blocks", () => {
    const css = read("app/globals.css");
    const rootBlock = css.match(/:root\s*\{[\s\S]*?\n  \}/);
    const darkBlock = css.match(/\.dark\s*\{[\s\S]*?\n  \}/);
    expect(rootBlock?.[0]).toContain("--canopy");
    expect(rootBlock?.[0]).toContain("--canopy-foreground");
    expect(darkBlock?.[0]).toContain("--canopy");
    expect(darkBlock?.[0]).toContain("--canopy-foreground");

    const preRule = css.match(
      /\.monograph-prose pre:not\([^{]*\{[^}]*\}/,
    );
    expect(preRule?.[0]).toContain("--sh-identifier");
    expect(preRule?.[0]).toContain("--sh-keyword");
  });

  it("globals.css guards monograph-prose code rules with not-prose escape hatch and wraps language-plain", () => {
    const css = read("app/globals.css");
    const escape = ':not(:where([class~="not-prose"], [class~="not-prose"] *))';

    expect(css).not.toContain(".depot-prose");

    const rulePatterns = [
      /\.monograph-prose pre[^{]*\{[^}]*--sh-identifier/,
      /\.monograph-prose pre code[^{]*\{[^}]*white-space: pre;/,
      /\.monograph-prose pre code\.language-plain[\s\S]*?\{[^}]*overflow-wrap: anywhere;/,
      /\.monograph-prose code[^{]*::before[\s\S]*?\{[^}]*content: none;/,
      /\.monograph-prose :not\(pre\) > code[^{]*\{[^}]*background-color: hsl\(var\(--muted\)\);/,
      /\.dark \.monograph-prose :not\(pre\) > code[^{]*\{[^}]*background-color: hsl\(var\(--canopy\)\);/,
    ];

    for (const pattern of rulePatterns) {
      const rule = css.match(pattern)?.[0] ?? "";
      expect(rule).not.toBe("");
      const selector = rule.split("{")[0] ?? "";
      expect(selector).toContain(escape);
    }

    const plaintextRule =
      css.match(
        /\.monograph-prose pre code\.language-plain[\s\S]*?\{[^}]*overflow-wrap: anywhere;[^}]*\}/,
      )?.[0] ?? "";
    expect(plaintextRule).toContain(`.language-plain${escape}`);
    expect(plaintextRule).toContain(`.language-plaintext${escape}`);
    expect(plaintextRule).toContain(`.language-text${escape}`);
    expect(plaintextRule).toContain(`.language-txt${escape}`);
  });
});
