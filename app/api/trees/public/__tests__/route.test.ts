import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getTreesPage: vi.fn(),
}));

vi.mock("@/lib/queries", () => ({
  getTreesPage: mocks.getTreesPage,
}));

import { GET } from "../route";

describe("GET /api/trees/public", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getTreesPage.mockResolvedValue({
      trees: [],
      hasMore: false,
      nextOffset: 0,
      totalMatching: 0,
    });
  });

  it("forwards stage, bounties, range, and pagination params and returns page metadata", async () => {
    mocks.getTreesPage.mockResolvedValue({
      trees: [{ id: "t1" }],
      hasMore: true,
      nextOffset: 25,
      totalMatching: 50,
    });

    const response = await GET(
      new Request(
        "http://localhost/api/trees/public?limit=24&offset=1&stage=needs_check&bounties=1&range=30d&sort=distance&lat=6.5&lng=3.4&radius=50&query=oak",
      ),
    );

    expect(response.status).toBe(200);
    expect(mocks.getTreesPage).toHaveBeenCalledWith({
      limit: 24,
      offset: 1,
      query: "oak",
      status: null,
      stage: "needs_check",
      activeBountiesOnly: true,
      timeRange: "30d",
      sortBy: "distance",
      latitude: 6.5,
      longitude: 3.4,
      radius: 50,
    });
    await expect(response.json()).resolves.toEqual({
      trees: [{ id: "t1" }],
      hasMore: true,
      nextOffset: 25,
      totalMatching: 50,
    });
  });

  it("maps legacy status and default params cleanly", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/trees/public?status=VERIFYING&bounties=0&range=all",
      ),
    );
    expect(response.status).toBe(200);
    expect(mocks.getTreesPage).toHaveBeenCalledWith({
      limit: 24,
      offset: 0,
      query: null,
      status: "VERIFYING",
      stage: undefined,
      activeBountiesOnly: false,
      timeRange: "all",
      sortBy: undefined,
      latitude: null,
      longitude: null,
      radius: undefined,
    });
  });
});
