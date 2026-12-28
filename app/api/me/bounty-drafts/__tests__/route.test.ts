import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDraftBountiesByCreator: vi.fn(),
  caller: { id: "creator-1" },
}));

vi.mock("@/lib/auth", () => ({
  withCaller:
    (
      handler: (
        request: NextRequest,
        caller: { id: string },
      ) => Promise<Response>,
    ) =>
    (request: NextRequest) =>
      handler(request, mocks.caller),
}));

vi.mock("@/lib/queries", () => ({
  getDraftBountiesByCreator: mocks.getDraftBountiesByCreator,
}));

import { GET } from "../route";

describe("GET /api/me/bounty-drafts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.caller.id = "creator-1";
  });

  it("returns the authenticated caller's drafts", async () => {
    const drafts = [
      {
        id: "bounty-1",
        title: "Secret draft",
        paymentId: null,
      },
    ];
    mocks.getDraftBountiesByCreator.mockResolvedValue(drafts);

    const response = await GET(
      new Request("http://localhost/api/me/bounty-drafts") as unknown as NextRequest,
      undefined,
    );

    expect(mocks.getDraftBountiesByCreator).toHaveBeenCalledWith("creator-1");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(drafts);
  });
});
