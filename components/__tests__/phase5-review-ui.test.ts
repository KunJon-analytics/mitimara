import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

describe("Phase 5 tri-model review UI polish guards", () => {
  it("uses tabular-nums and size-4 icons on all three live Grove count badges", () => {
    const source = read("app/(marketing)/groves/[slug]/page.tsx");
    expect(source).toContain('<Badge variant="outline" className="tabular-nums">');
    expect(source).toContain('<Badge variant="neutral" className="tabular-nums">');
    expect(source).toContain('<Badge variant="pi" className="tabular-nums">');
    expect(source).toContain('<Hexagon className="size-4" aria-hidden="true" />');
    expect(source).toContain('<Target className="size-4" aria-hidden="true" />');
  });

  it("exposes a first-screen Adopt this Tree CTA that opens the adoption sheet", () => {
    const source = read("app/(marketing)/trees/[treeId]/page.tsx");
    expect(source).toContain("AdoptTreeSheet");
    expect(source).toContain("Adopt this Tree");
    expect(source).toContain('id="tree-guardians"');
    expect(source).toContain("isAdoptable ? (");
    expect(source).not.toContain('href="#tree-guardians"');
  });

  it("lets sponsors choose Light or Dark theme for the copied preview embed snippet", () => {
    const source = read(
      "app/app/groves/[slug]/_components/grove-embed-snippet.tsx",
    );
    expect(source).toContain("SegmentedControl");
    expect(source).toContain("SegmentedControlItem");
    expect(source).toContain('useState<EmbedTheme>("light")');
    expect(source).toContain("?theme=${theme}");
    expect(source).toContain("Light");
    expect(source).toContain("Dark");
    expect(source).not.toContain("?theme=light`");
  });

  it("associates the disabled Create Grove button with the Trust Score alert", () => {
    const source = read("app/app/groves/_components/groves-page-content.tsx");
    expect(source).toContain("TRUST_SCORE_ALERT_ID");
    expect(source).toContain("aria-describedby={TRUST_SCORE_ALERT_ID}");
    expect(source).toContain("id={TRUST_SCORE_ALERT_ID}");
  });
});
