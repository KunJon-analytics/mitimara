export type AppNavIcon =
  | "home"
  | "trees"
  | "plant"
  | "verify"
  | "bounty"
  | "my-trees"
  | "rewards"
  | "recommendations"
  | "referrals"
  | "groves"
  | "appearance"
  | "bell";

export type AppNavItem = {
  href: string;
  label: string;
  icon: AppNavIcon;
};

export const MOBILE_DOCK_ITEMS: readonly AppNavItem[] = [
  { href: "/app", label: "Home", icon: "home" },
  { href: "/app/trees", label: "Grid", icon: "trees" },
  { href: "/app/plant-tree", label: "Plant", icon: "plant" },
  { href: "/app/verify-tree", label: "Verify", icon: "verify" },
  { href: "/app/groves", label: "Groves", icon: "groves" },
];

export const SIDEBAR_FIELD_ITEMS: readonly AppNavItem[] = [
  { href: "/app", label: "Home", icon: "home" },
  { href: "/app/trees", label: "Living Grid", icon: "trees" },
  { href: "/app/plant-tree", label: "Plant Tree", icon: "plant" },
  { href: "/app/verify-tree", label: "Verify Tree", icon: "verify" },
  { href: "/app/local-bounty", label: "Local Bounties", icon: "bounty" },
];

export const SIDEBAR_ACTIVITY_ITEMS: readonly AppNavItem[] = [
  { href: "/app/my-trees", label: "My Trees", icon: "my-trees" },
  { href: "/app/rewards", label: "Rewards", icon: "rewards" },
  { href: "/app/groves", label: "Groves", icon: "groves" },
  {
    href: "/app/my-recommendations",
    label: "Tree Recommendations",
    icon: "recommendations",
  },
  { href: "/app/referrals", label: "Referrals", icon: "referrals" },
  { href: "/app/invite", label: "Invite", icon: "referrals" },
  { href: "/app/notifications", label: "Notifications", icon: "bell" },
  {
    href: "/app/settings/appearance",
    label: "Appearance",
    icon: "appearance",
  },
];

function normalizePathname(pathname: string): string {
  const pathOnly = pathname.split(/[?#]/, 1)[0] || "/";
  const withoutTrailingSlash =
    pathOnly.length > 1 ? pathOnly.replace(/\/+$/, "") : pathOnly;
  return withoutTrailingSlash || "/";
}

function matchesPrefix(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function isAppNavItemActive(pathname: string, href: string): boolean {
  const path = normalizePathname(pathname);
  const target = normalizePathname(href);

  switch (target) {
    case "/app":
      return path === "/app";
    case "/app/trees":
      return (
        matchesPrefix(path, "/app/trees") || path.startsWith("/app/tree/")
      );
    case "/app/rewards":
      return (
        matchesPrefix(path, "/app/rewards") ||
        matchesPrefix(path, "/app/exchange")
      );
    case "/app/my-recommendations":
      return (
        matchesPrefix(path, "/app/my-recommendations") ||
        path.startsWith("/app/recommended-tree/")
      );
    default:
      return matchesPrefix(path, target);
  }
}

export function isMobileDockItemActive(
  pathname: string,
  href: string,
): boolean {
  const path = normalizePathname(pathname);
  const target = normalizePathname(href);

  if (target === "/app/trees") {
    return (
      isAppNavItemActive(pathname, href) ||
      matchesPrefix(path, "/app/my-trees")
    );
  }

  return isAppNavItemActive(pathname, href);
}
