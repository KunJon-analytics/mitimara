import type { PrismaClient } from "@/generated/prisma/client";
import type { EpochStore } from "../types";
import { createPrismaEpochClaimStore } from "./claim-store";
import { createPrismaEpochLifecycleStore } from "./epoch-store";
import { createPrismaEpochReconcileStore } from "./reconcile-store";

export function createPrismaEpochStore(prisma: PrismaClient): EpochStore {
  return {
    ...createPrismaEpochLifecycleStore(prisma),
    ...createPrismaEpochClaimStore(prisma),
    ...createPrismaEpochReconcileStore(prisma),
  };
}
