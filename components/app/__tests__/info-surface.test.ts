import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/;

describe("reusable info surfaces", () => {
  it("exports InfoPopover, InfoDrawer, and CollapsibleSection from semantic shadcn primitives", () => {
    const source = read("components/app/info-surface.tsx");

    expect(source).toContain('"use client"');
    expect(source).toContain("export function InfoPopover");
    expect(source).toContain("export function InfoDrawer");
    expect(source).toContain("export function CollapsibleSection");

    expect(source).toContain("PopoverContent");
    expect(source).toContain("CredenzaContent");
    expect(source).toContain("CredenzaDescription");
    expect(source).toContain("CredenzaClose");
    expect(source).toContain("GuideProse");
    expect(source).toContain('className="sm:max-w-2xl"');
    expect(source).not.toContain("ContentContainer");

    expect(source).toContain("Accordion");
    expect(source).toContain('type="single"');
    expect(source).toContain("collapsible");
    expect(source).toContain("border-border");
    expect(source).toContain("bg-popover");
    expect(source).toContain("bg-card");
    expect(source).toContain("shadow-none");
    expect(source).toContain('data-icon={triggerLabel ? "inline-start" : undefined}');
    expect(source).toContain('aria-label={triggerLabel ? undefined : label}');
    expect(source).not.toContain("ContentContainer");
    expect(source).not.toContain("space-y-");
    expect(source).not.toContain("space-x-");
    expect(source).not.toMatch(/\bdark:/);
    expect(source).not.toMatch(HEX_COLOR);
  });

  it("themes sonner toasts with Botanical Monograph tokens and Lucide icons", () => {
    const source = read("components/ui/sonner.tsx");

    expect(source).toContain('theme={theme as ToasterProps["theme"]}');
    expect(source).toContain('position="bottom-right"');
    expect(source).toContain("offset={{ bottom: 24, right: 92 }}");
    expect(source).toContain("mobileOffset");

    expect(source).toContain('className="toaster group font-sans"');
    expect(source).toContain("group-[.toaster]:font-sans");
    expect(source).toContain("group-[.toaster]:shadow-none");
    expect(source).toContain("group-[.toaster]:rounded-lg");
    expect(source).toContain("group-[.toaster]:border-border");
    expect(source).toContain("group-[.toaster]:bg-card");
    expect(source).toContain("group-[.toaster]:text-card-foreground");
    expect(source).toContain("group-[.toaster]:border-success/40");
    expect(source).toContain("[&_[data-icon]]:text-success");
    expect(source).toContain("group-[.toaster]:border-destructive/40");
    expect(source).toContain("[&_[data-icon]]:text-destructive");
    expect(source).toContain("group-[.toaster]:border-warning/40");
    expect(source).toContain("[&_[data-icon]]:text-warning");
    expect(source).toContain("group-[.toaster]:border-info/40");
    expect(source).toContain("[&_[data-icon]]:text-info");
    expect(source).toContain("[&_[data-icon]]:text-muted-foreground");
    expect(source).toContain("group-[.toast]:bg-primary");
    expect(source).toContain("group-[.toast]:bg-muted");
    expect(source).toContain("group-[.toast]:text-muted-foreground");

    expect(source).toContain("CheckCircle2");
    expect(source).toContain("CircleAlert");
    expect(source).toContain("TriangleAlert");
    expect(source).toContain("Info");
    expect(source).toContain("Loader2");
    expect(source).toContain("animate-spin");
    expect(source).not.toMatch(HEX_COLOR);
    expect(source).not.toMatch(/\bdark:/);
  });

  it("removes richColors and redundant toast icons in favor of themed sonner defaults", () => {
    const layout = read("app/layout.tsx");
    expect(layout).not.toContain("richColors");
    expect(layout).toContain("<Toaster closeButton />");

    const treeReport = read(
      "app/app/tree/[treeId]/report/_components/tree-report-form.tsx",
    );
    expect(treeReport).not.toContain("icon: <");

    const reportResolution = read(
      "app/app/reports/[id]/_components/report-resolution-form.tsx",
    );
    expect(reportResolution).not.toContain("icon: <");
  });

  it("declutters /app screens with info surfaces and semantic tokens only", () => {
    const surfaces: Array<[string, string]> = [
      [
        "app/app/rewards/_components/rewards-dashboard.tsx",
        "InfoDrawer",
      ],
      ["app/app/rewards/_components/epoch-panel.tsx", "InfoPopover"],
      ["app/app/rewards/_components/account-card.tsx", "InfoPopover"],
      ["app/app/rewards/_components/tranche-claims.tsx", "CollapsibleSection"],
      [
        "app/app/rewards/_components/adoption-bonus-claims.tsx",
        "CollapsibleSection",
      ],
      ["app/app/_components/profile-stats.tsx", "InfoPopover"],
      ["app/app/_components/starter-checklist.tsx", "InfoPopover"],
      [
        "app/app/(geo-needed)/plant-tree/_components/plant-tree-form.tsx",
        "InfoPopover",
      ],
      [
        "app/app/(geo-needed)/local-bounty/create/_components/form-c.tsx",
        "CollapsibleSection",
      ],
      [
        "app/app/(geo-needed)/verify-tree/_components/jury-tab.tsx",
        "CollapsibleSection",
      ],
      [
        "app/app/(geo-needed)/verify-tree/_components/dispute-panel-tab.tsx",
        "InfoPopover",
      ],
      ["app/app/tree/[treeId]/page.tsx", "InfoPopover"],
      [
        "app/app/tree/[treeId]/_component/tree-location-card.tsx",
        "InfoPopover",
      ],
      [
        "app/app/reports/[id]/_components/resolution-form-container.tsx",
        "InfoPopover",
      ],
      [
        "app/app/groves/_components/groves-page-content.tsx",
        "InfoPopover",
      ],
      [
        "app/app/groves/create/_components/create-grove-wizard.tsx",
        "InfoPopover",
      ],
    ];

    for (const [file, surface] of surfaces) {
      const source = read(file);
      expect(source, file).toContain(surface);
      expect(source, file).not.toMatch(HEX_COLOR);
      expect(source, file).not.toMatch(/\bdark:/);
    }

    const trancheClaims = read(
      "app/app/rewards/_components/tranche-claims.tsx",
    );
    expect(trancheClaims).toContain("defaultOpen={hasClaimableItems}");

    const adoptionClaims = read(
      "app/app/rewards/_components/adoption-bonus-claims.tsx",
    );
    expect(adoptionClaims).toContain("defaultOpen={hasClaimableItems}");
  });
});
