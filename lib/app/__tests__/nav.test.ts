import { describe, expect, it } from "vitest";

import {
  MOBILE_DOCK_ITEMS,
  SIDEBAR_ACTIVITY_ITEMS,
  SIDEBAR_FIELD_ITEMS,
  isAppNavItemActive,
  isMobileDockItemActive,
} from "@/lib/app/nav";

describe("app navigation configuration", () => {
  it("exposes the 5 mobile dock tabs", () => {
    expect(
      MOBILE_DOCK_ITEMS.map(({ href, label }) => ({ href, label })),
    ).toEqual([
      { href: "/app", label: "Home" },
      { href: "/app/trees", label: "Grid" },
      { href: "/app/plant-tree", label: "Plant" },
      { href: "/app/verify-tree", label: "Verify" },
      { href: "/app/groves", label: "Groves" },
    ]);
  });

  it("exposes the 5 desktop field actions with Living Grid label", () => {
    expect(
      SIDEBAR_FIELD_ITEMS.map(({ href, label }) => ({ href, label })),
    ).toEqual([
      { href: "/app", label: "Home" },
      { href: "/app/trees", label: "Living Grid" },
      { href: "/app/plant-tree", label: "Plant Tree" },
      { href: "/app/verify-tree", label: "Verify Tree" },
      { href: "/app/local-bounty", label: "Local Bounties" },
    ]);
  });

  it("exposes the 8 desktop activity actions including Invite", () => {
    expect(
      SIDEBAR_ACTIVITY_ITEMS.map(({ href, label }) => ({ href, label })),
    ).toEqual([
      { href: "/app/my-trees", label: "My Trees" },
      { href: "/app/rewards", label: "Rewards" },
      { href: "/app/groves", label: "Groves" },
      { href: "/app/my-recommendations", label: "Tree Recommendations" },
      { href: "/app/referrals", label: "Referrals" },
      { href: "/app/invite", label: "Invite" },
      { href: "/app/notifications", label: "Notifications" },
      { href: "/app/settings/appearance", label: "Appearance" },
    ]);
  });
});

