import { describe, expect, it } from "vitest";

import { checkVerificationComplete } from "@/lib/tree/is-verification-complete";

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
