import { describe, expect, it } from "vitest";

import {
  getTreeReportAuthorization,
  type ReportableTree,
  type Reporter,
} from "@/app/app/tree/[treeId]/report/authorization";

const PLANTER: Reporter = { id: "planter-1", policingPoints: 5 };
const VERIFIER: Reporter = { id: "verifier-1", policingPoints: 5 };
const OUTSIDER: Reporter = { id: "outsider-1", policingPoints: 5 };

function makeTree(overrides: Partial<NonNullable<ReportableTree>> = {}): ReportableTree {
  return {
    isAuthentic: true,
    planter: { id: "planter-1" },
    verifications: [{ verifierId: "verifier-1" }],
    report: null,
    ...overrides,
  };
}

describe("getTreeReportAuthorization precedence", () => {
  it("denies a missing tree before checking the user", () => {
    expect(getTreeReportAuthorization(null, null)).toEqual({
      canReport: false,
      reason: "Tree not found",
    });
  });

  it("denies an already reported tree before checking the user", () => {
    expect(
      getTreeReportAuthorization(
        makeTree({ report: { id: "report-1" } }),
        null,
      ),
    ).toEqual({
      canReport: false,
      reason: "This tree has already been reported",
    });
  });

  it("denies a missing user before checking policing points", () => {
    expect(getTreeReportAuthorization(makeTree(), null)).toEqual({
      canReport: false,
      reason: "User not found",
    });
  });

  it("denies a user with insufficient policing points", () => {
    expect(
      getTreeReportAuthorization(makeTree(), {
        id: "outsider-1",
        policingPoints: 0,
      }),
    ).toEqual({
      canReport: false,
      reason: "You don't have enough policing points (minimum 1 required)",
    });
  });
});

describe("getTreeReportAuthorization authentic trees", () => {
  it("denies the planter", () => {
    expect(getTreeReportAuthorization(makeTree(), PLANTER)).toEqual({
      canReport: false,
      reason: "You cannot report a tree you planted or verified",
    });
  });

  it("denies a verifier", () => {
    expect(getTreeReportAuthorization(makeTree(), VERIFIER)).toEqual({
      canReport: false,
      reason: "You cannot report a tree you planted or verified",
    });
  });

  it("allows an unrelated user", () => {
    expect(getTreeReportAuthorization(makeTree(), OUTSIDER)).toEqual({
      canReport: true,
      reason: null,
    });
  });
});

describe("getTreeReportAuthorization fake trees", () => {
  it("allows the planter to contest", () => {
    expect(
      getTreeReportAuthorization(makeTree({ isAuthentic: false }), PLANTER),
    ).toEqual({
      canReport: true,
      reason: null,
    });
  });

  it("denies a verifier", () => {
    expect(
      getTreeReportAuthorization(makeTree({ isAuthentic: false }), VERIFIER),
    ).toEqual({
      canReport: false,
      reason: "Only the tree planter can contest a tree marked as fake",
    });
  });

  it("denies an unrelated user", () => {
    expect(
      getTreeReportAuthorization(makeTree({ isAuthentic: false }), OUTSIDER),
    ).toEqual({
      canReport: false,
      reason: "Only the tree planter can contest a tree marked as fake",
    });
  });
});