describe("isAppNavItemActive", () => {
  it("matches /app only for the exact Home route", () => {
    expect(isAppNavItemActive("/app", "/app")).toBe(true);
    expect(isAppNavItemActive("/app/", "/app")).toBe(true);
    expect(isAppNavItemActive("/app/trees", "/app")).toBe(false);
    expect(isAppNavItemActive("/app/my-trees", "/app")).toBe(false);
  });

  it("matches Trees Map for tree list, tree detail, and report routes", () => {
    expect(isAppNavItemActive("/app/trees", "/app/trees")).toBe(true);
    expect(isAppNavItemActive("/app/trees/", "/app/trees")).toBe(true);
    expect(isAppNavItemActive("/app/trees?status=VERIFIED", "/app/trees")).toBe(
      true,
    );
    expect(isAppNavItemActive("/app/tree/tree-123", "/app/trees")).toBe(true);
    expect(
      isAppNavItemActive("/app/tree/tree-123/report", "/app/trees"),
    ).toBe(true);
    expect(isAppNavItemActive("/app/my-trees", "/app/trees")).toBe(false);
    expect(isAppNavItemActive("/app/trees-archive", "/app/trees")).toBe(false);
  });

  it("matches My Trees only for its own subtree", () => {
    expect(isAppNavItemActive("/app/my-trees", "/app/my-trees")).toBe(true);
    expect(isAppNavItemActive("/app/my-trees/", "/app/my-trees")).toBe(true);
    expect(isAppNavItemActive("/app/my-trees/123", "/app/my-trees")).toBe(true);
    expect(isAppNavItemActive("/app/tree/123", "/app/my-trees")).toBe(false);
    expect(isAppNavItemActive("/app/trees", "/app/my-trees")).toBe(false);
  });

  it("matches Rewards for rewards and legacy exchange archive routes", () => {
    expect(isAppNavItemActive("/app/rewards", "/app/rewards")).toBe(true);
    expect(
      isAppNavItemActive("/app/rewards/bounty-contest/1", "/app/rewards"),
    ).toBe(true);
    expect(
      isAppNavItemActive("/app/exchange/ecosystem", "/app/rewards"),
    ).toBe(true);
    expect(
      isAppNavItemActive("/app/exchange/ecosystem/abc", "/app/rewards"),
    ).toBe(true);
    expect(isAppNavItemActive("/app/exchange", "/app/rewards")).toBe(true);
    expect(isAppNavItemActive("/app/exchange-history", "/app/rewards")).toBe(
      false,
    );
  });

  it("matches Tree Recommendations for recommendations and recommended-tree routes", () => {
    expect(
      isAppNavItemActive(
        "/app/my-recommendations",
        "/app/my-recommendations",
      ),
    ).toBe(true);
    expect(
      isAppNavItemActive(
        "/app/my-recommendations/abc",
        "/app/my-recommendations",
      ),
    ).toBe(true);
    expect(
      isAppNavItemActive("/app/recommended-tree/abc", "/app/my-recommendations"),
    ).toBe(true);
    expect(
      isAppNavItemActive("/app/recommended-tree/abc", "/app/trees"),
    ).toBe(false);
  });

  it("matches Local Bounties for the full bounty subtree", () => {
    expect(
      isAppNavItemActive("/app/local-bounty", "/app/local-bounty"),
    ).toBe(true);
    expect(
      isAppNavItemActive("/app/local-bounty/active", "/app/local-bounty"),
    ).toBe(true);
    expect(
      isAppNavItemActive("/app/local-bounty/create", "/app/local-bounty"),
    ).toBe(true);
    expect(
      isAppNavItemActive(
        "/app/local-bounty/bounty-1/hunt",
        "/app/local-bounty",
      ),
    ).toBe(true);
    expect(
      isAppNavItemActive(
        "/app/local-bounty/creator/user-1",
        "/app/local-bounty",
      ),
    ).toBe(true);
    expect(
      isAppNavItemActive("/app/local-bounty-hunt", "/app/local-bounty"),
    ).toBe(false);
  });

  it.each([
    "/app/plant-tree",
    "/app/verify-tree",
    "/app/referrals",
    "/app/settings/appearance",
  ])("matches exact and nested routes for %s", (href) => {
    expect(isAppNavItemActive(href, href)).toBe(true);
    expect(isAppNavItemActive(`${href}/`, href)).toBe(true);
    expect(isAppNavItemActive(`${href}/nested`, href)).toBe(true);
    expect(isAppNavItemActive(`${href}-extra`, href)).toBe(false);
  });

  it("does not match unrelated routes", () => {
    expect(isAppNavItemActive("/", "/app")).toBe(false);
    expect(isAppNavItemActive("/donate", "/app")).toBe(false);
    expect(isAppNavItemActive("/app/settings", "/app/settings/appearance")).toBe(
      false,
    );
  });
});

describe("isMobileDockItemActive", () => {
  it("highlights Grid on mobile for trees, tree detail, and my-trees routes", () => {
    expect(isMobileDockItemActive("/app/trees", "/app/trees")).toBe(true);
    expect(isMobileDockItemActive("/app/tree/abc", "/app/trees")).toBe(true);
    expect(isMobileDockItemActive("/app/my-trees", "/app/trees")).toBe(true);
    expect(isMobileDockItemActive("/app/my-trees/", "/app/trees")).toBe(true);
  });

  it("keeps the remaining mobile tabs scoped to their own routes", () => {
    expect(isMobileDockItemActive("/app", "/app")).toBe(true);
    expect(isMobileDockItemActive("/app/plant-tree", "/app/plant-tree")).toBe(
      true,
    );
    expect(isMobileDockItemActive("/app/verify-tree", "/app/verify-tree")).toBe(
      true,
    );
    expect(isMobileDockItemActive("/app/groves", "/app/groves")).toBe(true);
    expect(isMobileDockItemActive("/app/groves/my-grove", "/app/groves")).toBe(
      true,
    );
    expect(isMobileDockItemActive("/app/rewards", "/app")).toBe(false);
    expect(isMobileDockItemActive("/app/my-trees", "/app")).toBe(false);
    expect(
      isMobileDockItemActive("/app/local-bounty/active", "/app/groves"),
    ).toBe(false);
  });
});
