import type { PrismaClient } from "@/generated/prisma/client";

import type { TreeStores } from "../types";
import { createLifecycleStore } from "./lifecycle-store";
import { createPolicingStore } from "./policing-store";
import { createSerializableRunner } from "./shared";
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
    lifecycle: createLifecycleStore(prisma, runSerializable),
    policing: createPolicingStore(runSerializable),
    workers: createWorkersStore(prisma, runSerializable),
  };
}
