import { describe, expect, it, vi } from "vitest";

import type { Prisma } from "@/generated/prisma/client";
import { TREE_REWARD_POT_NAME } from "@/lib/pots/constants";
import { sweepTreeAdoptionRewards } from "@/lib/trees/adapters/adoption-settlement";

describe("sweepTreeAdoptionRewards guards", () => {
  it("throws when the pot delegate is missing instead of silently skipping pot credit", async () => {
    const tx = {
      adoptionSurvivalReward: {
        findMany: vi.fn(async () => [
          { id: "reward-1", amountPi: 0.45 },
        ]),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
    } as unknown as Prisma.TransactionClient;

    await expect(
      sweepTreeAdoptionRewards(tx, { treeId: "tree-1", now: new Date() }),
    ).rejects.toThrow(
      `Pot delegate is missing while sweeping adoption rewards to "${TREE_REWARD_POT_NAME}"`,
    );
  });
});
