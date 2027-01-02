import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { adoptionConfig } from "@/config/rules";
import { MOBILE_DOCK_ITEMS, SIDEBAR_ACTIVITY_ITEMS } from "@/lib/app/nav";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

const EDITED_UI_FILES = [
  "components/marketing/layout/marketing-nav-links.tsx",
  "components/marketing/layout/marketing-menu.tsx",
  "components/app/user-nav.tsx",
  "app/app/_components/quick-links.tsx",
  "app/app/(geo-needed)/local-bounty/_components/bounty-nav-tabs.tsx",
  "app/app/_components/onboarding-role-router.tsx",
  "app/(marketing)/trees/_components/public-trees-content.tsx",
] as const;

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe("Phase 5 discovery navigation", () => {
  it("keeps MOBILE_DOCK_ITEMS at exactly 5 tabs", () => {
    expect(MOBILE_DOCK_ITEMS).toHaveLength(5);
    expect(MOBILE_DOCK_ITEMS.map(({ href }) => href)).toEqual([
      "/app",
      "/app/trees",
      "/app/plant-tree",
      "/app/verify-tree",
      "/app/groves",
    ]);
  });

  it("makes /app/groves discoverable from workspace navigation", () => {
    expect(
      SIDEBAR_ACTIVITY_ITEMS.some(({ href }) => href === "/app/groves"),
    ).toBe(true);

    expect(read("components/app/user-nav.tsx")).toContain(
      '<Link href="/app/groves">Sponsor Groves</Link>',
    );
    expect(read("app/app/_components/quick-links.tsx")).toContain(
      '{ href: "/app/groves", label: "Sponsor Groves", icon: Trees }',
    );
    expect(
      read("app/app/(geo-needed)/local-bounty/_components/bounty-nav-tabs.tsx"),
    ).toContain('{ href: "/app/groves", label: "Groves" }');
  });

  it("makes /groves discoverable across public navigation and the Trees map", () => {
    expect(
      read("components/marketing/layout/marketing-nav-links.tsx"),
    ).toContain('{ href: "/groves", label: "Groves" }');
    expect(read("components/marketing/layout/marketing-menu.tsx")).toContain(
      '{ href: "/groves", label: "Groves" }',
    );
    expect(read("components/marketing/layout/marketing-footer.tsx")).toContain(
      '<FooterLink href="/groves" label="Groves" />',
    );

    const trees = read(
      "app/(marketing)/trees/_components/public-trees-content.tsx",
    );
    expect(trees).toContain('href="/groves"');
    expect(trees).toContain("Explore Sponsor Groves");
  });

  it("surfaces Tree and Hex adoption links and config-driven ranges", () => {
    const quickLinks = read("app/app/_components/quick-links.tsx");
    expect(quickLinks).toContain("HeartHandshake");
    expect(quickLinks).toContain(
      '{ href: "/app/trees?view=map&mode=adopt-hex", label: "Adopt a Tree / Hex", icon: HeartHandshake }',
    );

    const trees = read(
      "app/(marketing)/trees/_components/public-trees-content.tsx",
    );
    expect(trees).toContain("adoptionConfig");
    expect(trees).toContain("adoptionConfig.treeMinPi");
    expect(trees).toContain("adoptionConfig.treeMaxPi");
    expect(trees).toContain("adoptionConfig.hexMinPi");
    expect(trees).toContain("adoptionConfig.hexMaxPi");
    expect(trees).toContain("Hex Guardian");
    expect(trees).toContain("tabular-nums");

    const adoptionDiscovery = read(
      "app/(marketing)/donate/_components/adoption-discovery.tsx",
    );
    expect(adoptionDiscovery).toContain('id="adopt"');
    expect(adoptionDiscovery).toContain("adoptionConfig.treeMinPi");
    expect(adoptionDiscovery).toContain("adoptionConfig.treeMaxPi");
    expect(adoptionDiscovery).toContain("adoptionConfig.hexMinPi");
    expect(adoptionDiscovery).toContain("adoptionConfig.hexMaxPi");
    expect(adoptionDiscovery).toContain('href="/groves"');
    expect(adoptionDiscovery).toContain("Explore Sponsor Groves");

    const onboarding = read("app/app/_components/onboarding-role-router.tsx");
    expect(onboarding).toContain("adoptionConfig");
    expect(onboarding).toContain("adoptionConfig.treeMinPi");
    expect(onboarding).toContain("adoptionConfig.treeMaxPi");
    expect(onboarding).toContain("adoptionConfig.hexMinPi");
    expect(onboarding).toContain("adoptionConfig.hexMaxPi");
    expect(onboarding).toContain("70/5/5/20");
    expect(onboarding).toContain("Sponsor Grove");
    expect(onboarding).toMatch(/adopt a verified tree/i);
    expect(onboarding).toContain(
      'href: "/app/trees?view=map&mode=adopt-hex"',
    );
    expect(onboarding).toContain('secondaryHref: "/app/groves"');
  });

  it("keeps adoptable ranges within configured bounds", () => {
    expect(adoptionConfig.treeMinPi).toBeLessThan(adoptionConfig.treeMaxPi);
    expect(adoptionConfig.hexMinPi).toBeLessThan(adoptionConfig.hexMaxPi);
  });
});

describe("Phase 5 discovery Botanical Monograph guards", () => {
  it.each(EDITED_UI_FILES)(
    "%s uses tokens only with no hexes, dark: overrides, or emoji",
    (file) => {
      const source = read(file);

      expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source).not.toMatch(/\bdark:/);
      expect(source).not.toMatch(EMOJI_PATTERN);
    },
  );
});
