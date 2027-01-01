import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { getLegalPosts } from "../utils";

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
    terms: "2026-12-31",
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

describe("content country-count hygiene", () => {
  it("contains zero hardcoded 29 countries references across content/", () => {
    const contentRoot = resolve(process.cwd(), "content");
    const offenders = collectFiles(contentRoot).filter((file) =>
      readFileSync(file, "utf8").includes("29 countries"),
    );

    expect(offenders).toEqual([]);
  });
});
