
import { describe, expect, it } from "vitest";

import {
  checkVerificationComplete,
  EDITABLE_TREE_STATUSES,
  getTreeEvidenceAuthorization,
  isTreeVerificationEnded,
  matchesTreeCode,
  VERIFIABLE_TREE_STATUSES,
} from "@/lib/trees/rules";
import type { EvidenceAuthSnapshot } from "@/lib/trees/types";

describe("status constants and verification end predicate", () => {
  it("exposes the editable and verifiable status lists", () => {
    expect(EDITABLE_TREE_STATUSES).toEqual(["PLANTED", "LISTED"]);
    expect(VERIFIABLE_TREE_STATUSES).toEqual(["LISTED", "VERIFYING"]);
  });

  it("treats VERIFIED, PLANTERS_PAID, VERIFIERS_PAID, and MATURED as ended", () => {
    for (const status of [
      "VERIFIED",
      "PLANTERS_PAID",
      "VERIFIERS_PAID",
      "MATURED",
    ] as const) {
      expect(isTreeVerificationEnded(status)).toBe(true);
    }
  });

  it("treats earlier statuses as not ended", () => {
    for (const status of ["PLANTED", "LISTED", "VERIFYING"] as const) {
      expect(isTreeVerificationEnded(status)).toBe(false);
    }
  });
});

describe("checkVerificationComplete", () => {
  it("never mutates the existing submissions array", () => {
    const submissions = Object.freeze([true]) as readonly boolean[];

    expect(() => checkVerificationComplete(submissions, false)).not.toThrow();
    expect(() => checkVerificationComplete(submissions, true)).not.toThrow();
    expect(submissions).toEqual([true]);
  });

  describe("default max = 3", () => {
    it("completes authentic on a second matching true vote", () => {
      expect(checkVerificationComplete([true], true)).toEqual({
        status: "complete",
        result: true,
      });
    });

    it("completes fake on a second matching false vote", () => {
      expect(checkVerificationComplete([false], false)).toEqual({
        status: "complete",
        result: false,
      });
    });

    it("keeps a 1-1 tie incomplete when new vote is false", () => {
      expect(checkVerificationComplete([true], false)).toEqual({
        status: "incomplete",
      });
    });

    it("keeps a 1-1 tie incomplete when new vote is true", () => {
      expect(checkVerificationComplete([false], true)).toEqual({
        status: "incomplete",
      });
    });

    it("completes authentic when a third vote breaks the tie to true", () => {
      expect(checkVerificationComplete([true, false], true)).toEqual({
        status: "complete",
        result: true,
      });
    });

    it("completes fake when a third vote breaks the tie to false", () => {
      expect(checkVerificationComplete([true, false], false)).toEqual({
        status: "complete",
        result: false,
      });
    });
  });

  describe("custom VerificationPolicy", () => {
    it("requires 3 matching votes under maxVerifications = 4", () => {
      expect(
        checkVerificationComplete([true], true, { maxVerifications: 4 }),
      ).toEqual({ status: "incomplete" });
      expect(
        checkVerificationComplete([true, false, true], false, {
          maxVerifications: 4,
        }),
      ).toEqual({ status: "incomplete" });
      expect(
        checkVerificationComplete([true, false, true], true, {
          maxVerifications: 4,
        }),
      ).toEqual({ status: "complete", result: true });
    });

    it("keeps concurrent overflow 2-2 tie incomplete under default max = 3", () => {
      expect(checkVerificationComplete([true, true, false], false)).toEqual({
        status: "incomplete",
      });
    });

    it("rejects invalid maxVerifications with RangeError", () => {
      expect(() =>
        checkVerificationComplete([], true, { maxVerifications: 0 }),
      ).toThrow(RangeError);
    });
  });
});

describe("matchesTreeCode", () => {
  const UUID = "123e4567-e89b-12d3-a456-426614174abc";
  const SUFFIX = "174abc";

  it("accepts a trimmed exact six-character suffix in any case", () => {
    expect(matchesTreeCode(UUID, SUFFIX)).toBe(true);
    expect(matchesTreeCode(UUID, SUFFIX.toUpperCase())).toBe(true);
    expect(matchesTreeCode(UUID, `  ${SUFFIX}  `)).toBe(true);
    expect(matchesTreeCode(UUID.toUpperCase(), ` ${SUFFIX} `)).toBe(true);
  });

  it("accepts the full UUID in any case", () => {
    expect(matchesTreeCode(UUID, UUID)).toBe(true);
    expect(matchesTreeCode(UUID, UUID.toUpperCase())).toBe(true);
    expect(matchesTreeCode(UUID, ` ${UUID.toUpperCase()} `)).toBe(true);
  });

  it("rejects empty, whitespace-only, 1-5 char suffixes, 7-char partials, and wrong chars", () => {
    expect(matchesTreeCode(UUID, "")).toBe(false);
    expect(matchesTreeCode(UUID, "   ")).toBe(false);
    expect(matchesTreeCode(UUID, "a")).toBe(false);
    expect(matchesTreeCode(UUID, "abc")).toBe(false);
    expect(matchesTreeCode(UUID, "4abc")).toBe(false);
    expect(matchesTreeCode(UUID, "74abc")).toBe(false);
    expect(matchesTreeCode(UUID, "6174abc")).toBe(false);
    expect(matchesTreeCode(UUID, UUID.slice(-7))).toBe(false);
    expect(matchesTreeCode(UUID, "174abd")).toBe(false);
    expect(matchesTreeCode("", SUFFIX)).toBe(false);
  });
});

