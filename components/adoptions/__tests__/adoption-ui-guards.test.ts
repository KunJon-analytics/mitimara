import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(process.cwd(), "components/adoptions");
const TSX_FILES = readdirSync(ROOT)
  .filter((file) => file.endsWith(".tsx"))
  .sort();

const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const STEWARDSHIP_DISCLAIMER =
  "Stewardship sponsorship backs survival check-ins and public tree care. It does not confer legal land or tree ownership.";
const HEX_BREAKDOWN_COPY =
  "100% funds MitiMara's open 70/5/5/20 Revenue Pots (supporting real planters, verifiers, and policing worldwide) and awards a persistent Hex Pi Guardian badge on this neighborhood cell.";

describe("adoption UI component inventory", () => {
  it("ships the expected adoption components", () => {
    expect(TSX_FILES).toEqual(
      expect.arrayContaining([
        "adopt-tree-sheet.tsx",
        "adopt-hex-sheet.tsx",
        "tree-guardians-panel.tsx",
      ]),
    );
  });
});

describe("Botanical Monograph adoption UI guards", () => {
  it.each(TSX_FILES)("%s uses tokens only without forbidden visual patterns", (file) => {
    const source = read(file);

    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/\bdark:/);
    expect(source).not.toMatch(/\bshadow-(?:sm|md|lg|xl|2xl|inner)\b/);
    expect(source).not.toMatch(/\bdrop-shadow\b/);
    expect(source).not.toMatch(/\bbackdrop-blur\b/);
    expect(source).not.toMatch(/\buppercase\b/);
    expect(source).not.toMatch(/\btext-\[(?:[0-9]|1[01])px\]/);
    expect(source).not.toMatch(/\btext-\[0\.\d+rem\]/);
    expect(source).not.toMatch(EMOJI_PATTERN);
  });

  it("states the stewardship-not-ownership disclaimer and 160-character dedication counter", () => {
    const parts = read("adoption-sheet-parts.tsx");
    expect(parts).toContain(STEWARDSHIP_DISCLAIMER);
    expect(parts).toContain("adoptionConfig.maxDedicationLength");
    expect(parts).toContain("maxLength={adoptionConfig.maxDedicationLength}");
    expect(parts).toContain("dedication.length} / {adoptionConfig.maxDedicationLength}");
    expect(read("adopt-tree-sheet.tsx")).toContain("STEWARDSHIP_DISCLAIMER");
    expect(read("adopt-tree-sheet.tsx")).toContain("DedicationAndAnonymousFields");
    expect(read("adopt-hex-sheet.tsx")).toContain("STEWARDSHIP_DISCLAIMER");
    expect(read("adopt-hex-sheet.tsx")).toContain("DedicationAndAnonymousFields");
  });
});

describe("AdoptTreeSheet guards", () => {
  const source = read("adopt-tree-sheet.tsx");

  it("uses Sheet, LoginModal, usePiPayment, and the Pi Browser gate", () => {
    expect(source).toContain("<Sheet");
    expect(source).toContain("<SheetContent");
    expect(source).toContain("LoginModal");
    expect(source).toContain("usePiPayment");
    expect(source).toContain("isPiBrowser");
    expect(source).toContain("PiBrowserPaymentGate");
    expect(source).toContain("PaymentFeedback");
  });

  it("posts the draft with bearer auth and starts ADOPT_TREE Pi payments", () => {
    expect(source).toContain("/api/adoptions/tree");
    expect(source).toContain("Authorization");
    expect(source).toContain("Bearer ${accessToken}");
    expect(source).toContain('type: "ADOPT_TREE"');
    expect(source).toContain("purpose: draft.adoptionId");
    expect(source).toContain("ProofCardShareButton");
    expect(source).toContain("isPublicExactPin={false}");
    expect(source).toContain("router.refresh()");
    expect(source).toContain("onAdopted?.()");
  });

  it("blocks self-adoption and renders the exact split preview and matured disclosure", () => {
    expect(source).toContain("session.id === planterId");
    expect(source).toContain("Planters cannot adopt their own tree.");
    expect(source).toContain("computeTreeAdoptionSplit");
    expect(source).toContain("adoptionConfig.treePresetPi");
    expect(source).toContain("adoptionConfig.treeMinPi");
    expect(source).toContain("adoptionConfig.treeMaxPi");
    expect(source).toContain("potSharePi");
    expect(source).toContain("escrowSharePi");
    expect(source).toContain("remainingStages.length === 0");
    expect(source).toContain(
      "100% flows to MitiMara's open 70/5/5/20 Revenue Pots.",
    );
    expect(source).toContain("isAnonymous");
  });
});

describe("AdoptHexSheet guards", () => {
  const source = read("adopt-hex-sheet.tsx");

  it("uses Sheet, LoginModal, usePiPayment, and the Pi Browser gate", () => {
    expect(source).toContain("<Sheet");
    expect(source).toContain("<SheetContent");
    expect(source).toContain("LoginModal");
    expect(source).toContain("usePiPayment");
    expect(source).toContain("isPiBrowser");
    expect(source).toContain("PiBrowserPaymentGate");
    expect(source).toContain("PaymentFeedback");
  });

  it("posts the draft with bearer auth, starts ADOPT_HEX payments, and shows the exact breakdown", () => {
    expect(source).toContain("/api/adoptions/hex");
    expect(source).toContain("Authorization");
    expect(source).toContain("Bearer ${accessToken}");
    expect(source).toContain('type: "ADOPT_HEX"');
    expect(source).toContain("purpose: draft.adoptionId");
    expect(source).toContain("adoptionConfig.hexPresetPi");
    expect(source).toContain("adoptionConfig.hexMinPi");
    expect(source).toContain("adoptionConfig.hexMaxPi");
    expect(source).toContain(HEX_BREAKDOWN_COPY);
    expect(source).toContain("isAnonymous");
    expect(source).toContain("router.refresh()");
    expect(source).toContain("onAdopted?.()");
  });
});

describe("TreeGuardiansPanel guards", () => {
  const source = read("tree-guardians-panel.tsx");

  it("renders flat hairline timelapse, guardians, badges, and privacy-safe sharing", () => {
    expect(source).toContain("rounded-xl border border-border bg-card");
    expect(source).toContain("tabular-nums");
    expect(source).toContain("text-xs");
    expect(source).toContain("Sprout");
    expect(source).toContain("TreeDeciduous");
    expect(source).toContain("First Guardian");
    expect(source).toContain('<Badge variant="pi">');
    expect(source).toContain("ProofCardShareButton");
    expect(source).toContain("AdoptTreeSheet");
    expect(source).toContain('triggerVariant="outline"');
    expect(source).toContain("isPublicExactPin={false}");
    expect(source).not.toContain("latitude");
    expect(source).not.toContain("longitude");
    expect(source).not.toContain("h3Res9");
  });
});
