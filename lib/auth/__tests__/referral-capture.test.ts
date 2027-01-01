import { describe, expect, it } from "vitest";

import {
  REFERRAL_CODE_MAX_LENGTH,
  normalizeReferralCode,
  resolveEffectiveReferral,
  resolveReferralToPersist,
} from "@/lib/auth/referral-capture";

describe("referral capture helpers", () => {
  it("normalizes referral codes with the 64-character cap", () => {
    expect(REFERRAL_CODE_MAX_LENGTH).toBe(64);
    expect(normalizeReferralCode("  alice  ")).toBe("alice");
    expect(normalizeReferralCode("")).toBeUndefined();
    expect(normalizeReferralCode("   ")).toBeUndefined();
    expect(normalizeReferralCode(null)).toBeUndefined();

    const longCode = "a".repeat(100);
    expect(normalizeReferralCode(longCode)).toHaveLength(64);
    expect(normalizeReferralCode(longCode)).toBe("a".repeat(64));
  });

  it("skips persisting a URL ?ref= while the session is logged in", () => {
    expect(
      resolveReferralToPersist({
        isLoggedIn: true,
        rawUrlReferral: "attacker-referrer",
      }),
    ).toBeUndefined();
    expect(
      resolveReferralToPersist({
        isLoggedIn: false,
        rawUrlReferral: ` ${"r".repeat(80)} `,
      }),
    ).toBe("r".repeat(64));
    expect(
      resolveReferralToPersist({
        isLoggedIn: false,
        rawUrlReferral: "alice",
      }),
    ).toBe("alice");
  });

  it("caps explicit login referrals and preserves precedence over URL and storage", () => {
    const longExplicit = "e".repeat(90);
    expect(
      resolveEffectiveReferral({
        explicitReferral: ` ${longExplicit} `,
        urlReferral: "url-ref",
        storedReferral: "stored-ref",
      }),
    ).toBe("e".repeat(64));

    expect(
      resolveEffectiveReferral({
        explicitReferral: "  ",
        urlReferral: "url-ref",
        storedReferral: "stored-ref",
      }),
    ).toBe("url-ref");

    expect(
      resolveEffectiveReferral({
        explicitReferral: null,
        urlReferral: "",
        storedReferral: "s".repeat(70),
      }),
    ).toBe("s".repeat(64));
    expect(resolveEffectiveReferral({})).toBeUndefined();
  });
});
