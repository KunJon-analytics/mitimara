import type { Prisma } from "@/generated/prisma/client";
import { verificationV2Config } from "@/config/rules";

import type {
  MediaType,
  MilestoneEvidenceSubmissionResult,
  MilestoneStage,
} from "../../types";

const PHASH_HEX_PATTERN = /^[0-9a-fA-F]{16}$/;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;

export type AttachMilestoneEvidenceResult = MilestoneEvidenceSubmissionResult & {
  replacedMedia?: readonly Readonly<{
    id: string;
    url: string;
    type: MediaType;
    handle: string | null;
  }>[];
};

export function priorStagesForStage(stage: MilestoneStage): MilestoneStage[] {
  if (stage === "SURVIVAL_90D") {
    return ["PLANTING"];
  }
  if (stage === "SURVIVAL_365D") {
    return ["PLANTING", "SURVIVAL_90D"];
  }
  return [];
}

export async function hasDuplicateMediaPhash(
  tx: Prisma.TransactionClient,
  phash: string | null,
  maxDistance: number = verificationV2Config.phashDuplicateMaxDistance,
): Promise<boolean> {
  if (typeof phash !== "string" || !PHASH_HEX_PATTERN.test(phash)) {
    return false;
  }
  const rows = await tx.$queryRaw<Array<{ duplicate: boolean }>>`
    SELECT EXISTS (
      SELECT 1
      FROM "Media"
      WHERE "phash" IS NOT NULL
        AND "phash" ~ '^[0-9a-fA-F]{16}$'
        AND length(replace((('x' || "phash")::bit(64) # ('x' || ${phash})::bit(64))::text, '0', '')) <= ${maxDistance}
    ) AS "duplicate"
  `;
  return rows[0]?.duplicate === true;
}
