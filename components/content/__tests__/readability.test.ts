import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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

  it.each(["language-text", "language-txt"])(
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

  it("skips unknown languages safely", () => {
    const result = resolveCodeHighlight("some code", "language-nonexistentxyz");
    expect(result.highlightedHtml).toBeNull();
    expect(result.normalizedClassName).toBe("language-nonexistentxyz");
  });
});

describe("content readability static contracts", () => {
  it("RelatedGuidesCta opts out of prose and uses the on-green outline button", () => {
    const source = read("components/content/related-guides-cta.tsx");
    expect(source).toContain("not-prose");
    expect(source).toContain("depotOutlineOnGreenBtnClass");
    expect(source).not.toContain("depotOutlineAdaptiveBtnClass");
  });

  it("Breadcrumbs opts out of prose and resets list styling", () => {
    const source = read("components/content/breadcrumbs.tsx");
    expect(source).toContain("not-prose");
  });

  it("Explore MitiMara section opts out of prose", () => {
    const source = read("app/(content)/[slug]/page.tsx");
    const sectionMatch = source.match(
      /<section[\s\S]*?aria-label="Explore MitiMara"[\s\S]*?>/,
    );
    expect(sectionMatch).not.toBeNull();
    expect(sectionMatch?.[0]).toContain("not-prose");
  });

  it("ContentContainer scopes prose styles and does not override code colors via prose-code utilities", () => {
    const source = read("components/content/content-container.tsx");
    expect(source).toContain("depot-prose");
    expect(source).not.toContain("prose-code:bg-");
    expect(source).not.toContain("prose-code:text-");
  });

  it("globals.css defines prose tokens at root/dark and Sugar High tokens for code blocks", () => {
    const css = read("app/globals.css");
    const rootBlock = css.match(/:root\s*\{[\s\S]*?\n  \}/);
    const darkBlock = css.match(/\.dark\s*\{[\s\S]*?\n  \}/);
    expect(rootBlock?.[0]).toContain("--depot-prose-bg");
    expect(rootBlock?.[0]).toContain("--depot-prose-ink");
    expect(darkBlock?.[0]).toContain("--depot-prose-bg");
    expect(darkBlock?.[0]).toContain("--depot-prose-ink");

    const preRule = css.match(/\.depot-prose pre\s*\{[\s\S]*?\}/);
    expect(preRule?.[0]).toContain("--sh-identifier");
    expect(preRule?.[0]).toContain("--sh-keyword");
  });
});