describe("getTreeEvidenceAuthorization", () => {
  const snapshot: EvidenceAuthSnapshot = {
    treeId: "tree-1",
    planterId: "planter-1",
    status: "PLANTED",
    archivedAt: null,
    mediaCount: 0,
  };

  it("rejects a missing tree with 404 not_found", () => {
    expect(getTreeEvidenceAuthorization(null, "planter-1")).toMatchObject({
      ok: false,
      failure: "not_found",
      status: 404,
    });
  });

  it("rejects a non-planter with 403 forbidden before editability checks", () => {
    const result = getTreeEvidenceAuthorization(
      { ...snapshot, archivedAt: new Date(), mediaCount: 2 },
      "outsider-1",
    );
    expect(result).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
  });

  it("rejects archived trees with 409 tree_not_editable", () => {
    expect(
      getTreeEvidenceAuthorization(
        { ...snapshot, archivedAt: new Date() },
        "planter-1",
      ),
    ).toMatchObject({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
    });
  });

  it("rejects VERIFYING trees with 409 tree_not_editable", () => {
    for (const status of [
      "VERIFYING",
      "VERIFIED",
      "PLANTERS_PAID",
      "VERIFIERS_PAID",
      "MATURED",
    ] as const) {
      expect(
        getTreeEvidenceAuthorization(
          { ...snapshot, status },
          "planter-1",
        ),
      ).toMatchObject({
        ok: false,
        failure: "tree_not_editable",
        status: 409,
      });
    }
  });

  it("rejects mediaCount >= 2 with 409 max_evidence_reached", () => {
    expect(
      getTreeEvidenceAuthorization({ ...snapshot, mediaCount: 2 }, "planter-1"),
    ).toMatchObject({
      ok: false,
      failure: "max_evidence_reached",
      status: 409,
    });
    expect(
      getTreeEvidenceAuthorization({ ...snapshot, mediaCount: 3 }, "planter-1"),
    ).toMatchObject({
      ok: false,
      failure: "max_evidence_reached",
      status: 409,
    });
  });

  it("allows PLANTED and LISTED trees with fewer than 2 evidence items", () => {
    for (const status of ["PLANTED", "LISTED"] as const) {
      for (const mediaCount of [0, 1]) {
        expect(
          getTreeEvidenceAuthorization(
            { ...snapshot, status, mediaCount },
            "planter-1",
          ),
        ).toEqual({ ok: true, treeId: "tree-1" });
      }
    }
  });

  it("authorizes a planter with an uploadable milestone even on ESTABLISHED trees at the legacy media cap", () => {
    expect(
      getTreeEvidenceAuthorization(
        {
          ...snapshot,
          status: "ESTABLISHED",
          mediaCount: 2,
          hasUploadableMilestone: true,
        },
        "planter-1",
      ),
    ).toEqual({ ok: true, treeId: "tree-1" });
    expect(
      getTreeEvidenceAuthorization(
        {
          ...snapshot,
          status: "LISTED",
          mediaCount: 5,
          hasUploadableMilestone: true,
        },
        "planter-1",
      ),
    ).toEqual({ ok: true, treeId: "tree-1" });
  });

  it("still rejects archived trees and non-planters before the milestone bypass", () => {
    expect(
      getTreeEvidenceAuthorization(
        {
          ...snapshot,
          archivedAt: new Date(),
          hasUploadableMilestone: true,
        },
        "planter-1",
      ),
    ).toMatchObject({
      ok: false,
      failure: "tree_not_editable",
      status: 409,
    });
    expect(
      getTreeEvidenceAuthorization(
        {
          ...snapshot,
          status: "ESTABLISHED",
          hasUploadableMilestone: true,
        },
        "outsider-1",
      ),
    ).toMatchObject({
      ok: false,
      failure: "forbidden",
      status: 403,
    });
  });
});
