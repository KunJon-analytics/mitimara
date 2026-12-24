import { describe, expect, it } from "vitest";

import {
  CUTOFF_VERIFICATIONS,
  MIN_EXCHANGE_POINTS,
  PLANTER_ECOSYSTEM_REWARD,
  POLICING_REWARDS,
  VERIFIER_ECOSYSTEM_REWARD,
  getVerificationQuorum,
  localBountyLogicConfig,
  subscriptionConfig,
  treeLogicConfig,
} from "@/config/rules";

describe("getVerificationQuorum", () => {
  it("returns a strict majority for odd and even verification caps", () => {
    expect(getVerificationQuorum(1)).toBe(1);
    expect(getVerificationQuorum(2)).toBe(2);
    expect(getVerificationQuorum(3)).toBe(2);
    expect(getVerificationQuorum(4)).toBe(3);
    expect(getVerificationQuorum(5)).toBe(3);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "throws RangeError for invalid maxVerifications %s",
    (invalid) => {
      expect(() => getVerificationQuorum(invalid)).toThrow(RangeError);
    },
  );
});

describe("derived domain constants", () => {
  it("computes derived values from the frozen configs", () => {
    expect(CUTOFF_VERIFICATIONS).toBe(2);
    expect(POLICING_REWARDS).toBe(2);
    expect(MIN_EXCHANGE_POINTS).toBe(110);
    expect(PLANTER_ECOSYSTEM_REWARD).toBe(30);
    expect(VERIFIER_ECOSYSTEM_REWARD).toBe(6);
  });
});

describe("frozen config objects", () => {
  it("freezes every config object", () => {
    expect(Object.isFrozen(subscriptionConfig)).toBe(true);
    expect(Object.isFrozen(treeLogicConfig)).toBe(true);
    expect(Object.isFrozen(localBountyLogicConfig)).toBe(true);
  });
});
