import type { PrismaClient } from "@/generated/prisma/client";

import type { TreeStores } from "../types";
import { createCollusionStore } from "./collusion-store";
import { createJuryStore } from "./jury-store";
import { createLifecycleStore } from "./lifecycle-store";
import { createMilestoneStore } from "./milestone-store";
import { createPolicingStore } from "./policing-store";
import { createSerializableRunner } from "./shared";
import { createWorkersV2Store } from "./workers-v2";
import { createWorkersStore } from "./workers-store";

export { withSerializableRetry } from "./shared";
export {
  createInngestTreeEvents,
  createInngestTreeStepPort,
} from "./inngest";
export type { InngestStepLike } from "./inngest";

export function createPrismaTreeStores(prisma: PrismaClient): TreeStores {
  const runSerializable = createSerializableRunner(prisma);
  return {
    lifecycle: {
      ...createLifecycleStore(prisma, runSerializable),
      ...createMilestoneStore(prisma, runSerializable),
      ...createJuryStore(prisma, runSerializable),
    },
    policing: createPolicingStore(runSerializable),
    workers: {
      ...createWorkersStore(prisma, runSerializable),
      ...createWorkersV2Store(prisma, runSerializable),
      ...createCollusionStore(prisma, runSerializable),
    },
  };
}
