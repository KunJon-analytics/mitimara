import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  createUniqueHeadingId,
  extractDocHeadings,
  getLegalPosts,
  parseFrontmatter,
  slugifyHeading,
} from "../utils";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

function collectFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const fullPath = join(dir, entry);
    return statSync(fullPath).isDirectory()
      ? collectFiles(fullPath)
      : [fullPath];
  });
}

describe("MDX frontmatter updatedAt", () => {
  const expectedUpdatedAt: Record<string, string> = {
    terms: "2027-01-02",
    privacy: "2027-01-01",
  };

  it("parses updatedAt on legal posts while preserving publishedAt", () => {
    const legal = getLegalPosts();

    for (const slug of ["terms", "privacy"]) {
      const post = legal.find((entry) => entry.slug === slug);
      expect(post).toBeDefined();
      expect(post?.metadata.publishedAt).toBe("2025-01-14");
      expect(post?.metadata.updatedAt).toBe(expectedUpdatedAt[slug]);
    }
  });

  it("legal MDX files declare updatedAt and updated footer dates", () => {
    for (const slug of ["terms", "privacy"]) {
      const source = read(`content/legal/${slug}.mdx`);
      expect(source).toContain(`updatedAt: "${expectedUpdatedAt[slug]}"`);
      expect(source).toContain('publishedAt: "2025-01-14"');
      expect(source).toContain(expectedUpdatedAt[slug]);
    }
  });
});

describe("legal content wording", () => {
  it.each(["terms", "privacy"])(
    "%s.mdx avoids legacy Pi Browser Wallet and dangling EU jurisdiction wording",
    (slug) => {
      const source = read(`content/legal/${slug}.mdx`);
      expect(source).not.toContain("Pi Browser Wallet");
      expect(source).not.toContain("EU laws");
      expect(source).not.toContain("courts in that location");
    },
  );

  it("terms.mdx includes the informal resolution and applicable law section", () => {
    const source = read("content/legal/terms.mdx");
    expect(source).toContain("Informal Resolution & Applicable Law");
    expect(source).toContain("Dispute Panel");
    expect(source).toContain("good-faith informal resolution");
  });
});

describe("frontmatter parsing", () => {
  it("keeps colons inside values and strips matching surrounding quotes", () => {
    const source = [
      "---",
      'title: "Rule: colon test"',
      "summary: Plain: with colon",
      "order: '1'",
      "---",
      "",
      "Body text",
    ].join("\n");

    const { metadata, content } = parseFrontmatter(source);

    expect(metadata.title).toBe("Rule: colon test");
    expect(metadata.summary).toBe("Plain: with colon");
    expect(metadata.order).toBe("1");
    expect(content).toBe("Body text");
  });
});

describe("heading extraction", () => {
  it("slugifies headings deterministically", () => {
    expect(slugifyHeading("Points & Rewards")).toBe("points-and-rewards");
    expect(slugifyHeading("The 10% Deposit Tax")).toBe("the-10-deposit-tax");
  });

  it("extracts h2 and h3 headings, strips inline markdown, and skips code fences", () => {
    const markdown = [
      "# Document title",
      "## Plain **Bold** and *Italic*",
      "### `code` and [Link Label](/docs/example)",
      "```md",
      "## Ignored inside backtick fence",
      "```",
      "~~~",
      "### Ignored inside tilde fence",
      "~~~",
      "## Duplicate",
      "## Duplicate",
      "### Duplicate",
    ].join("\n");

    expect(extractDocHeadings(markdown)).toEqual([
      { id: "plain-bold-and-italic", text: "Plain Bold and Italic", level: 2 },
      { id: "code-and-link-label", text: "code and Link Label", level: 3 },
      { id: "duplicate", text: "Duplicate", level: 2 },
      { id: "duplicate-2", text: "Duplicate", level: 2 },
      { id: "duplicate-3", text: "Duplicate", level: 3 },
    ]);
  });

  it("deduplicates repeated heading slugs with numeric suffixes", () => {
    const headings = extractDocHeadings(
      ["## Same", "## Same", "## Same", "### Same"].join("\n"),
    );

    expect(headings.map((heading) => heading.id)).toEqual([
      "same",
      "same-2",
      "same-3",
      "same-4",
    ]);
  });

  it("shifts a subsequent h2 slug when an intervening h4 uses the same heading text", () => {
    expect(
      extractDocHeadings(["# Doc title", "#### Foo", "## Foo"].join("\n")),
    ).toEqual([{ id: "foo-2", text: "Foo", level: 2 }]);
  });

  it("matches the shared slug allocator across all heading levels, indentation, images, and entities", () => {
    const markdown = [
      "# Doc title",
      "## Foo",
      "#### Foo",
      "## Foo",
      "### `Code` &amp; More",
      "   ## Indented ![Alt text](/img.png) Heading",
      "##### Foo",
      "## Foo",
    ].join("\n");

    const headings = extractDocHeadings(markdown);
    expect(headings).toEqual([
      { id: "foo", text: "Foo", level: 2 },
      { id: "foo-3", text: "Foo", level: 2 },
      { id: "code-and-more", text: "Code & More", level: 3 },
      {
        id: "indented-heading",
        text: "Indented Heading",
        level: 2,
      },
      { id: "foo-5", text: "Foo", level: 2 },
    ]);

    const seen = new Map<string, number>();
    const sharedIds = [
      "Foo",
      "Foo",
      "Foo",
      "Code & More",
      "Indented Heading",
      "Foo",
      "Foo",
    ].map((text) => createUniqueHeadingId(slugifyHeading(text), seen));
    expect(sharedIds).toEqual([
      "foo",
      "foo-2",
      "foo-3",
      "code-and-more",
      "indented-heading",
      "foo-4",
      "foo-5",
    ]);
  });
});

describe("content country-count hygiene", () => {
  it("contains zero hardcoded 29 countries references across content/", () => {
    const contentRoot = resolve(process.cwd(), "content");
    const offenders = collectFiles(contentRoot).filter((file) =>
      readFileSync(file, "utf8").includes("29 countries"),
    );

    expect(offenders).toEqual([]);
  });
});
