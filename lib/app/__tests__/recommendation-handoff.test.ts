import { describe, expect, it } from "vitest";

import {
  buildPlantTreeRecommendationHref,
  evaluateRecommendedSiteMismatch,
  parsePlantTreeRecommendationParams,
  RECOMMENDATION_SITE_MISMATCH_KM,
} from "@/lib/app/recommendation-handoff";
import { sanitizeRecommendationErrorDisplay } from "@/lib/app/status-mappers";

describe("buildPlantTreeRecommendationHref", () => {
  it("returns the bare path when no species or valid coordinates are provided", () => {
    expect(buildPlantTreeRecommendationHref({})).toBe("/app/plant-tree");
    expect(
      buildPlantTreeRecommendationHref({
        species: "   ",
        latitude: null,
        longitude: null,
      }),
    ).toBe("/app/plant-tree");
  });

  it("trims and encodes species and formats valid coordinates to six decimals", () => {
    expect(
      buildPlantTreeRecommendationHref({
        species: "  Moringa oleifera ",
        latitude: -1.2921,
        longitude: 36.8219,
      }),
    ).toBe("/app/plant-tree?species=Moringa+oleifera&lat=-1.292100&lng=36.821900");
  });

  it("clamps species to 120 characters after trimming", () => {
    const longSpecies = `  ${"A".repeat(150)}  `;
    const href = buildPlantTreeRecommendationHref({ species: longSpecies });

    expect(href).toBe(`/app/plant-tree?species=${"A".repeat(120)}`);
  });

  it.each([
    { latitude: -1.2921, longitude: null },
    { latitude: 10, longitude: undefined },
    { latitude: Number.NaN, longitude: 36.8219 },
    { latitude: Number.POSITIVE_INFINITY, longitude: 36.8219 },
    { latitude: 91, longitude: 36.8219 },
    { latitude: -1.2921, longitude: 181 },
  ])("omits invalid or partial coordinates %o", (coords) => {
    const href = buildPlantTreeRecommendationHref({
      species: "Moringa",
      latitude: coords.latitude,
      longitude: coords.longitude,
    });

    expect(href).toBe("/app/plant-tree?species=Moringa");
  });
});

describe("parsePlantTreeRecommendationParams", () => {
  it("returns an empty object when params are absent", () => {
    expect(parsePlantTreeRecommendationParams({})).toEqual({});
  });

  it("parses trimmed species and valid coordinates", () => {
    expect(
      parsePlantTreeRecommendationParams({
        species: "  Moringa  ",
        lat: "-1.2921",
        lng: "36.8219",
      }),
    ).toEqual({
      initialSpecies: "Moringa",
      recommendedCoordinates: { latitude: -1.2921, longitude: 36.8219 },
    });
  });

  it("uses the first value when params are arrays", () => {
    expect(
      parsePlantTreeRecommendationParams({
        species: ["Moringa", "Baobab"],
        lat: ["-1.2921", "0"],
        lng: ["36.8219", "0"],
      }),
    ).toEqual({
      initialSpecies: "Moringa",
      recommendedCoordinates: { latitude: -1.2921, longitude: 36.8219 },
    });
  });

  it("clamps species to 120 characters and omits blank species", () => {
    expect(
      parsePlantTreeRecommendationParams({ species: `  ${"B".repeat(150)}  ` }),
    ).toEqual({ initialSpecies: "B".repeat(120) });
    expect(parsePlantTreeRecommendationParams({ species: "   " })).toEqual({});
  });

  it("accepts exact coordinate boundaries", () => {
    expect(
      parsePlantTreeRecommendationParams({ lat: "90", lng: "-180" }),
    ).toEqual({
      recommendedCoordinates: { latitude: 90, longitude: -180 },
    });
  });

  it.each([
    [{ lat: "10", lng: "" }],
    [{ lat: "10" }],
    [{ lat: "   ", lng: "36" }],
    [{ lat: "NaN", lng: "36" }],
    [{ lat: "Infinity", lng: "36" }],
    [{ lat: "91", lng: "36" }],
    [{ lat: "-91", lng: "36" }],
    [{ lat: "10", lng: "181" }],
    [{ lat: "10", lng: "-181" }],
    [{ lat: "10abc", lng: "36" }],
  ])("rejects partial or invalid coordinates %o", (params) => {
    expect(parsePlantTreeRecommendationParams(params)).toEqual({});
  });
});

