import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createFunction: vi.fn(),
  createInngestAiStepPort: vi.fn(),
  fail: vi.fn(),
  process: vi.fn(),
}));

vi.mock("@/inngest/client", () => ({
  inngest: {
    createFunction: mocks.createFunction,
  },
}));

vi.mock("@/lib/ai", () => ({
  createInngestAiStepPort: mocks.createInngestAiStepPort,
  treeRecommendationWorkers: {
    fail: mocks.fail,
    process: mocks.process,
  },
}));

import "@/inngest/functions/tree-recommendations/requested";

type FailurePayload = {
  event: {
    data: unknown;
  };
  step: unknown;
};

type CapturedConfig = {
  id?: unknown;
  triggers?: unknown;
  retries?: unknown;
  timeouts?: unknown;
  onFailure: (args: FailurePayload) => Promise<void>;
};

const config = mocks.createFunction.mock.calls[0][0] as CapturedConfig;
const stepPort = { run: vi.fn() };

function failurePayload(
  eventData: unknown,
  step: unknown = {},
): FailurePayload {
  return {
    event: {
      data: {
        event: {
          data: eventData,
        },
      },
    },
    step,
  };
}

describe("treeRecommendationRequested configuration", () => {
  it("keeps id and trigger while configuring retries and a 10m finish timeout", () => {
    expect(config.id).toBe("process-tree-recommendation");
    expect(config.triggers).toEqual([
      { event: "tree.recommendation.requested" },
    ]);
    expect(config.retries).toBe(2);
    expect(config.timeouts).toEqual({ finish: "10m" });
  });
});

describe("treeRecommendationRequested onFailure", () => {
  beforeEach(() => {
    mocks.fail.mockReset();
    mocks.createInngestAiStepPort.mockReset();
    mocks.createInngestAiStepPort.mockReturnValue(stepPort);
  });

  it("fails with the free_rec refund kind", async () => {
    const step = {};
    await config.onFailure(
      failurePayload({ requestId: "req-1", debitKind: "free_rec" }, step),
    );

    expect(mocks.createInngestAiStepPort).toHaveBeenCalledWith(step);
    expect(mocks.fail).toHaveBeenCalledTimes(1);
    expect(mocks.fail).toHaveBeenCalledWith("req-1", stepPort, "free_rec");
  });

  it("fails with the points refund kind", async () => {
    await config.onFailure(
      failurePayload({ requestId: "req-2", debitKind: "points" }),
    );

    expect(mocks.fail).toHaveBeenCalledTimes(1);
    expect(mocks.fail).toHaveBeenCalledWith("req-2", stepPort, "points");
  });

  it("fails with an undefined refund kind when debitKind is missing", async () => {
    await config.onFailure(failurePayload({ requestId: "req-3" }));

    expect(mocks.fail).toHaveBeenCalledTimes(1);
    expect(mocks.fail).toHaveBeenCalledWith("req-3", stepPort, undefined);
  });

  it("skips failure handling when requestId is missing or blank", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await config.onFailure(failurePayload({ debitKind: "points" }));
    await config.onFailure(
      failurePayload({ requestId: "   ", debitKind: "points" }),
    );
    await config.onFailure(failurePayload(null));
    await config.onFailure({ event: { data: {} }, step: {} });

    expect(mocks.fail).not.toHaveBeenCalled();
    expect(mocks.createInngestAiStepPort).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      "Skipping tree recommendation failure handling: invalid requestId",
    );
    warnSpy.mockRestore();
  });
});
