import type { PrismaClient } from "@/generated/prisma/client";

import type { TreeLifecycleStorePort } from "../../types";
import type { SerializableRunner } from "../shared";
import { createJuryAssignmentStore } from "./assignments";
import { createJuryVoteStore } from "./votes";

export function createJuryStore(
  prisma: PrismaClient,
  runSerializable: SerializableRunner,
): Pick<
  TreeLifecycleStorePort,
  "claimNextJuryAssignment" | "submitJuryVote" | "releaseJuryAssignment"
> {
  return {
    ...createJuryAssignmentStore(runSerializable),
    ...createJuryVoteStore(runSerializable),
  };
}
