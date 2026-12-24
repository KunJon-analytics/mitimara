import { describe, expect, it } from "vitest";

import {
  parseCoordinates,
  parseLatitude,
  parseLongitude,
} from "@/lib/validations/location";

describe("coordinate string parsing", () => {
  const malformedValues = [
    "",
    "   ",
    "10junk",
    "0x10",
    "Infinity",
    "-Infinity",
    "NaN",
    "1e2",
    "12,34",
  ];

  it.each(malformedValues)("rejects malformed latitude %j", (value) => {
    expect(parseLatitude(value)).toBeNull();
  });

  it.each(malformedValues)("rejects malformed longitude %j", (value) => {
    expect(parseLongitude(value)).toBeNull();
  });

  it("rejects missing values", () => {
    expect(parseLatitude(null)).toBeNull();
    expect(parseLatitude(undefined)).toBeNull();
    expect(parseLongitude(null)).toBeNull();
    expect(parseLongitude(undefined)).toBeNull();
  });

  it("rejects out-of-range latitude", () => {
    expect(parseLatitude("90.0001")).toBeNull();
    expect(parseLatitude("-90.0001")).toBeNull();
    expect(parseLatitude("91")).toBeNull();
  });

  it("rejects out-of-range longitude", () => {
    expect(parseLongitude("180.0001")).toBeNull();
    expect(parseLongitude("-180.0001")).toBeNull();
    expect(parseLongitude("181")).toBeNull();
  });

  it("accepts valid signed decimal coordinates", () => {
    expect(parseLatitude("0")).toBe(0);
    expect(parseLatitude("-12.34")).toBe(-12.34);
    expect(parseLatitude("90")).toBe(90);
    expect(parseLatitude("-90")).toBe(-90);

    expect(parseLongitude("0")).toBe(0);
    expect(parseLongitude("-12.34")).toBe(-12.34);
    expect(parseLongitude("180")).toBe(180);
    expect(parseLongitude("-180")).toBe(-180);
  });

  it("parses coordinate pairs only when both values are valid", () => {
    expect(parseCoordinates("-12.34", "56.78")).toEqual({
      latitude: -12.34,
      longitude: 56.78,
    });
    expect(parseCoordinates("10junk", "56.78")).toBeNull();
    expect(parseCoordinates("-12.34", "  ")).toBeNull();
    expect(parseCoordinates(null, "56.78")).toBeNull();
    expect(parseCoordinates("-12.34", null)).toBeNull();
  });
});
