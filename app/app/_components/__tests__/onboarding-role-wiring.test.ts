import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

const compact = (source: string) => source.replace(/\s+/g, " ");

describe("Onboarding role router wiring", () => {
  const routerSource = read("app/app/_components/onboarding-role-router.tsx");
  const checklistSource = read("app/app/_components/starter-checklist.tsx");

  it("routes the SPONSOR option primary CTA to the Living Grid adopt-hex map", () => {
    const sponsorBlock = routerSource.match(
      /role:\s*"SPONSOR"[\s\S]*?secondaryLabel:\s*"[^"]+"/,
    )?.[0];

    expect(sponsorBlock).toBeDefined();
    const href = sponsorBlock?.match(/href:\s*"([^"]+)"/)?.[1];
    expect(href).toBe("/app/trees?view=map&mode=adopt-hex");
    expect(sponsorBlock).toContain('secondaryHref: "/app/groves"');
    expect(sponsorBlock).toContain("Explore Sponsor Groves");
    expect(sponsorBlock).not.toContain("neighborhood hex");
    expect(sponsorBlock).toContain("neighborhood grid cell");
  });

  it('wires "Skip for now" to dismiss_role_router and never dismissStarterChecklist', () => {
    expect(routerSource).toContain("Skip for now");
    expect(routerSource).toContain(
      'updateRoleRouter.mutate("dismiss_role_router")',
    );
    expect(routerSource).not.toContain("dismissStarterChecklist");
    expect(routerSource).not.toContain("useDismissStarterChecklist");
  });

  it('shows "Choose a path" wired to reopen_role_router only after dismissal without a role', () => {
    const flat = compact(checklistSource);

    expect(flat).toContain(
      "const canReopenRoleRouter = Boolean(profile.onboardingState.roleRouterDismissedAt) && !profile.onboardingState.role;",
    );
    expect(checklistSource).toContain("Choose a path");
    expect(checklistSource).toContain(
      'updateRoleRouter.mutate("reopen_role_router")',
    );

    const guardIndex = checklistSource.indexOf("{canReopenRoleRouter ? (");
    const reopenIndex = checklistSource.indexOf(
      'updateRoleRouter.mutate("reopen_role_router")',
    );
    expect(guardIndex).toBeGreaterThan(-1);
    expect(reopenIndex).toBeGreaterThan(guardIndex);
  });
});
