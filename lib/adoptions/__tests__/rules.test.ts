import { latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";

import {
  computeTreeAdoptionSplit,
  determineRemainingSurvivalStages,
  validateHexAdoptionDraft,
  validateTreeAdoptionDraft,
} from "../rules";
import type { TreeAdoptionTarget } from "../types";

const STROOPS = 1e7;

function stroops(amount: number): number {
  return Math.round(amount * STROOPS);
}

const validTree: TreeAdoptionTarget = {
  id: "tree-1",
  planterId: "planter-1",
  status: "ESTABLISHED",
  isAuthentic: true,
  archivedAt: null,
  milestones: [{ stage: "PLANTING", status: "VERIFIED_AUTHENTIC" }],
};

const VALID_RES8 = latLngToCell(6.5, 3.3, 8);

describe("computeTreeAdoptionSplit", () => {
  it("splits 1 Pi into 10% pots and 50/50 across both remaining survival stages", () => {
    const split = computeTreeAdoptionSplit(1, [
      "SURVIVAL_90D",
      "SURVIVAL_365D",
    ]);

    expect(split.potSharePi).toBe(0.1);
    expect(split.escrowSharePi).toBe(0.9);
    expect(split.stageAmounts).toEqual([
      { stage: "SURVIVAL_90D", amountPi: 0.45 },
      { stage: "SURVIVAL_365D", amountPi: 0.45 },
    ]);
    expect(stroops(split.potSharePi) + stroops(split.escrowSharePi)).toBe(
      stroops(split.amountPi),
    );
  });

  it("conserves every stroop on fractional Pi amounts and routes remainder to SURVIVAL_365D", () => {
    const amount = 1.2345678;
    const split = computeTreeAdoptionSplit(amount, [
      "SURVIVAL_90D",
      "SURVIVAL_365D",
    ]);

    expect(stroops(split.potSharePi)).toBe(Math.floor(stroops(amount) * 0.1));
    expect(stroops(split.potSharePi) + stroops(split.escrowSharePi)).toBe(
      stroops(amount),
    );
    const [s90, s365] = split.stageAmounts;
    expect(stroops(s90.amountPi) + stroops(s365.amountPi)).toBe(
      stroops(split.escrowSharePi),
    );
    expect(stroops(s365.amountPi)).toBeGreaterThanOrEqual(
      stroops(s90.amountPi),
    );
  });

  it("gives 100% of escrow to SURVIVAL_365D when only the 1-year stage remains", () => {
    const split = computeTreeAdoptionSplit(2, ["SURVIVAL_365D"]);

    expect(split.potSharePi).toBe(0.2);
    expect(split.escrowSharePi).toBe(1.8);
    expect(split.stageAmounts).toEqual([
      { stage: "SURVIVAL_365D", amountPi: 1.8 },
    ]);
  });

  it("routes 100% to open pots when no survival stages remain (MATURED tree)", () => {
    const split = computeTreeAdoptionSplit(5, []);

    expect(split.potSharePi).toBe(5);
    expect(split.escrowSharePi).toBe(0);
    expect(split.stageAmounts).toEqual([]);
  });

  it("normalizes duplicate stages and keeps canonical stage order", () => {
    const split = computeTreeAdoptionSplit(2, [
      "SURVIVAL_365D",
      "SURVIVAL_90D",
      "SURVIVAL_365D",
    ]);

    expect(split.stageAmounts.map((item) => item.stage)).toEqual([
      "SURVIVAL_90D",
      "SURVIVAL_365D",
    ]);
  });
});

describe("determineRemainingSurvivalStages", () => {
  it("returns both survival stages when no milestones are settled", () => {
    expect(
      determineRemainingSurvivalStages([
        { stage: "PLANTING", status: "VERIFIED_AUTHENTIC" },
      ]),
    ).toEqual(["SURVIVAL_90D", "SURVIVAL_365D"]);
  });

  it("drops stages already settled authentic or fake", () => {
    expect(
      determineRemainingSurvivalStages([
        { stage: "SURVIVAL_90D", status: "VERIFIED_AUTHENTIC" },
      ]),
    ).toEqual(["SURVIVAL_365D"]);
    expect(
      determineRemainingSurvivalStages([
        { stage: "SURVIVAL_90D", status: "VERIFIED_FAKE" },
        { stage: "SURVIVAL_365D", status: "VERIFIED_AUTHENTIC" },
      ]),
    ).toEqual([]);
  });

  it("keeps stages still awaiting evidence or in flight", () => {
    expect(
      determineRemainingSurvivalStages([
        { stage: "SURVIVAL_90D", status: "AWAITING_EVIDENCE" },
        { stage: "SURVIVAL_365D", status: "OPEN_JURY" },
      ]),
    ).toEqual(["SURVIVAL_90D", "SURVIVAL_365D"]);
  });

  it("returns no remaining stages for a MATURED tree", () => {
    expect(
      determineRemainingSurvivalStages([], "MATURED"),
    ).toEqual([]);
  });
});

describe("validateTreeAdoptionDraft", () => {
  it("accepts a valid adoption and returns preview split fields", () => {
    const result = validateTreeAdoptionDraft({
      adopterUserId: "adopter-1",
      tree: validTree,
      amountPi: 2,
      dedication: "  For the next generation  ",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.treeId).toBe("tree-1");
    expect(result.dedication).toBe("For the next generation");
    expect(result.split.potSharePi).toBe(0.2);
    expect(result.split.escrowSharePi).toBe(1.8);
  });

  it("rejects self-adoption strictly", () => {
    const result = validateTreeAdoptionDraft({
      adopterUserId: "planter-1",
      tree: validTree,
      amountPi: 1,
      dedication: null,
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("self_adoption");
    expect(result.status).toBe(403);
  });

  it("rejects missing, archived, unauthenticated, pending, and fake-planting trees", () => {
    const cases: Array<TreeAdoptionTarget | null> = [
      null,
      { ...validTree, archivedAt: new Date("2026-01-01T00:00:00Z") },
      { ...validTree, isAuthentic: false },
      { ...validTree, status: "PLANTED", isAuthentic: false },
      { ...validTree, status: "FLAGGED" },
      {
        ...validTree,
        milestones: [{ stage: "PLANTING", status: "VERIFIED_FAKE" }],
      },
    ];
    for (const tree of cases) {
      const result = validateTreeAdoptionDraft({
        adopterUserId: "adopter-1",
        tree,
        amountPi: 2,
        dedication: "",
      });
      expect(result.ok).toBe(false);
    }
  });

  it("enforces tree bounds and at most 7 decimal places", () => {
    for (const amountPi of [0.99, 5.01, Number.NaN, 1.12345678]) {
      const result = validateTreeAdoptionDraft({
        adopterUserId: "adopter-1",
        tree: validTree,
        amountPi,
        dedication: null,
      });
      expect(result.ok).toBe(false);
    }
  });

  it("enforces trimmed dedication length cap of 160 characters", () => {
    const ok = validateTreeAdoptionDraft({
      adopterUserId: "adopter-1",
      tree: validTree,
      amountPi: 1,
      dedication: ` ${"a".repeat(160)} `,
    });
    expect(ok.ok).toBe(true);

    const tooLong = validateTreeAdoptionDraft({
      adopterUserId: "adopter-1",
      tree: validTree,
      amountPi: 1,
      dedication: "a".repeat(161),
    });
    expect(tooLong.ok).toBe(false);
  });

  it("routes a matured tree's adoption to 100% open pots", () => {
    const result = validateTreeAdoptionDraft({
      adopterUserId: "adopter-1",
      tree: { ...validTree, status: "MATURED" },
      amountPi: 5,
      dedication: null,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.split.potSharePi).toBe(5);
    expect(result.split.escrowSharePi).toBe(0);
    expect(result.split.stageAmounts).toEqual([]);
  });
});

describe("validateHexAdoptionDraft", () => {
  it("accepts a valid Res-8 H3 cell and bounds amount", () => {
    const result = validateHexAdoptionDraft({
      h3Res8: VALID_RES8,
      amountPi: 10,
      dedication: "  Guardians of the canopy ",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.h3Res8).toBe(VALID_RES8);
    expect(result.amountPi).toBe(10);
    expect(result.dedication).toBe("Guardians of the canopy");
  });

  it("rejects invalid cells, non-8 resolutions, bounds, decimals, and dedication overflow", () => {
    const wrongResolution = latLngToCell(6.5, 3.3, 7);
    const base = {
      h3Res8: VALID_RES8,
      amountPi: 5,
      dedication: null,
    };
    expect(validateHexAdoptionDraft({ ...base, h3Res8: "not-an-h3" }).ok).toBe(
      false,
    );
    expect(
      validateHexAdoptionDraft({ ...base, h3Res8: wrongResolution }).ok,
    ).toBe(false);
    for (const amountPi of [4.99, 20.01, Number.NaN, 10.12345678]) {
      expect(validateHexAdoptionDraft({ ...base, amountPi }).ok).toBe(false);
    }
    expect(
      validateHexAdoptionDraft({ ...base, dedication: "x".repeat(161) }).ok,
    ).toBe(false);
  });
});
