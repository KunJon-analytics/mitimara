import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createFunction: vi.fn(),
  createInngestAiStepPort: vi.fn(),
  expireStalePending: vi.fn(),
}));

vi.mock("@/inngest/client", () => ({
  inngest: {
    createFunction: mocks.createFunction,
  },
}));

vi.mock("@/lib/ai", () => ({
  createInngestAiStepPort: mocks.createInngestAiStepPort,
  treeRecommendationWorkers: {
    expireStalePending: mocks.expireStalePending,
  },
}));

import "@/inngest/functions/tree-recommendations/expire-stale";

type CapturedConfig = {
  id?: unknown;
  triggers?: unknown;
};

type SweeperHandler = (args: { step: unknown }) => Promise<unknown>;

const config = mocks.createFunction.mock.calls[0][0] as CapturedConfig;
const handler = mocks.createFunction.mock.calls[0][1] as SweeperHandler;
const stepPort = { run: vi.fn() };

describe("expireStaleTreeRecommendations", () => {
  beforeEach(() => {
    mocks.createInngestAiStepPort.mockReset();
    mocks.createInngestAiStepPort.mockReturnValue(stepPort);
    mocks.expireStalePending.mockReset();
    mocks.expireStalePending.mockResolvedValue({
      scanned: 0,
      expired: 0,
      skipped: 0,
      failed: 0,
      refundedPoints: 0,
    });
  });

  it("configures id and the six-hourly cron trigger", () => {
    expect(config.id).toBe("tree-recommendations/stale.expire");
    expect(config.triggers).toEqual([{ cron: "45 */6 * * *" }]);
  });

  it("delegates to treeRecommendationWorkers.expireStalePending with the Inngest step port", async () => {
    const step = { run: vi.fn() };
    const expected = {
      scanned: 2,
      expired: 1,
      skipped: 1,
      failed: 0,
      refundedPoints: 3,
    };
    mocks.expireStalePending.mockResolvedValueOnce(expected);

    const result = await handler({ step });

    expect(mocks.createInngestAiStepPort).toHaveBeenCalledWith(step);
    expect(mocks.expireStalePending).toHaveBeenCalledWith(stepPort);
    expect(result).toBe(expected);
  });
});
