import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

const compact = (source: string) => source.replace(/\s+/g, " ");

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe("Field actions quick links", () => {
  const source = read("app/app/_components/quick-links.tsx");
  const flat = compact(source);

  it("moves stake and share rules into an InfoPopover helper", () => {
    expect(source.startsWith('"use client"')).toBe(true);
    expect(source).toContain(
      'import { InfoPopover } from "@/components/app/info-surface";',
    );
    expect(source).toContain("<InfoPopover");
    expect(source).toContain('label="How field action stakes and shares work"');
    expect(source).toContain('title="Stakes, refills, and Pi shares"');
    expect(source).toContain('triggerLabel="Stakes & shares"');
    expect(source).toContain('docsHref="/docs/verification-and-survival"');
    expect(source).toContain('docsLabel="Verification and survival"');
    expect(source).toContain('align="end"');
  });

  it("keeps compact one-line card copy and drops the trailing rules paragraph", () => {
    expect(flat).toContain(
      "Pin a real tree with live photos to earn Pi shares.",
    );
    expect(flat).toContain(
      "Walk within {verificationV2Config.maxPhysicalVerifyMeters} m of a nearby tree and snap a fresh photo.",
    );
    expect(source).not.toContain("Want the exact rules?");
    expect(source).not.toContain('href="/docs/verification-and-survival"');
  });

  it("keeps every config-interpolated stake, refill, share, and cycle rule", () => {
    const tokens = [
      "trustTierConfig.baseStakes.PLANTING",
      "trustTierConfig.baseStakes.LOCAL_VERIFY",
      "operationalPointsConfig.plantingRefill",
      "operationalPointsConfig.verifyRefill",
      "epochShareWeights.planting",
      "epochShareWeights.localVerifyPlanting",
      "epochShareWeights.localVerifySurvival",
      "epochEconomyConfig.epochDurationDays",
      "verificationV2Config.maxPhysicalVerifyMeters",
    ];

    for (const token of tokens) {
      expect(source).toContain(token);
    }

    const popoverStart = source.indexOf("<InfoPopover");
    const popoverEnd = source.indexOf("</InfoPopover>");
    expect(popoverStart).toBeGreaterThan(-1);
    expect(popoverEnd).toBeGreaterThan(popoverStart);

    const popoverBody = source.slice(popoverStart, popoverEnd);
    for (const token of tokens.slice(0, 7)) {
      expect(popoverBody).toContain(token);
    }
    expect(popoverBody).toContain("epochEconomyConfig.epochDurationDays");
  });

  it("uses Botanical Monograph tokens only without hexes, dark overrides, or emoji", () => {
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/\bdark:/);
    expect(source).not.toMatch(EMOJI_PATTERN);
    expect(source).not.toMatch(/\bshadow-(?:sm|md|lg|xl|2xl|inner)\b/);
    expect(source).not.toMatch(/\buppercase\b/);
  });
});
