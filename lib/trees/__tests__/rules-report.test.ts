
import { describe, expect, it } from "vitest";

import {
  evaluateTreeReportEligibility,
  getTreeReportAuthorization,
} from "@/lib/trees/rules";
import type { TreeFailure } from "@/lib/trees/types";

import {
  OUTSIDER_REPORTER as OUTSIDER,
  PLANTER_REPORTER as PLANTER,
  VERIFIER_REPORTER as VERIFIER,
  makeReportableTree,
} from "./fixtures";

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
        makeReportableTree({ report: { id: "report-1" } }),
        null,
      ),
    ).toEqual({
      canReport: false,
      reason: "This tree has already been reported",
    });
  });

  it("denies a missing user before checking policing points", () => {
    expect(getTreeReportAuthorization(makeReportableTree(), null)).toEqual({
      canReport: false,
      reason: "User not found",
    });
  });

  it("denies a user with insufficient policing points", () => {
    expect(
      getTreeReportAuthorization(makeReportableTree(), {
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
    expect(getTreeReportAuthorization(makeReportableTree(), PLANTER)).toEqual({
      canReport: false,
      reason: "You cannot report a tree you planted or verified",
    });
  });

  it("denies a verifier", () => {
    expect(getTreeReportAuthorization(makeReportableTree(), VERIFIER)).toEqual({
      canReport: false,
      reason: "You cannot report a tree you planted or verified",
    });
  });

  it("allows an unrelated user", () => {
    expect(getTreeReportAuthorization(makeReportableTree(), OUTSIDER)).toEqual({
      canReport: true,
      reason: null,
    });
  });
});

describe("getTreeReportAuthorization fake trees", () => {
  it("allows the planter to contest", () => {
    expect(
      getTreeReportAuthorization(
        makeReportableTree({ isAuthentic: false }),
        PLANTER,
      ),
    ).toEqual({
      canReport: true,
      reason: null,
    });
  });

  it("denies a verifier", () => {
    expect(
      getTreeReportAuthorization(
        makeReportableTree({ isAuthentic: false }),
        VERIFIER,
      ),
    ).toEqual({
      canReport: false,
      reason: "Only the tree planter can contest a tree marked as fake",
    });
  });

  it("denies an unrelated user", () => {
    expect(
      getTreeReportAuthorization(
        makeReportableTree({ isAuthentic: false }),
        OUTSIDER,
      ),
    ).toEqual({
      canReport: false,
      reason: "Only the tree planter can contest a tree marked as fake",
    });
  });
});

describe("evaluateTreeReportEligibility", () => {
  it("rejects a missing tree with a typed 404 failure", () => {
    const result = evaluateTreeReportEligibility(null, OUTSIDER);
    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("rejects non-MATURED trees with a typed failure", () => {
    const result = evaluateTreeReportEligibility(
      { ...makeReportableTree(), status: "LISTED" },
      OUTSIDER,
    );
    expect(result).toEqual({
      ok: false,
      failure: "forbidden",
      status: 403,
      message: "Only matured trees can be reported",
    } satisfies TreeFailure);
  });

  it("rejects archived trees with a typed failure", () => {
    const result = evaluateTreeReportEligibility(
      {
        ...makeReportableTree(),
        status: "MATURED",
        archivedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
      OUTSIDER,
    );
    expect(result).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("accepts a matured authentic tree reported by an outsider", () => {
    expect(
      evaluateTreeReportEligibility(
        { ...makeReportableTree(), status: "MATURED", archivedAt: null },
        OUTSIDER,
      ),
    ).toEqual({ ok: true, kind: "outsider_report" });
  });

  it("accepts a matured fake tree contested by its planter", () => {
    expect(
      evaluateTreeReportEligibility(
        {
          ...makeReportableTree({ isAuthentic: false }),
          status: "MATURED",
          archivedAt: null,
        },
        PLANTER,
      ),
    ).toEqual({ ok: true, kind: "planter_contest" });
  });

  it("propagates authorization denials with typed failures and exact copy", () => {
    expect(
      evaluateTreeReportEligibility(
        {
          ...makeReportableTree(),
          status: "MATURED",
          archivedAt: null,
          report: { id: "report-1" },
        },
        OUTSIDER,
      ),
    ).toEqual({
      ok: false,
      failure: "already_reported",
      status: 409,
      message: "This tree has already been reported",
    } satisfies TreeFailure);

    expect(
      evaluateTreeReportEligibility(
        { ...makeReportableTree(), status: "MATURED", archivedAt: null },
        { id: "outsider-1", policingPoints: 0 },
      ),
    ).toEqual({
      ok: false,
      failure: "insufficient_policing_points",
      status: 400,
      message: "You don't have enough policing points (minimum 1 required)",
    } satisfies TreeFailure);

    expect(
      evaluateTreeReportEligibility(
        { ...makeReportableTree(), status: "MATURED", archivedAt: null },
        VERIFIER,
      ),
    ).toEqual({
      ok: false,
      failure: "forbidden",
      status: 403,
      message: "You cannot report a tree you planted or verified",
    } satisfies TreeFailure);
  });
});
