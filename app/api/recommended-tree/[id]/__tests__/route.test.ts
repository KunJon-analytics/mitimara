import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCompletedTreeRecommendation: vi.fn(),
  caller: { id: "owner-1", isAdmin: false },
}));

vi.mock("@/lib/auth", () => ({
  withCaller:
    <Ctx,>(
      handler: (
        request: NextRequest,
        caller: { id: string; isAdmin: boolean },
        context: Ctx,
      ) => Promise<Response>,
    ) =>
    (request: NextRequest, context: Ctx) =>
      handler(request, mocks.caller, context),
}));

vi.mock("@/lib/queries", () => ({
  getCompletedTreeRecommendation: mocks.getCompletedTreeRecommendation,
}));

import { GET } from "../route";

function makeTree(overrides: Record<string, unknown> = {}) {
  return {
    id: "rec-1",
    userId: "owner-1",
    status: "COMPLETED",
    commonName: "Moringa",
    scientificName: "Moringa oleifera",
    description: "Fast-growing drought-tolerant tree.",
    imageUrl: "https://example.com/moringa.jpg",
    plantingSeason: "Spring",
    plantingDepth: "2 cm",
    spacing: "3 m",
    wateringNeeds: "Low",
    sunlightNeeds: "Full sun",
    soilRequirements: "Well-drained",
    growthRate: "Fast",
    matureHeight: "6 m",
    matureWidth: "4 m",
    recommendedClimate: "Tropical savanna",
    nativeToRegion: true,
    indigenousUses: "Leaves and pods",
    carbonSequestration: "Moderate",
    wildlifeValue: "Pollinators",
    otherBenefits: "Shade",
    recommendationReason: "Matches local rainfall.",
    latitude: -1.2921,
    longitude: 36.8219,
    ...overrides,
  };
}

function makeRequest() {
  return new Request(
    "http://localhost/api/recommended-tree/rec-1",
  ) as unknown as NextRequest;
}

function callGet(id = "rec-1") {
  return GET(makeRequest(), {
    params: Promise.resolve({ id }),
  });
}

describe("GET /api/recommended-tree/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.caller.id = "owner-1";
    mocks.caller.isAdmin = false;
  });

  it("returns 404 for a blank id without querying", async () => {
    const response = await callGet("   ");

    expect(mocks.getCompletedTreeRecommendation).not.toHaveBeenCalled();
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found" });
  });

  it("returns 404 when the recommendation does not exist", async () => {
    mocks.getCompletedTreeRecommendation.mockResolvedValue(null);

    const response = await callGet();

    expect(mocks.getCompletedTreeRecommendation).toHaveBeenCalledWith("rec-1");
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found" });
  });

  it("trims the id before querying", async () => {
    mocks.getCompletedTreeRecommendation.mockResolvedValue(makeTree());

    const response = await callGet("  rec-1  ");

    expect(mocks.getCompletedTreeRecommendation).toHaveBeenCalledWith("rec-1");
    expect(response.status).toBe(200);
  });

  it("returns 404 for another user's recommendation without leaking details", async () => {
    mocks.caller.id = "someone-else";
    mocks.getCompletedTreeRecommendation.mockResolvedValue(makeTree());

    const response = await callGet();

    expect(response.status).toBe(404);
    const body = await response.text();
    expect(JSON.parse(body)).toEqual({ error: "Not found" });
    expect(body).not.toContain("Moringa");
    expect(body).not.toContain("Tropical savanna");
    expect(body).not.toContain("-1.2921");
    expect(body).not.toContain("36.8219");
  });

  it("returns the owner's recommendation with userId stripped", async () => {
    mocks.getCompletedTreeRecommendation.mockResolvedValue(makeTree());

    const response = await callGet();

    expect(response.status).toBe(200);
    const body = await response.json();
    const expected: Record<string, unknown> = { ...makeTree() };
    delete expected.userId;
    expect(body).toEqual(expected);
    expect(body).not.toHaveProperty("userId");
    expect(body).not.toHaveProperty("localNurseries");
  });

  it("allows an admin caller to read another user's recommendation with userId stripped", async () => {
    mocks.caller.id = "admin-1";
    mocks.caller.isAdmin = true;
    mocks.getCompletedTreeRecommendation.mockResolvedValue(makeTree());

    const response = await callGet();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).not.toHaveProperty("userId");
    expect(body.commonName).toBe("Moringa");
    expect(body.recommendedClimate).toBe("Tropical savanna");
  });
});
