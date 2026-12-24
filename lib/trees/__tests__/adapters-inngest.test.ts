
import { describe, expect, it, vi } from "vitest";

import {
  createInngestTreeEvents,
  createInngestTreeStepPort,
  type InngestStepLike,
} from "@/lib/trees/adapters";

describe("Inngest tree adapters", () => {
  it("createInngestTreeEvents forwards events to the sender", async () => {
    const send = vi.fn(async () => undefined);
    const events = createInngestTreeEvents(send);
    const event = {
      id: "tree/tree.planted:tree-1",
      name: "tree/tree.planted",
      data: { treeId: "tree-1" },
    } as const;

    await events.send(event);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(event);
  });

  it("createInngestTreeStepPort calls 2-arg step.sendEvent(stepId, event) verbatim", async () => {
    const sendEvent = vi.fn(
      async (stepId: string, event: unknown): Promise<unknown> => {
        void stepId;
        void event;
        return undefined;
      },
    );
    let runCalls = 0;
    const step: InngestStepLike = {
      run: async <T>(id: string, fn: () => Promise<T>): Promise<T> => {
        runCalls += 1;
        expect(id).toBe("step-run-1");
        return fn();
      },
      sendEvent: sendEvent as unknown as InngestStepLike["sendEvent"],
    };
    const port = createInngestTreeStepPort(step);
    const event = {
      id: "tree/tree.planted:tree-1",
      name: "tree/tree.planted",
      data: { treeId: "tree-1" },
    } as const;

    await port.emit("step-emit-1", event);
    await expect(port.run("step-run-1", async () => 42)).resolves.toBe(42);

    expect(sendEvent).toHaveBeenCalledTimes(1);
    expect(sendEvent.mock.calls[0]).toHaveLength(2);
    expect(sendEvent.mock.calls[0]?.[0]).toBe("step-emit-1");
    expect(sendEvent.mock.calls[0]?.[1]).toBe(event);
    expect(runCalls).toBe(1);
  });
});

describe("zero-env isolation for lib/trees seam", () => {
  it("dynamically imports all six env-free tree modules without .env", async () => {
    const modules = await Promise.all([
      import("@/lib/trees/types"),
      import("@/lib/trees/rules"),
      import("@/lib/trees/core"),
      import("@/lib/trees/workers"),
      import("@/lib/trees/adapters"),
      import("@/lib/trees/testing"),
    ]);

    expect(modules).toHaveLength(6);
    expect(
      typeof (modules[4] as { createPrismaTreeStores?: unknown })
        .createPrismaTreeStores,
    ).toBe("function");
  });
});
