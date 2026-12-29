import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { getTreeStageMeta } from "@/lib/app/status-mappers";
import {
  getPlanterReportLinkAction,
  resolveTreeInfoBadge,
} from "@/lib/app/tree-detail-helpers";

describe("resolveTreeInfoBadge", () => {
  it("renders Flagged with destructive tone instead of a verification badge", () => {
    expect(
      resolveTreeInfoBadge({
        treeStatus: "FLAGGED",
        stageMeta: getTreeStageMeta("FLAGGED"),
        verificationBadge: "90-Day Proven",
      }),
    ).toEqual({
      label: "Flagged",
      tone: "destructive",
      icon: "alert",
    });
  });

  it("uses verification badge labels and tones when the tree is not flagged", () => {
    const stageMeta = getTreeStageMeta("ESTABLISHED");

    expect(
      resolveTreeInfoBadge({
        treeStatus: "ESTABLISHED",
        stageMeta,
        verificationBadge: "90-Day Failed",
      }),
    ).toEqual({
      label: "90-Day Failed",
      tone: "destructive",
      icon: "x-circle",
    });
    expect(
      resolveTreeInfoBadge({
        treeStatus: "ESTABLISHED",
        stageMeta,
        verificationBadge: "1-Year Missed",
      }),
    ).toEqual({
      label: "1-Year Missed",
      tone: "warning",
      icon: "alert",
    });
    expect(
      resolveTreeInfoBadge({
        treeStatus: "ESTABLISHED",
        stageMeta,
        verificationBadge: "90-Day Proven",
      }),
    ).toEqual({
      label: "90-Day Proven",
      tone: "success",
      icon: "badge-check",
    });
  });

  it("falls back to stage metadata when no verification badge exists", () => {
    expect(
      resolveTreeInfoBadge({
        treeStatus: "ESTABLISHED",
        stageMeta: getTreeStageMeta("ESTABLISHED"),
        verificationBadge: null,
      }),
    ).toEqual({
      label: "Established",
      tone: "success",
      icon: "leaf",
    });
  });
});

describe("getPlanterReportLinkAction", () => {
  const stage = "MATURED" as const;

  it("returns null before reportable stages and shows existing reports at any reportable stage", () => {
    expect(
      getPlanterReportLinkAction({
        treeStage: "LISTED",
        report: null,
        isAuthentic: true,
        planterId: "planter-1",
        isLoggedIn: true,
        userId: "outsider-1",
        username: "outsider",
      }),
    ).toBeNull();

    expect(
      getPlanterReportLinkAction({
        treeStage: "FLAGGED",
        report: { id: "report-1" },
        isAuthentic: true,
        planterId: "planter-1",
        isLoggedIn: true,
        userId: "outsider-1",
        username: "outsider",
      }),
    ).toBe("view_report");

    expect(
      getPlanterReportLinkAction({
        treeStage: "FLAGGED",
        report: null,
        isAuthentic: true,
        planterId: "planter-1",
        isLoggedIn: true,
        userId: "outsider-1",
        username: "outsider",
      }),
    ).toBeNull();
  });

  it("allows outsiders to report authentic trees or trees with an authentic milestone", () => {
    expect(
      getPlanterReportLinkAction({
        treeStage: stage,
        report: null,
        isAuthentic: true,
        planterId: "planter-1",
        isLoggedIn: true,
        userId: "outsider-1",
        username: "outsider",
      }),
    ).toBe("report_tree");

    expect(
      getPlanterReportLinkAction({
        treeStage: "ESTABLISHED",
        report: null,
        isAuthentic: false,
        planterId: "planter-1",
        milestones: [
          { status: "VERIFIED_FAKE" },
          { status: "VERIFIED_AUTHENTIC" },
        ],
        isLoggedIn: true,
        userId: "outsider-1",
        username: "outsider",
      }),
    ).toBe("report_tree");

    expect(
      getPlanterReportLinkAction({
        treeStage: "ESTABLISHED",
        report: null,
        isAuthentic: false,
        planterId: "planter-1",
        milestones: [{ status: "VERIFIED_FAKE" }],
        isLoggedIn: true,
        userId: "outsider-1",
        username: "outsider",
      }),
    ).toBeNull();
  });

  it("bars verifiers and logged-out users from the outsider report link", () => {
    expect(
      getPlanterReportLinkAction({
        treeStage: stage,
        report: null,
        isAuthentic: true,
        planterId: "planter-1",
        verifierUsernames: ["outsider", "another-verifier"],
        isLoggedIn: true,
        userId: "outsider-1",
        username: "outsider",
      }),
    ).toBeNull();

    expect(
      getPlanterReportLinkAction({
        treeStage: stage,
        report: null,
        isAuthentic: true,
        planterId: "planter-1",
        isLoggedIn: false,
        userId: null,
        username: null,
      }),
    ).toBeNull();
  });

  it("shows planter contest only for fake trees or fake milestones", () => {
    expect(
      getPlanterReportLinkAction({
        treeStage: "ESTABLISHED",
        report: null,
        isAuthentic: true,
        planterId: "planter-1",
        milestones: [{ status: "VERIFIED_FAKE" }],
        isLoggedIn: true,
        userId: "planter-1",
        username: "planter",
      }),
    ).toBe("contest_verdict");

    expect(
      getPlanterReportLinkAction({
        treeStage: "MATURED",
        report: null,
        isAuthentic: false,
        planterId: "planter-1",
        isLoggedIn: true,
        userId: "planter-1",
        username: "planter",
      }),
    ).toBe("contest_verdict");

    expect(
      getPlanterReportLinkAction({
        treeStage: "MATURED",
        report: null,
        isAuthentic: true,
        planterId: "planter-1",
        milestones: [{ status: "VERIFIED_AUTHENTIC" }],
        isLoggedIn: true,
        userId: "planter-1",
        username: "planter",
      }),
    ).toBeNull();
  });
});

describe("tree detail component wiring", () => {
  const componentDir = path.join(
    process.cwd(),
    "app",
    "app",
    "tree",
    "[treeId]",
    "_component",
  );

  it("uses resolved badge state and forwards milestones to the report link", () => {
    const source = fs.readFileSync(
      path.join(componentDir, "tree-info-card.tsx"),
      "utf8",
    );
    expect(source).toContain("resolveTreeInfoBadge");
    expect(source).toContain("milestones={milestones}");
  });

  it("delegates report link eligibility to the shared helper", () => {
    const source = fs.readFileSync(
      path.join(componentDir, "planter-report-tree-link.tsx"),
      "utf8",
    );
    expect(source).toContain("getPlanterReportLinkAction");
  });
});
