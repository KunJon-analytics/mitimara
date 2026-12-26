import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const TREE_DETAIL_DIR = path.join(
  process.cwd(),
  "app",
  "(marketing)",
  "trees",
  "[treeId]",
);

const readTreeDetailFile = (...segments: string[]) =>
  fs.readFileSync(path.join(TREE_DETAIL_DIR, ...segments), "utf8");

describe("public tree detail evidence image lightbox", () => {
  const pageSource = readTreeDetailFile("page.tsx");
  const componentPath = path.join(
    TREE_DETAIL_DIR,
    "_components",
    "evidence-image-lightbox.tsx",
  );
  const componentExists = fs.existsSync(componentPath);
  const componentSource = componentExists
    ? fs.readFileSync(componentPath, "utf8")
    : "";

  it("renders EvidenceImageLightbox for IMAGE evidence instead of a broken download link", () => {
    expect(pageSource).toMatch(
      /import\s*\{\s*EvidenceImageLightbox\s*\}\s*from\s*["']\.\/_components\/evidence-image-lightbox["']/,
    );

    const evidenceMapStart = pageSource.indexOf("tree.mediaEvidence.map");
    expect(evidenceMapStart).toBeGreaterThan(-1);
    const evidenceSection = pageSource.slice(evidenceMapStart);
    expect(evidenceSection).toContain("<EvidenceImageLightbox");
    expect(evidenceSection).toMatch(/url=\{evidence\.url\}/);
    expect(evidenceSection).toMatch(/evidence\.type\s*===\s*"IMAGE"/);
    expect(evidenceSection).not.toMatch(/<a[\s>]/);
    expect(evidenceSection).not.toMatch(/<img[\s>]/);

    expect(pageSource).not.toContain("Open Full Image");
    expect(pageSource).not.toContain("target=\"_blank\"");
    expect(pageSource).not.toMatch(/href=\{evidence\.url\}/);
    expect(pageSource).not.toMatch(/\bExternalLink\b/);
  });

  it("defines a client EvidenceImageLightbox component using Radix Dialog without links or downloads", () => {
    expect(componentExists).toBe(true);
    expect(componentSource.trimStart().startsWith("\"use client\"")).toBe(true);
    expect(componentSource).toMatch(
      /from\s*["']@\/components\/ui\/dialog["']/,
    );
    expect(componentSource).not.toMatch(/<a[\s>]/);
    expect(componentSource).not.toContain("target=\"_blank\"");
    expect(componentSource).not.toMatch(/\bdownload\s*=/);
    expect(componentSource).not.toMatch(/\bhref=\{?url\}?/);
  });

  it("opens the lightbox from thumbnail and button triggers with type=button", () => {
    expect(componentSource).toContain("View Full Image");
    expect(componentSource).toContain("Maximize2");
    expect(componentSource.match(/type="button"/g)?.length ?? 0).toBeGreaterThanOrEqual(
      2,
    );
  });

  it("renders the full image inline with object-contain and a graceful onError fallback", () => {
    expect(componentSource).toMatch(/<img[\s\S]*?src=\{url\}/);
    expect(componentSource).toContain("object-contain");
    expect(componentSource).toContain("onError");
    expect(componentSource).toContain("setLoadError(true)");
    expect(componentSource).toContain("This image could not be loaded.");
  });

  it("resets loadError when the url changes or the dialog opens", () => {
    expect(componentSource).toMatch(
      /useEffect\s*\(\s*\(\)\s*=>\s*\{\s*setLoadError\(false\);\s*\},\s*\[url\]\s*\)/,
    );
    expect(componentSource).toContain("onOpenChange");
    expect(componentSource.match(/setLoadError\(false\)/g)?.length ?? 0).toBeGreaterThanOrEqual(
      2,
    );
  });

  it("uses theme-adaptive bg-card and text-card-foreground on DialogContent", () => {
    const dialogContentMatch = componentSource.match(
      /<DialogContent\b[^>]*>/,
    );
    expect(dialogContentMatch).not.toBeNull();
    const dialogContentTag = dialogContentMatch?.[0] ?? "";
    expect(dialogContentTag).toContain("bg-card");
    expect(dialogContentTag).toContain("text-card-foreground");
    expect(dialogContentTag).not.toContain("#09271f");
  });
});
