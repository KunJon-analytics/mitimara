import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { buildAdoptionProofIdentity } from "@/lib/adoptions/share-identity";

describe("buildAdoptionProofIdentity", () => {
  it("never leaks the adopter username or referral for anonymous adoptions", () => {
    expect(
      buildAdoptionProofIdentity({
        isAnonymous: true,
        username: "secret-adopter",
      }),
    ).toEqual({
      guardianName: "Anonymous Guardian",
      referrerUsername: null,
    });
  });

  it("normalizes the public username for non-anonymous adoptions", () => {
    expect(
      buildAdoptionProofIdentity({
        isAnonymous: false,
        username: " @alice ",
      }),
    ).toEqual({
      guardianName: "@alice",
      referrerUsername: "alice",
    });
    expect(
      buildAdoptionProofIdentity({ isAnonymous: false, username: null }),
    ).toEqual({ guardianName: null, referrerUsername: null });
  });
});

describe("adoption sheet anonymous share wiring", () => {
  it.each([
    "components/adoptions/adopt-tree-sheet.tsx",
    "components/adoptions/adopt-hex-sheet.tsx",
  ])("%s stores submitted.isAnonymous and derives share identity from it", (file) => {
    const source = readFileSync(resolve(process.cwd(), file), "utf8");
    expect(source).toContain("isAnonymous,");
    expect(source).toContain("submitted.isAnonymous");
    expect(source).toContain("buildAdoptionProofIdentity");
    expect(source).toContain("referrerUsername={");
  });
});

describe("adoption UI review guards", () => {
  const root = resolve(process.cwd(), "components/adoptions");
  const read = (file: string) => readFileSync(resolve(root, file), "utf8");

  it("raises preset Pi buttons to a 44px touch target with tabular numerals", () => {
    const source = read("adoption-sheet-parts.tsx");
    expect(source).toContain('className="min-h-11 flex-1 tabular-nums"');
    expect(source).not.toContain("min-h-10 flex-1 tabular-nums");
  });

  it("renders a disabled self-adoption trigger with an inline explanation for the Tree planter", () => {
    const panel = read("tree-guardians-panel.tsx");
    const sheet = read("adopt-tree-sheet.tsx");
    expect(panel).toContain("session.id === planterId");
    expect(panel).toContain("Planters cannot adopt their own tree.");
    expect(panel).toContain("isSelfPlanter");
    expect(sheet).toContain("session.id === props.planterId");
    expect(sheet).toContain("SELF_ADOPTION_MESSAGE");
  });
});