describe("evaluateRecommendedSiteMismatch", () => {
  const recommended = { latitude: -1.2921, longitude: 36.8219 };

  it("exports a 10 km default threshold", () => {
    expect(RECOMMENDATION_SITE_MISMATCH_KM).toBe(10);
  });

  it("reports zero distance and no mismatch for the same point", () => {
    const result = evaluateRecommendedSiteMismatch({
      recommended,
      current: recommended,
    });

    expect(result.distanceKm).toBeCloseTo(0, 5);
    expect(result.isMismatch).toBe(false);
  });

  it("does not flag sites within the 10 km threshold", () => {
    const current = { latitude: -1.33, longitude: 36.8219 };
    const result = evaluateRecommendedSiteMismatch({ recommended, current });

    expect(result.distanceKm).toBeGreaterThan(4);
    expect(result.distanceKm).toBeLessThan(5);
    expect(result.isMismatch).toBe(false);
  });

  it("flags sites beyond 10 km", () => {
    const current = { latitude: -1.5, longitude: 36.8219 };
    const result = evaluateRecommendedSiteMismatch({ recommended, current });

    expect(result.distanceKm).toBeGreaterThan(10);
    expect(result.isMismatch).toBe(true);
  });

  it("honors a custom threshold", () => {
    const current = { latitude: -1.35, longitude: 36.8219 };
    const result = evaluateRecommendedSiteMismatch({
      recommended,
      current,
      thresholdKm: 5,
    });

    expect(result.distanceKm).toBeGreaterThan(5);
    expect(result.isMismatch).toBe(true);
  });
});

describe("sanitizeRecommendationErrorDisplay", () => {
  it.each([null, undefined, "", "   ", "\n\t"])(
    "returns null for blank input %o",
    (raw) => {
      expect(sanitizeRecommendationErrorDisplay(raw)).toBeNull();
    },
  );

  it("returns null for the generic failure message", () => {
    expect(
      sanitizeRecommendationErrorDisplay(
        "We couldn't generate a tree recommendation right now. Please try again later.",
      ),
    ).toBeNull();
    expect(
      sanitizeRecommendationErrorDisplay(
        "  We couldn't generate a tree recommendation right now. Please try again later.  ",
      ),
    ).toBeNull();
  });

  it("returns null for messages longer than 200 characters", () => {
    expect(sanitizeRecommendationErrorDisplay("x".repeat(201))).toBeNull();
    expect(sanitizeRecommendationErrorDisplay("x".repeat(200))).toBe(
      "x".repeat(200),
    );
  });

  it.each([
    ["multiline", "First line\nSecond line"],
    ["carriage return", "First line\rSecond line"],
    ["URL", "See https://provider.example/error for details"],
    ["JSON braces", '{"error":"upstream failed"}'],
    ["stack frame", "Error occurred at generateText (worker.ts:42:9)"],
    ["TypeError", "TypeError: cannot read properties"],
    ["Prisma error", "PrismaClientKnownRequestError: record missing"],
    ["Prisma mention", "Prisma failed to update recommendation"],
    ["Prisma code", "Operation failed with P2025"],
    ["status code", "Upstream returned status code 500"],
    ["HTTP 429", "Provider returned 429"],
    ["network error", "ECONNRESET while contacting model"],
    ["timeout", "Request failed with ETIMEDOUT"],
    ["DNS", "ENOTFOUND provider host"],
    ["api key", "Missing api_key for provider"],
    ["token", "Invalid bearer token supplied"],
    ["provider name", "openrouter rejected the prompt"],
    ["provider name", "nanogpt returned an error"],
    ["provider name", "unsplash lookup failed"],
    ["inngest", "inngest dispatch failed"],
  ])("returns null for %s", (_label, raw) => {
    expect(sanitizeRecommendationErrorDisplay(raw)).toBeNull();
  });

  it("returns trimmed plain messages when safe", () => {
    expect(
      sanitizeRecommendationErrorDisplay(
        "  No suitable tree species matched this location.  ",
      ),
    ).toBe("No suitable tree species matched this location.");
    expect(
      sanitizeRecommendationErrorDisplay("The location is not in a supported region."),
    ).toBe("The location is not in a supported region.");
  });
});
