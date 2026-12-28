import { describe, expect, it } from "vitest";

import { formatPiAmount } from "../rewards-format";

describe("formatPiAmount", () => {
  it("returns 0.00 for zero, negative, and non-finite values", () => {
    expect(formatPiAmount(0)).toBe("0.00");
    expect(formatPiAmount(-1)).toBe("0.00");
    expect(formatPiAmount(Number.NaN)).toBe("0.00");
    expect(formatPiAmount(Number.POSITIVE_INFINITY)).toBe("0.00");
  });

  it("preserves sub-cent stroop precision instead of rounding up to 0.01", () => {
    expect(formatPiAmount(0.005)).toBe("0.005");
    expect(formatPiAmount(0.0099999)).toBe("0.0099999");
    expect(formatPiAmount(0.0000001)).toBe("0.0000001");
  });

  it("formats standard amounts with at most four decimals", () => {
    expect(formatPiAmount(0.01)).toBe("0.01");
    expect(formatPiAmount(1.25)).toBe("1.25");
    expect(formatPiAmount(1.23456)).toBe("1.2346");
  });
});
