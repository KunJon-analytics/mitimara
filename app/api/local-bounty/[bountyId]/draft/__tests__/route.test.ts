import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBountyHuntById: vi.fn(),
  caller: { id: "creator-1" },
}));

vi.mock("@/lib/auth", () => ({
  withCaller:
    <Ctx,>(
      handler: (
        request: NextRequest,
        caller: { id: string },
        context: Ctx,
      ) => Promise<Response>,
    ) =>
    (request: NextRequest, context: Ctx) =>
      handler(request, mocks.caller, context),
}));

vi.mock("@/lib/queries", () => ({
  getBountyHuntById: mocks.getBountyHuntById,
}));

import { GET } from "../route";

const BASE_BOUNTY = {
  id: "bounty-1",
  title: "Secret draft",
  paymentId: null,
  creator: { id: "creator-1", username: "alice" },
};

function makeRequest() {
  return new Request(
    "http://localhost/api/local-bounty/bounty-1/draft",
  ) as unknown as NextRequest;
}

function callGet() {
  return GET(makeRequest(), {
    params: Promise.resolve({ bountyId: "bounty-1" }),
  });
}

describe("GET /api/local-bounty/[bountyId]/draft", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.caller.id = "creator-1";
  });

  it("returns 404 when the bounty does not exist", async () => {
    mocks.getBountyHuntById.mockResolvedValue(null);

    const response = await callGet();

    expect(mocks.getBountyHuntById).toHaveBeenCalledWith("bounty-1");
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found" });
  });

  it("returns 404 for funded bounties", async () => {
    mocks.getBountyHuntById.mockResolvedValue({
      ...BASE_BOUNTY,
      paymentId: "payment-1",
    });

    const response = await callGet();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found" });
  });

  it("returns 404 for another user's draft without leaking details", async () => {
    mocks.getBountyHuntById.mockResolvedValue({
      ...BASE_BOUNTY,
      creator: { id: "someone-else", username: "bob" },
    });

    const response = await callGet();

    expect(response.status).toBe(404);
    const body = await response.text();
    expect(JSON.parse(body)).toEqual({ error: "Not found" });
    expect(body).not.toContain("Secret draft");
  });

  it("returns the draft for its creator", async () => {
    mocks.getBountyHuntById.mockResolvedValue(BASE_BOUNTY);

    const response = await callGet();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(BASE_BOUNTY);
  });
});
