import { describe, expect, it } from "vitest";
import { calculateDistance, truncateText } from "@/lib/utils";

describe("calculateDistance", () => {
  it("returns 0 for identical coordinates", () => {
    expect(calculateDistance(6.5244, 3.3792, 6.5244, 3.3792)).toBe(0);
  });

  it("computes ~111.19 km for one degree of longitude at the equator", () => {
    const distance = calculateDistance(0, 0, 0, 1);
    expect(Math.abs(distance - 111.19)).toBeLessThan(0.5);
  });
});

describe("truncateText", () => {
  it("leaves strings within maxLength unchanged", () => {
    expect(truncateText("MitiMara", 10)).toBe("MitiMara");
  });

  it("truncates with default ellipsis ending to exact maxLength", () => {
    const result = truncateText("MitiMara tree", 10);
    expect(result).toBe("MitiMar...");
    expect(result).toHaveLength(10);
  });

  it("truncates with custom ending to exact maxLength", () => {
    const result = truncateText("MitiMara tree", 9, "!");
    expect(result).toBe("MitiMara!");
    expect(result).toHaveLength(9);
  });
});
