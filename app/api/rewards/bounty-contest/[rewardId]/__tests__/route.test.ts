import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getParticipantRewardDetail: vi.fn(),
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
  getParticipantRewardDetail: mocks.getParticipantRewardDetail,
}));

import { GET } from "../route";

const START = new Date("2026-01-01T00:00:00.000Z");
const END = new Date("2026-02-01T00:00:00.000Z");

function makeReward(overrides: Record<string, unknown> = {}) {
  return {
    userId: "owner-1",
    treesPlanted: 2,
    treesVerified: 1,
    isClaimed: false,
    claimedAmount: null,
    pendingStageTrees: 1,
    localBounty: {
      id: "bounty-1",
      title: "Riverside planting",
      startDate: START,
      endDate: END,
      bountyClaimed: 10,
      totalBounty: 100,
      mode: "QUICK_PLANTING",
      paymentId: "payment-1",
      participantRewards: [
        { treesPlanted: 2, treesVerified: 1 },
        { treesPlanted: 1, treesVerified: 0 },
      ],
    },
    ...overrides,
  };
}

function makeRequest() {
  return new Request(
    "http://localhost/api/rewards/bounty-contest/reward-1",
  ) as unknown as NextRequest;
}

function callGet() {
  return GET(makeRequest(), {
    params: Promise.resolve({ rewardId: "reward-1" }),
  });
}

describe("GET /api/rewards/bounty-contest/[rewardId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.caller.id = "owner-1";
    mocks.caller.isAdmin = false;
  });

  it("returns 404 when the reward does not exist", async () => {
    mocks.getParticipantRewardDetail.mockResolvedValue(null);

    const response = await callGet();

    expect(mocks.getParticipantRewardDetail).toHaveBeenCalledWith("reward-1");
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Not found" });
  });

  it("returns 404 for another user's reward without leaking details", async () => {
    mocks.caller.id = "someone-else";
    mocks.getParticipantRewardDetail.mockResolvedValue(makeReward());

    const response = await callGet();

    expect(response.status).toBe(404);
    const body = await response.text();
    expect(JSON.parse(body)).toEqual({ error: "Not found" });
    expect(body).not.toContain("Riverside planting");
  });

  it("returns the owner's reward projection without other participants' rows", async () => {
    mocks.getParticipantRewardDetail.mockResolvedValue(makeReward());

    const response = await callGet();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      id: "reward-1",
      userId: "owner-1",
      treesPlanted: 2,
      treesVerified: 1,
      isClaimed: false,
      claimedAmount: null,
      estimatedAmountPi: 63,
      pendingStageTrees: 1,
      bounty: {
        id: "bounty-1",
        title: "Riverside planting",
        startDate: START.toISOString(),
        endDate: END.toISOString(),
        mode: "QUICK_PLANTING",
        funded: true,
      },
    });
  });

  it("allows an admin caller to read another user's reward", async () => {
    mocks.caller.id = "admin-1";
    mocks.caller.isAdmin = true;
    mocks.getParticipantRewardDetail.mockResolvedValue(makeReward());

    const response = await callGet();

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.userId).toBe("owner-1");
  });

  it("uses the claimed amount floored to stroops once claimed", async () => {
    mocks.getParticipantRewardDetail.mockResolvedValue(
      makeReward({
        isClaimed: true,
        claimedAmount: 12.34567891,
        pendingStageTrees: 0,
      }),
    );

    const response = await callGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.estimatedAmountPi).toBe(12.3456789);
    expect(body.claimedAmount).toBe(12.34567891);
    expect(body.pendingStageTrees).toBe(0);
  });

  it("reports unfunded bounties and defaults missing mode/pending fields", async () => {
    const reward = makeReward({ pendingStageTrees: undefined });
    mocks.getParticipantRewardDetail.mockResolvedValue({
      ...reward,
      localBounty: {
        ...reward.localBounty,
        paymentId: null,
        mode: undefined,
      },
    });

    const response = await callGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.pendingStageTrees).toBe(0);
    expect(body.bounty.funded).toBe(false);
    expect(body.bounty.mode).toBe("QUICK_PLANTING");
  });
});
