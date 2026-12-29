import type { PrismaClient } from "@/generated/prisma/client";

import type { TreeLifecycleStorePort } from "../../types";
import type { SerializableRunner } from "../shared";
import { createMilestoneEvidenceStore } from "./evidence";
import { createLocalVerificationStore } from "./local-verification";
import { createMilestoneQueryStore } from "./queries";

export function createMilestoneStore(
  prisma: PrismaClient,
  runSerializable: SerializableRunner,
): Pick<
  TreeLifecycleStorePort,
  | "getVerificationUploadAuthSnapshot"
  | "getMilestoneEvidenceContext"
  | "getMilestoneScreeningContext"
  | "attachMilestoneEvidence"
  | "contestAiRejection"
  | "getLocalVerificationContext"
  | "submitLocalVerification"
> {
  return {
    ...createMilestoneQueryStore(prisma),
    ...createMilestoneEvidenceStore(runSerializable),
    ...createLocalVerificationStore(runSerializable),
  };
}
